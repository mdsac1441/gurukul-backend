import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courseEnrollments } from "../course/enrollments";
import { courses } from "../course/courses";
import { users } from "../user/user";
import {
  liveAttendanceStatusEnum,
  liveChatMessageTypeEnum,
  liveDoubtStatusEnum,
} from "./enum";
import { liveSessions } from "./sessions";

export const liveAttendance = pgTable(
  "live_attendance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id").references(() => courseEnrollments.id, {
      onDelete: "set null",
    }),

    firstJoinedAt: timestamp("first_joined_at").defaultNow().notNull(),
    lastHeartbeatAt: timestamp("last_heartbeat_at"),
    leftAt: timestamp("left_at"),
    totalWatchSeconds: integer("total_watch_seconds").default(0).notNull(),
    heartbeatCount: integer("heartbeat_count").default(0).notNull(),
    joinCount: integer("join_count").default(0).notNull(),
    status: liveAttendanceStatusEnum("status").default("JOINED").notNull(),
    firstIpAddress: varchar("first_ip_address", { length: 64 }),
    firstUserAgent: varchar("first_user_agent", { length: 500 }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_attendance_session_user_unique").on(
      t.sessionId,
      t.userId
    ),
    index("live_attendance_session_idx").on(t.sessionId),
    index("live_attendance_user_idx").on(t.userId),
    index("live_attendance_status_idx").on(t.status),
    check(
      "live_attendance_watch_seconds_check",
      sql`${t.totalWatchSeconds} >= 0`
    ),
    check(
      "live_attendance_heartbeat_count_check",
      sql`${t.heartbeatCount} >= 0`
    ),
  ]
);

export const liveChatMessages = pgTable(
  "live_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    message: text("message").notNull(),
    type: liveChatMessageTypeEnum("type").default("TEXT").notNull(),
    isPinned: boolean("is_pinned").default(false).notNull(),
    isDeleted: boolean("is_deleted").default(false).notNull(),
    deletedByUserId: uuid("deleted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => [
    index("live_chat_messages_session_created_idx").on(
      t.sessionId,
      t.createdAt
    ),
    index("live_chat_messages_user_session_idx").on(t.userId, t.sessionId),
    index("live_chat_messages_deleted_idx").on(t.sessionId, t.isDeleted),
    check(
      "live_chat_messages_length_check",
      sql`char_length(${t.message}) between 1 and 1000`
    ),
  ]
);

export const liveDoubts = pgTable(
  "live_doubts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id").references(() => courseEnrollments.id, {
      onDelete: "set null",
    }),
    question: text("question").notNull(),
    status: liveDoubtStatusEnum("status").default("OPEN").notNull(),
    isPinned: boolean("is_pinned").default(false).notNull(),
    moderatedByUserId: uuid("moderated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    moderatedAt: timestamp("moderated_at"),
    moderationNote: varchar("moderation_note", { length: 500 }),
    ...timestamps,
  },
  (t) => [
    index("live_doubts_session_status_idx").on(t.sessionId, t.status),
    index("live_doubts_user_created_idx").on(t.userId, t.createdAt),
    index("live_doubts_course_status_idx").on(t.courseId, t.status),
    check(
      "live_doubts_length_check",
      sql`char_length(${t.question}) between 1 and 2000`
    ),
  ]
);

export const liveDoubtReplies = pgTable(
  "live_doubt_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    doubtId: uuid("doubt_id")
      .references(() => liveDoubts.id, { onDelete: "cascade" })
      .notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    authorRole: varchar("author_role", { length: 20 }).default("FACULTY").notNull(),
    message: text("message").notNull(),
    isDeleted: boolean("is_deleted").default(false).notNull(),
    ...timestamps,
  },
  (t) => [
    index("live_doubt_replies_doubt_created_idx").on(t.doubtId, t.createdAt),
    index("live_doubt_replies_author_idx").on(t.authorUserId),
    check(
      "live_doubt_replies_length_check",
      sql`char_length(${t.message}) between 1 and 2000`
    ),
  ]
);

export const liveFeedback = pgTable(
  "live_feedback",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id").references(() => courseEnrollments.id, {
      onDelete: "set null",
    }),
    rating: integer("rating").notNull(),
    comment: text("comment").default("").notNull(),
    isAnonymous: boolean("is_anonymous").default(false).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_feedback_session_user_unique").on(t.sessionId, t.userId),
    index("live_feedback_session_rating_idx").on(t.sessionId, t.rating),
    check(
      "live_feedback_rating_check",
      sql`${t.rating} between 1 and 5`
    ),
    check(
      "live_feedback_comment_length_check",
      sql`char_length(${t.comment}) <= 2000`
    ),
  ]
);
