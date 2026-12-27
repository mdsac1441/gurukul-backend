import { and, eq, isNull } from "drizzle-orm";
import {
  courseEnrollments,
  courses,
  DBClient,
  liveSessionFaculty,
  liveSessions,
} from "../../../databases/postgres/schema";
import {
  AppHttpError,
  computeValidityState,
  isUuid,
  resolveUserRecord,
} from "../../course/helpers";

export interface ResolvedStudentContext {
  userId: string;
  authId: string;
  email: string | null;
  nickName: string | null;
  enrollment: typeof courseEnrollments.$inferSelect;
  course: typeof courses.$inferSelect;
  validity: ReturnType<typeof computeValidityState>;
}

/**
 * Verifies the authenticated user and active enrollment for a course. Every
 * student live endpoint calls this on each request so expired, cancelled,
 * pending, soft-deleted or future-dated enrollments are rejected immediately.
 */
export const assertActiveEnrollment = async (
  authUserId: string,
  courseId: string
): Promise<ResolvedStudentContext> => {
  if (!isUuid(courseId)) {
    throw new AppHttpError(400, "Invalid course id");
  }
  const userRecord = await resolveUserRecord(authUserId);

  const [row] = await DBClient.select({
    enrollment: courseEnrollments,
    course: courses,
  })
    .from(courseEnrollments)
    .innerJoin(courses, eq(courses.id, courseEnrollments.courseId))
    .where(
      and(
        eq(courseEnrollments.userId, userRecord.id),
        eq(courseEnrollments.courseId, courseId),
        isNull(courseEnrollments.deletedAt),
        isNull(courses.deletedAt)
      )
    )
    .limit(1);

  if (!row) {
    throw new AppHttpError(403, "You are not enrolled in this course");
  }

  if (row.enrollment.status !== "ACTIVE") {
    throw new AppHttpError(
      403,
      "Your course enrollment is expired, revoked or not active"
    );
  }

  const validity = computeValidityState(
    row.enrollment.status,
    row.enrollment.validUntil
  );
  if (validity.effectiveStatus !== "ACTIVE" || validity.isExpired) {
    throw new AppHttpError(
      403,
      "Your course enrollment has expired or is not active"
    );
  }
  if (
    row.enrollment.validFrom &&
    row.enrollment.validFrom.getTime() > Date.now()
  ) {
    throw new AppHttpError(403, "Your course enrollment is not active yet");
  }

  return {
    userId: userRecord.id,
    authId: userRecord.authId,
    email: userRecord.email ?? null,
    nickName: userRecord.nickName ?? null,
    enrollment: row.enrollment,
    course: row.course,
    validity,
  };
};

export const resolveCourseByIdOrSlug = async (courseIdOrSlug: string) => {
  const trimmed = courseIdOrSlug.trim();
  if (!trimmed || trimmed.length > 160) {
    throw new AppHttpError(400, "Invalid course identifier");
  }
  const condition = isUuid(trimmed)
    ? eq(courses.id, trimmed)
    : eq(courses.slug, trimmed);
  const [course] = await DBClient.select()
    .from(courses)
    .where(and(condition, isNull(courses.deletedAt)))
    .limit(1);
  if (!course) {
    throw new AppHttpError(404, "Course not found");
  }
  return course;
};

export interface ResolvedFacultyContext {
  userId: string;
  authId: string;
  email: string | null;
  nickName: string | null;
}

/**
 * There is no dedicated faculty role in the existing schema. Faculty access is
 * therefore derived from an active live_session_faculty assignment linked to
 * the authenticated user's user id.
 */
export const resolveFacultyUser = async (
  authUserId: string
): Promise<ResolvedFacultyContext> => {
  const userRecord = await resolveUserRecord(authUserId);
  const [assignment] = await DBClient.select({ id: liveSessionFaculty.id })
    .from(liveSessionFaculty)
    .innerJoin(
      liveSessions,
      eq(liveSessions.id, liveSessionFaculty.sessionId)
    )
    .where(
      and(
        eq(liveSessionFaculty.userId, userRecord.id),
        isNull(liveSessionFaculty.deletedAt),
        isNull(liveSessions.deletedAt)
      )
    )
    .limit(1);

  if (!assignment) {
    throw new AppHttpError(
      403,
      "Faculty access requires an active live session assignment"
    );
  }

  return {
    userId: userRecord.id,
    authId: userRecord.authId,
    email: userRecord.email ?? null,
    nickName: userRecord.nickName ?? null,
  };
};

export const assertFacultyAssignedToSession = async (
  userId: string,
  sessionId: string
) => {
  const [row] = await DBClient.select({
    assignment: liveSessionFaculty,
    session: liveSessions,
  })
    .from(liveSessionFaculty)
    .innerJoin(
      liveSessions,
      eq(liveSessions.id, liveSessionFaculty.sessionId)
    )
    .where(
      and(
        eq(liveSessionFaculty.sessionId, sessionId),
        eq(liveSessionFaculty.userId, userId),
        isNull(liveSessionFaculty.deletedAt),
        isNull(liveSessions.deletedAt)
      )
    )
    .limit(1);

  if (!row) {
    throw new AppHttpError(
      403,
      "You are not assigned as faculty for this live session"
    );
  }
  return row;
};
