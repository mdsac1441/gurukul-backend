import {
  AppHttpError,
  assertActiveEnrollment,
  ensureUuid,
  formatPagination,
  formatSessionStudent,
  parsePaginationQuery,
  resolveCourseByIdOrSlug,
  type ResolvedStudentContext,
} from "../helpers";
import type { StudentSessionListQuery } from "../types";
import { LiveCoreRepository } from "../repositories";

const STUDENT_VISIBLE_SESSION_STATUSES = new Set([
  "SCHEDULED",
  "LIVE",
  "ENDED",
]);

type SessionRow = NonNullable<
  Awaited<ReturnType<typeof LiveCoreRepository.findSessionById>>
>;

export const resolveStudentCourse = async (
  authUserId: string,
  courseIdOrSlug: string
): Promise<{
  course: Awaited<ReturnType<typeof resolveCourseByIdOrSlug>>;
  ctx: ResolvedStudentContext;
}> => {
  const course = await resolveCourseByIdOrSlug(courseIdOrSlug);
  const ctx = await assertActiveEnrollment(authUserId, course.id);
  return { course, ctx };
};

export const resolveVisibleStudentSession = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
}): Promise<{
  course: Awaited<ReturnType<typeof resolveCourseByIdOrSlug>>;
  ctx: ResolvedStudentContext;
  session: SessionRow;
}> => {
  const { course, ctx } = await resolveStudentCourse(
    input.authUserId,
    input.courseIdOrSlug
  );
  const sessionId = ensureUuid(input.sessionId, "sessionId");
  const session = await LiveCoreRepository.findSessionById(sessionId);
  if (
    !session ||
    session.courseId !== course.id ||
    !STUDENT_VISIBLE_SESSION_STATUSES.has(session.status)
  ) {
    throw new AppHttpError(404, "Live session not found");
  }
  return { course, ctx, session };
};

export const listStudentSessionsService = async (
  authUserId: string,
  courseIdOrSlug: string,
  query: StudentSessionListQuery
) => {
  const { course } = await resolveStudentCourse(authUserId, courseIdOrSlug);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } = await LiveCoreRepository.listStudentSessions(
    course.id,
    { status: query.status, page, limit }
  );
  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
    },
    sessions: rows.map((session) => formatSessionStudent(session)),
    pagination: formatPagination(page, limit, total),
  };
};

export const getStudentSessionService = async (input: {
  authUserId: string;
  courseIdOrSlug: string;
  sessionId: string;
}) => {
  const { course, session } = await resolveVisibleStudentSession(input);
  const facultyRows = await LiveCoreRepository.listSessionFaculty(session.id);
  return {
    ...formatSessionStudent(session),
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
    },
    faculty: facultyRows.map((row) => ({
      id: row.assignment.id,
      role: row.assignment.role,
      isPrimary: row.assignment.isPrimary,
      name: row.faculty?.name ?? null,
      title: row.faculty?.title ?? null,
      avatarUrl: row.faculty?.avatarUrl ?? null,
    })),
  };
};
