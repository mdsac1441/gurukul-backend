import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  auths,
  courseEnrollments,
  courseSubjects,
  courses,
  DBClient,
  faculties,
  livePlaybackSessions,
  liveSessionFaculty,
  liveSessions,
  userGoogleAccounts,
  users,
} from "../../../databases/postgres/schema";

type GoogleInsert = typeof userGoogleAccounts.$inferInsert;
type GoogleUpdate = Partial<GoogleInsert>;
type SessionInsert = typeof liveSessions.$inferInsert;
type SessionUpdate = Partial<SessionInsert>;
type SessionFacultyInsert = typeof liveSessionFaculty.$inferInsert;
type SessionFacultyUpdate = Partial<SessionFacultyInsert>;
type PlaybackInsert = typeof livePlaybackSessions.$inferInsert;
type PlaybackUpdate = Partial<PlaybackInsert>;

type DbTransaction = Parameters<Parameters<typeof DBClient.transaction>[0]>[0];

export interface AdminSessionListFilter {
  courseId?: string;
  status?: "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";
  search?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

export interface StudentSessionListFilter {
  status?: "upcoming" | "live" | "ended";
  page: number;
  limit: number;
}

export interface FacultySessionsFilter {
  status?: "DRAFT" | "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";
  page: number;
  limit: number;
}

export default class LiveCoreRepository {
  /// Courses, subjects, faculties, users

  static async findCourseById(courseId: string) {
    const [course] = await DBClient.select()
      .from(courses)
      .where(and(eq(courses.id, courseId), isNull(courses.deletedAt)))
      .limit(1);
    return course ?? null;
  }

  static async countActiveEnrollmentsForCourse(courseId: string) {
    const now = new Date();
    const [row] = await DBClient.select({
      count: sql<number>`count(*)::int`,
    })
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.courseId, courseId),
          eq(courseEnrollments.status, "ACTIVE"),
          isNull(courseEnrollments.deletedAt),
          or(
            isNull(courseEnrollments.validFrom),
            lte(courseEnrollments.validFrom, now)
          )!,
          or(
            isNull(courseEnrollments.validUntil),
            gte(courseEnrollments.validUntil, now)
          )!
        )
      );
    return row?.count ?? 0;
  }

  static async findSubjectById(subjectId: string) {
    const [subject] = await DBClient.select()
      .from(courseSubjects)
      .where(and(eq(courseSubjects.id, subjectId), isNull(courseSubjects.deletedAt)))
      .limit(1);
    return subject ?? null;
  }

  static async findFacultyById(facultyId: string) {
    const [faculty] = await DBClient.select()
      .from(faculties)
      .where(and(eq(faculties.id, facultyId), isNull(faculties.deletedAt)))
      .limit(1);
    return faculty ?? null;
  }

  static async findUserById(userId: string) {
    const [user] = await DBClient.select({
      id: users.id,
      authId: users.authId,
      nickName: users.nickName,
      status: users.status,
      email: auths.email,
    })
      .from(users)
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    return user ?? null;
  }

  /// Google accounts

  static async findGoogleAccountByUserId(userId: string) {
    const [row] = await DBClient.select()
      .from(userGoogleAccounts)
      .where(
        and(
          eq(userGoogleAccounts.userId, userId),
          isNull(userGoogleAccounts.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async findGoogleAccountBySub(googleSub: string) {
    const [row] = await DBClient.select()
      .from(userGoogleAccounts)
      .where(
        and(
          eq(userGoogleAccounts.googleSub, googleSub),
          isNull(userGoogleAccounts.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async upsertGoogleAccount(userId: string, values: GoogleInsert) {
    const now = new Date();
    const [row] = await DBClient.insert(userGoogleAccounts)
      .values({ ...values, userId })
      .onConflictDoUpdate({
        target: userGoogleAccounts.userId,
        set: {
          googleSub: values.googleSub,
          email: values.email,
          name: values.name ?? "",
          pictureUrl: values.pictureUrl ?? "",
          scopes: values.scopes ?? [],
          accessTokenEncrypted: values.accessTokenEncrypted,
          refreshTokenEncrypted: values.refreshTokenEncrypted ?? null,
          tokenExpiresAt: values.tokenExpiresAt ?? null,
          youtubeChannelId: values.youtubeChannelId ?? "",
          youtubeChannelTitle: values.youtubeChannelTitle ?? "",
          revokedAt: null,
          lastSyncedAt: values.lastSyncedAt ?? now,
          updatedAt: now,
          deletedAt: null,
        },
      })
      .returning();
    return row;
  }

  static async updateGoogleTokens(userId: string, values: GoogleUpdate) {
    const [row] = await DBClient.update(userGoogleAccounts)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(userGoogleAccounts.userId, userId),
          isNull(userGoogleAccounts.deletedAt)
        )
      )
      .returning();
    return row ?? null;
  }

  static async markGoogleAccountRevoked(userId: string) {
    return this.updateGoogleTokens(userId, { revokedAt: new Date() });
  }

  static async deleteGoogleAccountByUserId(userId: string) {
    const [row] = await DBClient.delete(userGoogleAccounts)
      .where(eq(userGoogleAccounts.userId, userId))
      .returning();
    return row ?? null;
  }

  /// Live sessions

  static async createSession(values: SessionInsert) {
    const [session] = await DBClient.insert(liveSessions)
      .values(values)
      .returning();
    return session;
  }

  static async findSessionById(sessionId: string, includeDeleted = false) {
    const conditions = [eq(liveSessions.id, sessionId)];
    if (!includeDeleted) conditions.push(isNull(liveSessions.deletedAt));
    const [session] = await DBClient.select()
      .from(liveSessions)
      .where(and(...conditions))
      .limit(1);
    return session ?? null;
  }

  static async updateSession(sessionId: string, values: SessionUpdate) {
    const [session] = await DBClient.update(liveSessions)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(liveSessions.id, sessionId), isNull(liveSessions.deletedAt))
      )
      .returning();
    return session ?? null;
  }

  static async updateSessionWithStatus(
    sessionId: string,
    expectedStatus: "DRAFT" | "SCHEDULED" | "LIVE",
    values: SessionUpdate
  ) {
    const [session] = await DBClient.update(liveSessions)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(liveSessions.id, sessionId),
          eq(liveSessions.status, expectedStatus),
          isNull(liveSessions.deletedAt)
        )
      )
      .returning();
    return session ?? null;
  }

  static async softDeleteSession(sessionId: string) {
    const now = new Date();
    const [session] = await DBClient.update(liveSessions)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(liveSessions.id, sessionId), isNull(liveSessions.deletedAt))
      )
      .returning();
    return session ?? null;
  }

  static async listAdminSessions(filter: AdminSessionListFilter) {
    const conditions = [isNull(liveSessions.deletedAt)];
    if (filter.courseId) {
      conditions.push(eq(liveSessions.courseId, filter.courseId));
    }
    if (filter.status) {
      conditions.push(eq(liveSessions.status, filter.status));
    }
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      conditions.push(
        or(
          ilike(liveSessions.title, pattern),
          ilike(liveSessions.description, pattern)
        )!
      );
    }
    if (filter.from) conditions.push(sql`${liveSessions.startsAt} >= ${filter.from}`);
    if (filter.to) conditions.push(sql`${liveSessions.startsAt} <= ${filter.to}`);

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveSessions)
        .where(whereClause)
        .orderBy(desc(liveSessions.startsAt), desc(liveSessions.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveSessions)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async listStudentSessions(
    courseId: string,
    filter: StudentSessionListFilter
  ) {
    const conditions = [
      eq(liveSessions.courseId, courseId),
      isNull(liveSessions.deletedAt),
      inArray(liveSessions.status, ["SCHEDULED", "LIVE", "ENDED"]),
    ];
    if (filter.status === "upcoming") {
      conditions.push(inArray(liveSessions.status, ["SCHEDULED", "LIVE"]));
    } else if (filter.status === "live") {
      conditions.push(eq(liveSessions.status, "LIVE"));
    } else if (filter.status === "ended") {
      conditions.push(eq(liveSessions.status, "ENDED"));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const order =
      filter.status === "ended"
        ? [desc(liveSessions.startsAt)]
        : [asc(liveSessions.startsAt)];
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveSessions)
        .where(whereClause)
        .orderBy(...order)
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveSessions)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  /// Session faculty assignment

  static async listSessionFaculty(sessionId: string) {
    return DBClient.select({
      assignment: liveSessionFaculty,
      faculty: {
        id: faculties.id,
        name: faculties.name,
        title: faculties.title,
        avatarUrl: faculties.avatarUrl,
      },
      user: {
        id: users.id,
        nickName: users.nickName,
        email: auths.email,
      },
    })
      .from(liveSessionFaculty)
      .leftJoin(faculties, eq(faculties.id, liveSessionFaculty.facultyId))
      .leftJoin(users, eq(users.id, liveSessionFaculty.userId))
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(
        and(
          eq(liveSessionFaculty.sessionId, sessionId),
          isNull(liveSessionFaculty.deletedAt)
        )
      )
      .orderBy(
        desc(liveSessionFaculty.isPrimary),
        asc(liveSessionFaculty.assignedAt)
      );
  }

  static async findSessionFacultyById(assignmentId: string) {
    const [row] = await DBClient.select()
      .from(liveSessionFaculty)
      .where(
        and(
          eq(liveSessionFaculty.id, assignmentId),
          isNull(liveSessionFaculty.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async findSessionFacultyForSessionUser(
    sessionId: string,
    userId: string
  ) {
    const [row] = await DBClient.select()
      .from(liveSessionFaculty)
      .where(
        and(
          eq(liveSessionFaculty.sessionId, sessionId),
          eq(liveSessionFaculty.userId, userId),
          isNull(liveSessionFaculty.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async findSessionFacultyForSessionFaculty(
    sessionId: string,
    facultyId: string
  ) {
    const [row] = await DBClient.select()
      .from(liveSessionFaculty)
      .where(
        and(
          eq(liveSessionFaculty.sessionId, sessionId),
          eq(liveSessionFaculty.facultyId, facultyId),
          isNull(liveSessionFaculty.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async createSessionFaculty(values: SessionFacultyInsert) {
    const [row] = await DBClient.insert(liveSessionFaculty)
      .values(values)
      .returning();
    return row;
  }

  static async updateSessionFaculty(
    assignmentId: string,
    values: SessionFacultyUpdate
  ) {
    const [row] = await DBClient.update(liveSessionFaculty)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(liveSessionFaculty.id, assignmentId),
          isNull(liveSessionFaculty.deletedAt)
        )
      )
      .returning();
    return row ?? null;
  }

  static async deleteSessionFaculty(assignmentId: string) {
    const [row] = await DBClient.delete(liveSessionFaculty)
      .where(eq(liveSessionFaculty.id, assignmentId))
      .returning();
    return row ?? null;
  }

  static async clearPrimarySessionFaculty(
    sessionId: string,
    exceptAssignmentId?: string
  ) {
    const conditions = [
      eq(liveSessionFaculty.sessionId, sessionId),
      eq(liveSessionFaculty.isPrimary, true),
      isNull(liveSessionFaculty.deletedAt),
    ];
    if (exceptAssignmentId) {
      conditions.push(ne(liveSessionFaculty.id, exceptAssignmentId));
    }
    await DBClient.update(liveSessionFaculty)
      .set({ isPrimary: false, updatedAt: new Date() })
      .where(and(...conditions));
  }

  static async listFacultyAssignedSessions(
    userId: string,
    filter: FacultySessionsFilter
  ) {
    const conditions = [
      eq(liveSessionFaculty.userId, userId),
      isNull(liveSessionFaculty.deletedAt),
      isNull(liveSessions.deletedAt),
    ];
    if (filter.status) {
      conditions.push(eq(liveSessions.status, filter.status));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select({
        assignment: {
          id: liveSessionFaculty.id,
          facultyId: liveSessionFaculty.facultyId,
          role: liveSessionFaculty.role,
          isPrimary: liveSessionFaculty.isPrimary,
          assignedAt: liveSessionFaculty.assignedAt,
        },
        session: liveSessions,
        course: {
          id: courses.id,
          slug: courses.slug,
          title: courses.title,
        },
        faculty: {
          id: faculties.id,
          name: faculties.name,
          title: faculties.title,
        },
      })
        .from(liveSessionFaculty)
        .innerJoin(
          liveSessions,
          eq(liveSessions.id, liveSessionFaculty.sessionId)
        )
        .innerJoin(courses, eq(courses.id, liveSessions.courseId))
        .leftJoin(faculties, eq(faculties.id, liveSessionFaculty.facultyId))
        .where(whereClause)
        .orderBy(desc(liveSessions.startsAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveSessionFaculty)
        .innerJoin(
          liveSessions,
          eq(liveSessions.id, liveSessionFaculty.sessionId)
        )
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  /// Playback sessions

  static async createPlaybackSession(values: PlaybackInsert) {
    const [row] = await DBClient.insert(livePlaybackSessions)
      .values(values)
      .returning();
    return row;
  }

  static async findPlaybackSessionByTokenHash(tokenHash: string) {
    const [row] = await DBClient.select()
      .from(livePlaybackSessions)
      .where(
        and(
          eq(livePlaybackSessions.tokenHash, tokenHash),
          isNull(livePlaybackSessions.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async findPlaybackSessionForUpdate(
    tx: DbTransaction,
    tokenHash: string
  ) {
    const [row] = await tx
      .select()
      .from(livePlaybackSessions)
      .where(
        and(
          eq(livePlaybackSessions.tokenHash, tokenHash),
          isNull(livePlaybackSessions.deletedAt)
        )
      )
      .limit(1)
      .for("update");
    return row ?? null;
  }

  static async updatePlaybackSession(
    playbackSessionId: string,
    values: PlaybackUpdate,
    executor: typeof DBClient | DbTransaction = DBClient
  ) {
    const [row] = await executor
      .update(livePlaybackSessions)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(livePlaybackSessions.id, playbackSessionId))
      .returning();
    return row ?? null;
  }

  static async countOtherOpenPlaybackSessionsForSessionUser(
    tx: DbTransaction,
    input: {
      sessionId: string;
      userId: string;
      excludePlaybackSessionId: string;
      now: Date;
    }
  ) {
    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(livePlaybackSessions)
      .where(
        and(
          eq(livePlaybackSessions.sessionId, input.sessionId),
          eq(livePlaybackSessions.userId, input.userId),
          ne(livePlaybackSessions.id, input.excludePlaybackSessionId),
          isNotNull(livePlaybackSessions.joinedAt),
          isNull(livePlaybackSessions.endedAt),
          isNull(livePlaybackSessions.deletedAt),
          gt(livePlaybackSessions.expiresAt, input.now)
        )
      );
    return row?.count ?? 0;
  }

  static async closeOpenPlaybackSessionsForSession(
    sessionId: string,
    now: Date = new Date()
  ) {
    await DBClient.update(livePlaybackSessions)
      .set({ endedAt: now, updatedAt: now })
      .where(
        and(
          eq(livePlaybackSessions.sessionId, sessionId),
          isNull(livePlaybackSessions.endedAt),
          isNull(livePlaybackSessions.deletedAt)
        )
      );
  }

  static async closeOpenPlaybackSessionsForRecording(
    recordingId: string,
    now: Date = new Date()
  ) {
    await DBClient.update(livePlaybackSessions)
      .set({ endedAt: now, updatedAt: now })
      .where(
        and(
          eq(livePlaybackSessions.recordingId, recordingId),
          isNull(livePlaybackSessions.endedAt),
          isNull(livePlaybackSessions.deletedAt)
        )
      );
  }
}
