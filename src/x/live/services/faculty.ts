import {
  AppHttpError,
  assertFacultyAssignedToSession,
  ensurePatchNotEmpty,
  ensureUuid,
  formatDoubtAdmin,
  formatDoubtReplyAdmin,
  formatPagination,
  formatSessionStudent,
  optionalCleanText,
  parsePaginationQuery,
  requiredCleanText,
  resolveFacultyUser,
} from "../helpers";
import type {
  DoubtReplyCreateBody,
  FacultyDoubtsQuery,
  FacultyDoubtPatchBody,
  FacultySessionListQuery,
  ReportPaginationQuery,
} from "../types";
import {
  LiveCoreRepository,
  LiveEngagementRepository,
} from "../repositories";
import { buildSessionAttendanceReport } from "./attendanceReport";

const DOUBT_STATUSES = new Set([
  "OPEN",
  "ANSWERED",
  "RESOLVED",
  "HIDDEN",
]);

const publicFacultyList = async (sessionId: string) => {
  const rows = await LiveCoreRepository.listSessionFaculty(sessionId);
  return rows.map((row) => ({
    id: row.assignment.id,
    role: row.assignment.role,
    isPrimary: row.assignment.isPrimary,
    name: row.faculty?.name ?? null,
    title: row.faculty?.title ?? null,
    avatarUrl: row.faculty?.avatarUrl ?? null,
  }));
};

const requireFacultySessionDoubt = async (
  userId: string,
  sessionId: string,
  doubtId: string
) => {
  const assignment = await assertFacultyAssignedToSession(userId, sessionId);
  const id = ensureUuid(doubtId, "doubtId");
  const doubt = await LiveEngagementRepository.findDoubtById(id);
  if (!doubt || doubt.sessionId !== assignment.session.id) {
    throw new AppHttpError(404, "Doubt not found");
  }
  return { assignment, doubt };
};

export const listFacultySessionsService = async (
  authUserId: string,
  query: FacultySessionListQuery
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } =
    await LiveCoreRepository.listFacultyAssignedSessions(faculty.userId, {
      status: query.status,
      page,
      limit,
    });
  return {
    sessions: rows.map((row) => ({
      ...formatSessionStudent(row.session),
      course: row.course,
      assignment: {
        id: row.assignment.id,
        facultyId: row.assignment.facultyId,
        role: row.assignment.role,
        isPrimary: row.assignment.isPrimary,
        assignedAt: row.assignment.assignedAt.toISOString(),
      },
      facultyProfile: row.faculty?.id
        ? {
            id: row.faculty.id,
            name: row.faculty.name,
            title: row.faculty.title,
          }
        : null,
    })),
    pagination: formatPagination(page, limit, total),
  };
};

export const getFacultySessionService = async (
  authUserId: string,
  sessionId: string
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { assignment, session } = await assertFacultyAssignedToSession(
    faculty.userId,
    id
  );
  const [course, facultyList] = await Promise.all([
    LiveCoreRepository.findCourseById(session.courseId),
    publicFacultyList(session.id),
  ]);
  return {
    ...formatSessionStudent(session),
    course: course
      ? { id: course.id, slug: course.slug, title: course.title }
      : null,
    faculty: facultyList,
    assignment: {
      id: assignment.id,
      facultyId: assignment.facultyId,
      role: assignment.role,
      isPrimary: assignment.isPrimary,
      assignedAt: assignment.assignedAt.toISOString(),
    },
  };
};

export const getFacultySessionAttendanceService = async (
  authUserId: string,
  sessionId: string,
  query: ReportPaginationQuery
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { session } = await assertFacultyAssignedToSession(
    faculty.userId,
    id
  );
  return buildSessionAttendanceReport(session, query);
};

export const listFacultySessionDoubtsService = async (
  authUserId: string,
  sessionId: string,
  query: FacultyDoubtsQuery
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { session } = await assertFacultyAssignedToSession(
    faculty.userId,
    id
  );
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } = await LiveEngagementRepository.listAdminDoubts({
    sessionId: session.id,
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
    sessionId: session.id,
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

export const getFacultySessionDoubtService = async (
  authUserId: string,
  sessionId: string,
  doubtId: string
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { doubt } = await requireFacultySessionDoubt(
    faculty.userId,
    id,
    doubtId
  );
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds([
    doubt.id,
  ]);
  return formatDoubtAdmin(doubt, replies);
};

export const updateFacultySessionDoubtService = async (
  authUserId: string,
  sessionId: string,
  doubtId: string,
  body: FacultyDoubtPatchBody
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { doubt } = await requireFacultySessionDoubt(
    faculty.userId,
    id,
    doubtId
  );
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
    values.moderatedByUserId = faculty.userId;
    values.moderatedAt = new Date();
  }

  const updated = await LiveEngagementRepository.updateDoubt(doubt.id, values);
  if (!updated) throw new AppHttpError(404, "Doubt not found");
  const replies = await LiveEngagementRepository.listRepliesByDoubtIds([
    updated.id,
  ]);
  return formatDoubtAdmin(updated, replies);
};

export const createFacultyDoubtReplyService = async (
  authUserId: string,
  sessionId: string,
  doubtId: string,
  body: DoubtReplyCreateBody
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { doubt } = await requireFacultySessionDoubt(
    faculty.userId,
    id,
    doubtId
  );
  if (doubt.status === "HIDDEN") {
    throw new AppHttpError(
      409,
      "Reopen the hidden doubt before replying to it"
    );
  }
  const message = requiredCleanText(body.message, "message", 2000);
  const reply = await LiveEngagementRepository.createDoubtReply({
    doubtId: doubt.id,
    authorUserId: faculty.userId,
    authorRole: "FACULTY",
    message,
    isDeleted: false,
  });
  if (doubt.status === "OPEN") {
    await LiveEngagementRepository.updateDoubt(doubt.id, {
      status: "ANSWERED",
      moderatedByUserId: faculty.userId,
      moderatedAt: new Date(),
    });
  }
  return formatDoubtReplyAdmin(reply);
};

export const updateFacultyDoubtReplyService = async (
  authUserId: string,
  sessionId: string,
  doubtId: string,
  replyId: string,
  body: DoubtReplyCreateBody
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { doubt } = await requireFacultySessionDoubt(
    faculty.userId,
    id,
    doubtId
  );
  const rid = ensureUuid(replyId, "replyId");
  const reply = await LiveEngagementRepository.findDoubtReplyById(rid);
  if (!reply || reply.doubtId !== doubt.id) {
    throw new AppHttpError(404, "Doubt reply not found");
  }
  if (reply.authorUserId !== faculty.userId) {
    throw new AppHttpError(403, "You can only edit your own replies");
  }
  const message = requiredCleanText(body.message, "message", 2000);
  const updated = await LiveEngagementRepository.updateDoubtReply(reply.id, {
    message,
  });
  if (!updated) throw new AppHttpError(404, "Doubt reply not found");
  return formatDoubtReplyAdmin(updated);
};

export const deleteFacultyDoubtReplyService = async (
  authUserId: string,
  sessionId: string,
  doubtId: string,
  replyId: string
) => {
  const faculty = await resolveFacultyUser(authUserId);
  const id = ensureUuid(sessionId, "sessionId");
  const { doubt } = await requireFacultySessionDoubt(
    faculty.userId,
    id,
    doubtId
  );
  const rid = ensureUuid(replyId, "replyId");
  const reply = await LiveEngagementRepository.findDoubtReplyById(rid);
  if (!reply || reply.doubtId !== doubt.id) {
    throw new AppHttpError(404, "Doubt reply not found");
  }
  if (reply.authorUserId !== faculty.userId) {
    throw new AppHttpError(403, "You can only delete your own replies");
  }
  await LiveEngagementRepository.updateDoubtReply(reply.id, {
    isDeleted: true,
    deletedAt: new Date(),
  });
  return { id: reply.id, deleted: true as const };
};
