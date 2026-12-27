import {
  AppHttpError,
  enforceRateLimit,
  ensureUuid,
  formatChatMessage,
  formatDoubtStudent,
  formatFeedbackStudent,
  formatPagination,
  optionalCleanText,
  parseBooleanQuery,
  parseCursorDate,
  parsePaginationQuery,
  requiredCleanText,
} from "../helpers";
import { resolveVisibleStudentSession } from "./studentSessions";
import type {
  ChatListQuery,
  StudentChatCreateBody,
  StudentDoubtCreateBody,
  StudentDoubtListQuery,
  StudentFeedbackBody,
} from "../types";
import { LiveEngagementRepository } from "../repositories";

const LIVE_OR_ENDED = new Set(["LIVE", "ENDED"]);

export const listStudentSessionChatService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  query: ChatListQuery;
}) => {
  enforceRateLimit("live:chat-list", input.authUserId, 120, 60_000);
  const { ctx, session } = await resolveVisibleStudentSession(input);
  const { limit } = parsePaginationQuery(1, input.query.limit, 100);
  const before = parseCursorDate(input.query.before ?? null);
  const rows = await LiveEngagementRepository.listChatMessages(session.id, {
    limit,
    before,
  });
  const chronological = [...rows].reverse();
  return {
    sessionId: session.id,
    messages: chronological.map((row) => ({
      ...formatChatMessage(row.message, { currentUserId: ctx.userId }),
      author: {
        nickName: row.user?.nickName ?? null,
      },
    })),
    nextCursor:
      rows.length > 0
        ? rows[rows.length - 1].message.createdAt.toISOString()
        : null,
  };
};

export const createStudentChatMessageService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  body: StudentChatCreateBody;
}) => {
  enforceRateLimit("live:chat-send", input.authUserId, 12, 10_000);
  const { ctx, session } = await resolveVisibleStudentSession(input);
  if (session.status !== "LIVE") {
    throw new AppHttpError(409, "Chat is only available while the session is live");
  }
  const message = requiredCleanText(input.body.message, "message", 1000, {
    allowNewlines: false,
  });
  const created = await LiveEngagementRepository.createChatMessage({
    sessionId: session.id,
    userId: ctx.userId,
    message,
    type: "TEXT",
  });
  return {
    ...formatChatMessage(created, { currentUserId: ctx.userId }),
    author: { nickName: ctx.nickName },
  };
};

export const listStudentDoubtsService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  query: StudentDoubtListQuery;
}) => {
  const { ctx, session } = await resolveVisibleStudentSession(input);
  const { page, limit } = parsePaginationQuery(
    input.query.page,
    input.query.limit,
    100
  );
  const mine = parseBooleanQuery(input.query.mine, "mine") ?? false;
  const { rows, total } = await LiveEngagementRepository.listDoubts({
    sessionId: session.id,
    includeHidden: false,
    onlyUserId: mine ? ctx.userId : undefined,
    status: input.query.status,
    page,
    limit,
  });
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds(
    rows.map((row) => row.id)
  );
  const repliesByDoubt = new Map<string, typeof replies>();
  for (const reply of replies) {
    const list = repliesByDoubt.get(reply.doubtId);
    if (list) list.push(reply);
    else repliesByDoubt.set(reply.doubtId, [reply]);
  }
  return {
    sessionId: session.id,
    doubts: rows.map((doubt) =>
      formatDoubtStudent(
        doubt,
        repliesByDoubt.get(doubt.id) ?? [],
        ctx.userId
      )
    ),
    pagination: formatPagination(page, limit, total),
  };
};

export const createStudentDoubtService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  body: StudentDoubtCreateBody;
}) => {
  enforceRateLimit("live:doubt-create", input.authUserId, 10, 60_000);
  const { ctx, session } = await resolveVisibleStudentSession(input);
  if (!LIVE_OR_ENDED.has(session.status) && session.status !== "SCHEDULED") {
    throw new AppHttpError(409, "Doubts cannot be submitted for this session");
  }
  const question = requiredCleanText(input.body.question, "question", 2000);
  const doubt = await LiveEngagementRepository.createDoubt({
    sessionId: session.id,
    courseId: session.courseId,
    userId: ctx.userId,
    enrollmentId: ctx.enrollment.id,
    question,
    status: "OPEN",
    isPinned: false,
  });
  return formatDoubtStudent(doubt, [], ctx.userId);
};

export const getStudentDoubtService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  doubtId: string;
}) => {
  const { ctx, session } = await resolveVisibleStudentSession(input);
  const doubtId = ensureUuid(input.doubtId, "doubtId");
  const doubt = await LiveEngagementRepository.findDoubtById(doubtId);
  if (!doubt || doubt.sessionId !== session.id) {
    throw new AppHttpError(404, "Doubt not found");
  }
  if (doubt.status === "HIDDEN" && doubt.userId !== ctx.userId) {
    throw new AppHttpError(404, "Doubt not found");
  }
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds([
    doubt.id,
  ]);
  return formatDoubtStudent(doubt, replies, ctx.userId);
};

export const submitStudentFeedbackService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
  body: StudentFeedbackBody;
}) => {
  enforceRateLimit("live:feedback", input.authUserId, 30, 60_000);
  const { ctx, session } = await resolveVisibleStudentSession(input);
  if (!LIVE_OR_ENDED.has(session.status)) {
    throw new AppHttpError(
      409,
      "Feedback is only available for live or completed sessions"
    );
  }
  const rating = input.body.rating;
  if (
    typeof rating !== "number" ||
    !Number.isInteger(rating) ||
    rating < 1 ||
    rating > 5
  ) {
    throw new AppHttpError(400, "rating must be an integer between 1 and 5");
  }
  const comment = optionalCleanText(input.body.comment, "comment", 2000);
  const isAnonymous = input.body.isAnonymous === true;
  const row = await LiveEngagementRepository.upsertFeedback({
    sessionId: session.id,
    userId: ctx.userId,
    enrollmentId: ctx.enrollment.id,
    rating,
    comment,
    isAnonymous,
  });
  return formatFeedbackStudent(row);
};
