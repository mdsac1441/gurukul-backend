import {
  AppHttpError,
  adminActorUserId,
  assertAdminPermission,
  ensurePatchNotEmpty,
  ensureUuid,
  formatChatMessage,
  formatDoubtAdmin,
  formatDoubtReplyAdmin,
  formatFeedbackAdmin,
  formatPagination,
  optionalCleanText,
  parseCursorDate,
  parsePaginationQuery,
  requiredCleanText,
  type AdminContext,
} from "../helpers";
import type {
  AdminDoubtListQuery,
  AdminDoubtPatchBody,
  ChatListQuery,
  DoubtReplyCreateBody,
  ReportPaginationQuery,
} from "../types";
import { LiveCoreRepository, LiveEngagementRepository } from "../repositories";
import { buildSessionAttendanceReport } from "./attendanceReport";

const manage = (admin: AdminContext) =>
  assertAdminPermission(admin, "live:manage");

const DOUBT_STATUSES = new Set([
  "OPEN",
  "ANSWERED",
  "RESOLVED",
  "HIDDEN",
]);

const requireDoubt = async (doubtId: string) => {
  const id = ensureUuid(doubtId, "doubtId");
  const doubt = await LiveEngagementRepository.findDoubtById(id);
  if (!doubt) throw new AppHttpError(404, "Doubt not found");
  return doubt;
};

export const listAdminDoubtsService = async (
  admin: AdminContext,
  query: AdminDoubtListQuery
) => {
  manage(admin);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } = await LiveEngagementRepository.listAdminDoubts({
    sessionId: query.sessionId
      ? ensureUuid(query.sessionId, "sessionId")
      : undefined,
    courseId: query.courseId
      ? ensureUuid(query.courseId, "courseId")
      : undefined,
    status: query.status,
    page,
    limit,
  });
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds(
    rows.map((row) => row.doubt.id)
  );
  const repliesByDoubt = new Map<string, typeof replies>();
  for (const reply of replies) {
    const list = repliesByDoubt.get(reply.doubtId);
    if (list) list.push(reply);
    else repliesByDoubt.set(reply.doubtId, [reply]);
  }
  return {
    doubts: rows.map(({ doubt, user }) => ({
      ...formatDoubtAdmin(doubt, repliesByDoubt.get(doubt.id) ?? []),
      user: {
        id: user?.id ?? doubt.userId,
        nickName: user?.nickName ?? null,
        email: user?.email ?? null,
      },
    })),
    pagination: formatPagination(page, limit, total),
  };
};

export const getAdminDoubtService = async (
  admin: AdminContext,
  doubtId: string
) => {
  manage(admin);
  const doubt = await requireDoubt(doubtId);
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds([
    doubt.id,
  ]);
  return formatDoubtAdmin(doubt, replies);
};

export const updateAdminDoubtService = async (
  admin: AdminContext,
  doubtId: string,
  body: AdminDoubtPatchBody
) => {
  manage(admin);
  const doubt = await requireDoubt(doubtId);
  ensurePatchNotEmpty(body as Record<string, unknown>);

  const values: Record<string, unknown> = {};
  if (body.status !== undefined) {
    if (!DOUBT_STATUSES.has(body.status)) {
      throw new AppHttpError(400, "Invalid doubt status");
    }
    values.status = body.status;
  }
  if (body.isPinned !== undefined) {
    values.isPinned = body.isPinned;
  }
  if (body.moderationNote !== undefined) {
    values.moderationNote =
      body.moderationNote === null
        ? null
        : optionalCleanText(body.moderationNote, "moderationNote", 500);
  }
  if (body.status !== undefined || body.moderationNote !== undefined) {
    values.moderatedByUserId = adminActorUserId(admin);
    values.moderatedAt = new Date();
  }

  const updated = await LiveEngagementRepository.updateDoubt(doubt.id, values);
  if (!updated) throw new AppHttpError(404, "Doubt not found");
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds([
    updated.id,
  ]);
  return formatDoubtAdmin(updated, replies);
};

export const createAdminDoubtReplyService = async (
  admin: AdminContext,
  doubtId: string,
  body: DoubtReplyCreateBody
) => {
  manage(admin);
  const doubt = await requireDoubt(doubtId);
  if (doubt.status === "HIDDEN") {
    throw new AppHttpError(
      409,
      "Reopen the hidden doubt before replying to it"
    );
  }
  const message = requiredCleanText(body.message, "message", 2000);
  const reply = await LiveEngagementRepository.createDoubtReply({
    doubtId: doubt.id,
    authorUserId: adminActorUserId(admin),
    authorRole: "ADMIN",
    message,
    isDeleted: false,
  });
  if (doubt.status === "OPEN") {
    await LiveEngagementRepository.updateDoubt(doubt.id, {
      status: "ANSWERED",
      moderatedByUserId: adminActorUserId(admin),
      moderatedAt: new Date(),
    });
  }
  return formatDoubtReplyAdmin(reply);
};

export const deleteAdminDoubtReplyService = async (
  admin: AdminContext,
  doubtId: string,
  replyId: string
) => {
  manage(admin);
  const doubt = await requireDoubt(doubtId);
  const id = ensureUuid(replyId, "replyId");
  const reply = await LiveEngagementRepository.findDoubtReplyById(id);
  if (!reply || reply.doubtId !== doubt.id) {
    throw new AppHttpError(404, "Doubt reply not found");
  }
  await LiveEngagementRepository.updateDoubtReply(reply.id, {
    isDeleted: true,
    deletedAt: new Date(),
  });
  return { id: reply.id, deleted: true as const };
};

/// Chat moderation

export const listAdminSessionChatService = async (
  admin: AdminContext,
  sessionId: string,
  query: ChatListQuery
) => {
  manage(admin);
  const session = await requireSession(sessionId);
  const { limit } = parsePaginationQuery(1, query.limit, 100);
  const before = parseCursorDate(query.before ?? null);
  const rows = await LiveEngagementRepository.listChatMessages(session.id, {
    limit,
    before,
    includeDeleted: true,
  });
  return {
    sessionId: session.id,
    messages: [...rows].reverse().map((row) => ({
      ...formatChatMessage(row.message, { includeModeration: true }),
      user: {
        id: row.user?.id ?? row.message.userId,
        nickName: row.user?.nickName ?? null,
        email: row.user?.email ?? null,
      },
    })),
  };
};

export const updateAdminChatMessageService = async (
  admin: AdminContext,
  sessionId: string,
  messageId: string,
  body: { isPinned: boolean }
) => {
  manage(admin);
  const session = await requireSession(sessionId);
  const message = await requireSessionMessage(session.id, messageId);
  if (message.isDeleted) {
    throw new AppHttpError(409, "Deleted chat messages cannot be modified");
  }
  if (typeof body.isPinned !== "boolean") {
    throw new AppHttpError(400, "isPinned must be a boolean");
  }
  const updated = await LiveEngagementRepository.updateChatMessage(
    message.id,
    { isPinned: body.isPinned }
  );
  if (!updated) throw new AppHttpError(404, "Chat message not found");
  return formatChatMessage(updated, { includeModeration: true });
};

export const deleteAdminChatMessageService = async (
  admin: AdminContext,
  sessionId: string,
  messageId: string
) => {
  manage(admin);
  const session = await requireSession(sessionId);
  const message = await requireSessionMessage(session.id, messageId);
  if (message.isDeleted) {
    return { id: message.id, deleted: true as const, alreadyDeleted: true };
  }
  await LiveEngagementRepository.updateChatMessage(message.id, {
    isDeleted: true,
    deletedByUserId: adminActorUserId(admin),
    deletedAt: new Date(),
  });
  return { id: message.id, deleted: true as const };
};

const requireSession = async (sessionId: string) => {
  const id = ensureUuid(sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(id);
  if (!session) throw new AppHttpError(404, "Live session not found");
  return session;
};

const requireSessionMessage = async (sessionId: string, messageId: string) => {
  const id = ensureUuid(messageId, "messageId");
  const message = await LiveEngagementRepository.findChatMessageById(id);
  if (!message || message.sessionId !== sessionId) {
    throw new AppHttpError(404, "Chat message not found");
  }
  return message;
};

/// Feedback report

export const getAdminSessionFeedbackReportService = async (
  admin: AdminContext,
  sessionId: string,
  query: ReportPaginationQuery
) => {
  manage(admin);
  const session = await requireSession(sessionId);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const rows = await LiveEngagementRepository.listFeedbackBySession(session.id);

  const ratingCounts = [1, 2, 3, 4, 5].map((rating) => ({
    rating,
    count: rows.filter((row) => row.feedback.rating === rating).length,
  }));
  const totalResponses = rows.length;
  const averageRating =
    totalResponses > 0
      ? Math.round(
          (rows.reduce((sum, row) => sum + row.feedback.rating, 0) /
            totalResponses) *
            100
        ) / 100
      : 0;

  const formatted = rows.map(({ feedback, user }) => ({
    ...formatFeedbackAdmin(feedback),
    user: feedback.isAnonymous
      ? null
      : {
          id: user?.id ?? feedback.userId,
          nickName: user?.nickName ?? null,
          email: user?.email ?? null,
        },
  }));
  const offset = (page - 1) * limit;

  return {
    sessionId: session.id,
    summary: {
      totalResponses,
      averageRating,
      ratingDistribution: ratingCounts,
    },
    feedback: formatted.slice(offset, offset + limit),
    pagination: formatPagination(page, limit, totalResponses),
  };
};

export const getAdminSessionAttendanceReportService = async (
  admin: AdminContext,
  sessionId: string,
  query: ReportPaginationQuery
) => {
  manage(admin);
  const session = await requireSession(sessionId);
  return buildSessionAttendanceReport(session, query);
};
