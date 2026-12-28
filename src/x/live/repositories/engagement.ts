import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  sql,
} from "drizzle-orm";
import {
  auths,
  DBClient,
  liveAttendance,
  liveChatMessages,
  liveDoubtReplies,
  liveDoubts,
  liveFeedback,
  users,
} from "../../../databases/postgres/schema";

type AttendanceInsert = typeof liveAttendance.$inferInsert;
type AttendanceUpdate = Partial<AttendanceInsert>;
type ChatInsert = typeof liveChatMessages.$inferInsert;
type ChatUpdate = Partial<ChatInsert>;
type DoubtInsert = typeof liveDoubts.$inferInsert;
type DoubtUpdate = Partial<DoubtInsert>;
type ReplyInsert = typeof liveDoubtReplies.$inferInsert;
type ReplyUpdate = Partial<ReplyInsert>;
type FeedbackInsert = typeof liveFeedback.$inferInsert;
type FeedbackUpdate = Partial<FeedbackInsert>;

type DbTransaction = Parameters<Parameters<typeof DBClient.transaction>[0]>[0];

export interface DoubtListFilter {
  sessionId: string;
  includeHidden: boolean;
  onlyUserId?: string;
  status?: "OPEN" | "ANSWERED" | "RESOLVED" | "HIDDEN";
  page: number;
  limit: number;
}

export interface AdminDoubtListFilter {
  sessionId?: string;
  courseId?: string;
  status?: "OPEN" | "ANSWERED" | "RESOLVED" | "HIDDEN";
  page: number;
  limit: number;
}

export default class LiveEngagementRepository {
  /// Attendance

  static async findAttendance(sessionId: string, userId: string) {
    const [row] = await DBClient.select()
      .from(liveAttendance)
      .where(
        and(
          eq(liveAttendance.sessionId, sessionId),
          eq(liveAttendance.userId, userId),
          isNull(liveAttendance.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async findAttendanceForUpdate(
    tx: DbTransaction,
    sessionId: string,
    userId: string
  ) {
    const [row] = await tx
      .select()
      .from(liveAttendance)
      .where(
        and(
          eq(liveAttendance.sessionId, sessionId),
          eq(liveAttendance.userId, userId),
          isNull(liveAttendance.deletedAt)
        )
      )
      .limit(1)
      .for("update");
    return row ?? null;
  }

  static async insertAttendanceIfAbsent(
    tx: DbTransaction,
    values: AttendanceInsert
  ) {
    const [row] = await tx
      .insert(liveAttendance)
      .values(values)
      .onConflictDoNothing({
        target: [liveAttendance.sessionId, liveAttendance.userId],
      })
      .returning();
    return row ?? null;
  }

  static async updateAttendance(
    tx: DbTransaction,
    attendanceId: string,
    values: AttendanceUpdate
  ) {
    const [row] = await tx
      .update(liveAttendance)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(liveAttendance.id, attendanceId))
      .returning();
    return row ?? null;
  }

  static async closeOpenAttendanceForSession(
    sessionId: string,
    now: Date = new Date()
  ) {
    await DBClient.update(liveAttendance)
      .set({ leftAt: now, updatedAt: now })
      .where(
        and(
          eq(liveAttendance.sessionId, sessionId),
          isNull(liveAttendance.leftAt),
          isNull(liveAttendance.deletedAt)
        )
      );
  }

  static async listAttendanceBySession(sessionId: string) {
    return DBClient.select({
      attendance: liveAttendance,
      user: {
        id: users.id,
        nickName: users.nickName,
        email: auths.email,
      },
    })
      .from(liveAttendance)
      .leftJoin(users, eq(users.id, liveAttendance.userId))
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(
        and(
          eq(liveAttendance.sessionId, sessionId),
          isNull(liveAttendance.deletedAt)
        )
      )
      .orderBy(asc(liveAttendance.firstJoinedAt));
  }

  /// Chat

  static async createChatMessage(values: ChatInsert) {
    const [row] = await DBClient.insert(liveChatMessages)
      .values(values)
      .returning();
    return row;
  }

  static async findChatMessageById(messageId: string) {
    const [row] = await DBClient.select()
      .from(liveChatMessages)
      .where(
        and(
          eq(liveChatMessages.id, messageId),
          isNull(liveChatMessages.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async listChatMessages(
    sessionId: string,
    filter: { limit: number; before?: Date | null; includeDeleted?: boolean }
  ) {
    const conditions = [eq(liveChatMessages.sessionId, sessionId)];
    if (!filter.includeDeleted) {
      conditions.push(eq(liveChatMessages.isDeleted, false));
      conditions.push(isNull(liveChatMessages.deletedAt));
    }
    if (filter.before) {
      conditions.push(sql`${liveChatMessages.createdAt} < ${filter.before}`);
    }
    return DBClient.select({
      message: liveChatMessages,
      user: {
        id: users.id,
        nickName: users.nickName,
        email: auths.email,
      },
    })
      .from(liveChatMessages)
      .leftJoin(users, eq(users.id, liveChatMessages.userId))
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(and(...conditions))
      .orderBy(desc(liveChatMessages.createdAt))
      .limit(filter.limit);
  }

  static async updateChatMessage(messageId: string, values: ChatUpdate) {
    const [row] = await DBClient.update(liveChatMessages)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(liveChatMessages.id, messageId))
      .returning();
    return row ?? null;
  }

  /// Doubts

  static async createDoubt(values: DoubtInsert) {
    const [row] = await DBClient.insert(liveDoubts).values(values).returning();
    return row;
  }

  static async findDoubtById(doubtId: string) {
    const [row] = await DBClient.select()
      .from(liveDoubts)
      .where(and(eq(liveDoubts.id, doubtId), isNull(liveDoubts.deletedAt)))
      .limit(1);
    return row ?? null;
  }

  static async updateDoubt(doubtId: string, values: DoubtUpdate) {
    const [row] = await DBClient.update(liveDoubts)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(liveDoubts.id, doubtId), isNull(liveDoubts.deletedAt)))
      .returning();
    return row ?? null;
  }

  static async listDoubts(filter: DoubtListFilter) {
    const conditions = [
      eq(liveDoubts.sessionId, filter.sessionId),
      isNull(liveDoubts.deletedAt),
    ];
    if (!filter.includeHidden) {
      conditions.push(ne(liveDoubts.status, "HIDDEN"));
    }
    if (filter.onlyUserId) {
      conditions.push(eq(liveDoubts.userId, filter.onlyUserId));
    }
    if (filter.status) {
      conditions.push(eq(liveDoubts.status, filter.status));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveDoubts)
        .where(whereClause)
        .orderBy(desc(liveDoubts.isPinned), desc(liveDoubts.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveDoubts)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async listAdminDoubts(filter: AdminDoubtListFilter) {
    const conditions = [isNull(liveDoubts.deletedAt)];
    if (filter.sessionId) conditions.push(eq(liveDoubts.sessionId, filter.sessionId));
    if (filter.courseId) conditions.push(eq(liveDoubts.courseId, filter.courseId));
    if (filter.status) conditions.push(eq(liveDoubts.status, filter.status));

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select({
        doubt: liveDoubts,
        user: {
          id: users.id,
          nickName: users.nickName,
          email: auths.email,
        },
      })
        .from(liveDoubts)
        .leftJoin(users, eq(users.id, liveDoubts.userId))
        .leftJoin(auths, eq(auths.id, users.authId))
        .where(whereClause)
        .orderBy(desc(liveDoubts.isPinned), desc(liveDoubts.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveDoubts)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async createDoubtReply(values: ReplyInsert) {
    const [row] = await DBClient.insert(liveDoubtReplies)
      .values(values)
      .returning();
    return row;
  }

  static async findDoubtReplyById(replyId: string) {
    const [row] = await DBClient.select()
      .from(liveDoubtReplies)
      .where(
        and(
          eq(liveDoubtReplies.id, replyId),
          eq(liveDoubtReplies.isDeleted, false),
          isNull(liveDoubtReplies.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async updateDoubtReply(replyId: string, values: ReplyUpdate) {
    const [row] = await DBClient.update(liveDoubtReplies)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(liveDoubtReplies.id, replyId))
      .returning();
    return row ?? null;
  }

  static async listRepliesByDoubtIds(doubtIds: string[]) {
    if (doubtIds.length === 0) return [];
    return DBClient.select()
      .from(liveDoubtReplies)
      .where(
        and(
          inArray(liveDoubtReplies.doubtId, doubtIds),
          eq(liveDoubtReplies.isDeleted, false),
          isNull(liveDoubtReplies.deletedAt)
        )
      )
      .orderBy(asc(liveDoubtReplies.createdAt));
  }

  /// Feedback

  static async createFeedback(values: FeedbackInsert) {
    const [row] = await DBClient.insert(liveFeedback)
      .values(values)
      .returning();
    return row;
  }

  static async findFeedback(sessionId: string, userId: string) {
    const [row] = await DBClient.select()
      .from(liveFeedback)
      .where(
        and(
          eq(liveFeedback.sessionId, sessionId),
          eq(liveFeedback.userId, userId),
          isNull(liveFeedback.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async updateFeedback(feedbackId: string, values: FeedbackUpdate) {
    const [row] = await DBClient.update(liveFeedback)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(liveFeedback.id, feedbackId))
      .returning();
    return row ?? null;
  }

  static async upsertFeedback(values: FeedbackInsert) {
    const now = new Date();
    const [row] = await DBClient.insert(liveFeedback)
      .values(values)
      .onConflictDoUpdate({
        target: [liveFeedback.sessionId, liveFeedback.userId],
        set: {
          rating: values.rating,
          comment: values.comment ?? "",
          isAnonymous: values.isAnonymous ?? false,
          enrollmentId: values.enrollmentId ?? null,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();
    return row;
  }

  static async listFeedbackBySession(sessionId: string) {
    return DBClient.select({
      feedback: liveFeedback,
      user: {
        id: users.id,
        nickName: users.nickName,
        email: auths.email,
      },
    })
      .from(liveFeedback)
      .leftJoin(users, eq(users.id, liveFeedback.userId))
      .leftJoin(auths, eq(auths.id, users.authId))
      .where(
        and(
          eq(liveFeedback.sessionId, sessionId),
          isNull(liveFeedback.deletedAt)
        )
      )
      .orderBy(desc(liveFeedback.createdAt));
  }
}
