import {
  computeSessionExpectedDurationSeconds,
  formatAttendanceRow,
  formatPagination,
  parsePaginationQuery,
} from "../helpers";
import type { ReportPaginationQuery } from "../types";
import { LiveCoreRepository, LiveEngagementRepository } from "../repositories";

type SessionRow = NonNullable<
  Awaited<ReturnType<typeof LiveCoreRepository.findSessionById>>
>;

export const buildSessionAttendanceReport = async (
  session: SessionRow,
  query: ReportPaginationQuery
) => {
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const now = new Date();
  const [rows, enrolledCount] = await Promise.all([
    LiveEngagementRepository.listAttendanceBySession(session.id),
    LiveCoreRepository.countActiveEnrollmentsForCourse(session.courseId),
  ]);
  const expectedDurationSeconds = computeSessionExpectedDurationSeconds(
    session,
    now
  );

  const formatted = rows.map(({ attendance, user }) => {
    const watchPercentage =
      expectedDurationSeconds > 0
        ? Math.min(
            100,
            Math.round(
              (attendance.totalWatchSeconds / expectedDurationSeconds) * 1000
            ) / 10
          )
        : 0;
    return {
      ...formatAttendanceRow(attendance, {
        user: {
          id: user?.id ?? attendance.userId,
          nickName: user?.nickName ?? null,
          email: user?.email ?? null,
        },
        watchPercentage,
      }),
    };
  });

  const totalWatchSeconds = rows.reduce(
    (sum, row) => sum + row.attendance.totalWatchSeconds,
    0
  );
  const summary = {
    enrolledCount,
    totalAttendees: rows.length,
    attendedCount: rows.filter(
      (row) => row.attendance.status === "ATTENDED"
    ).length,
    partialCount: rows.filter((row) => row.attendance.status === "PARTIAL")
      .length,
    joinedCount: rows.filter((row) => row.attendance.status === "JOINED")
      .length,
    totalWatchSeconds,
    averageWatchSeconds:
      rows.length > 0 ? Math.round(totalWatchSeconds / rows.length) : 0,
    expectedDurationSeconds,
  };

  const offset = (page - 1) * limit;
  return {
    session: {
      id: session.id,
      courseId: session.courseId,
      subjectId: session.subjectId,
      title: session.title,
      status: session.status,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt ? session.endsAt.toISOString() : null,
      actualStartedAt: session.actualStartedAt
        ? session.actualStartedAt.toISOString()
        : null,
      actualEndedAt: session.actualEndedAt
        ? session.actualEndedAt.toISOString()
        : null,
    },
    summary,
    attendance: formatted.slice(offset, offset + limit),
    pagination: formatPagination(page, limit, formatted.length),
    generatedAt: now.toISOString(),
  };
};
