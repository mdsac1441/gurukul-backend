import {
  and,
  desc,
  eq,
  gte,
  isNull,
  lte,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  DBClient,
  liveRecordings,
} from "../../../databases/postgres/schema";

type RecordingInsert = typeof liveRecordings.$inferInsert;
type RecordingUpdate = Partial<RecordingInsert>;

export interface AdminRecordingListFilter {
  courseId?: string;
  sessionId?: string;
  status?: "PENDING" | "APPROVED" | "REJECTED";
  page: number;
  limit: number;
}

export default class LiveRecordingRepository {
  static async createRecording(values: RecordingInsert) {
    const [row] = await DBClient.insert(liveRecordings)
      .values(values)
      .returning();
    return row;
  }

  static async findRecordingById(recordingId: string, includeDeleted = false) {
    const conditions = [eq(liveRecordings.id, recordingId)];
    if (!includeDeleted) conditions.push(isNull(liveRecordings.deletedAt));
    const [row] = await DBClient.select()
      .from(liveRecordings)
      .where(and(...conditions))
      .limit(1);
    return row ?? null;
  }

  static async findRecordingBySessionAndVideo(
    sessionId: string,
    youtubeVideoId: string
  ) {
    const [row] = await DBClient.select()
      .from(liveRecordings)
      .where(
        and(
          eq(liveRecordings.sessionId, sessionId),
          eq(liveRecordings.youtubeVideoId, youtubeVideoId),
          isNull(liveRecordings.deletedAt)
        )
      )
      .limit(1);
    return row ?? null;
  }

  static async updateRecording(
    recordingId: string,
    values: RecordingUpdate
  ) {
    const [row] = await DBClient.update(liveRecordings)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(liveRecordings.id, recordingId),
          isNull(liveRecordings.deletedAt)
        )
      )
      .returning();
    return row ?? null;
  }

  static async listRecordingsBySession(sessionId: string) {
    return DBClient.select()
      .from(liveRecordings)
      .where(
        and(
          eq(liveRecordings.sessionId, sessionId),
          isNull(liveRecordings.deletedAt)
        )
      )
      .orderBy(desc(liveRecordings.createdAt));
  }

  static async listAdminRecordings(filter: AdminRecordingListFilter) {
    const conditions = [isNull(liveRecordings.deletedAt)];
    if (filter.courseId) {
      conditions.push(eq(liveRecordings.courseId, filter.courseId));
    }
    if (filter.sessionId) {
      conditions.push(eq(liveRecordings.sessionId, filter.sessionId));
    }
    if (filter.status) {
      conditions.push(eq(liveRecordings.status, filter.status));
    }

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveRecordings)
        .where(whereClause)
        .orderBy(desc(liveRecordings.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveRecordings)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }

  static async listApprovedRecordingsForCourse(
    courseId: string,
    filter: { page: number; limit: number; now?: Date }
  ) {
    const now = filter.now ?? new Date();
    const conditions = [
      eq(liveRecordings.courseId, courseId),
      eq(liveRecordings.status, "APPROVED"),
      eq(liveRecordings.embeddingEnabled, true),
      ne(liveRecordings.privacyStatus, "PRIVATE"),
      isNull(liveRecordings.deletedAt),
      or(
        isNull(liveRecordings.availableFrom),
        lte(liveRecordings.availableFrom, now)
      )!,
      or(
        isNull(liveRecordings.availableUntil),
        gte(liveRecordings.availableUntil, now)
      )!,
    ];

    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(liveRecordings)
        .where(whereClause)
        .orderBy(desc(liveRecordings.approvedAt), desc(liveRecordings.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(liveRecordings)
        .where(whereClause),
    ]);
    return { rows, total: count ?? 0 };
  }
}
