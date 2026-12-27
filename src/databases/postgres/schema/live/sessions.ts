import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courses } from "../course/courses";
import { courseSubjects } from "../course/courseStructure";
import { faculties } from "../course/faculties";
import { users } from "../user/user";
import {
  liveProviderEnum,
  liveSessionStatusEnum,
  liveYoutubePrivacyEnum,
} from "./enum";

export const liveSessions = pgTable(
  "live_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id").references(() => courseSubjects.id, {
      onDelete: "set null",
    }),

    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").default("").notNull(),
    provider: liveProviderEnum("provider").default("YOUTUBE").notNull(),
    status: liveSessionStatusEnum("status").default("DRAFT").notNull(),
    privacyStatus: liveYoutubePrivacyEnum("privacy_status")
      .default("UNLISTED")
      .notNull(),

    youtubeVideoId: varchar("youtube_video_id", { length: 20 }),
    youtubeBroadcastId: varchar("youtube_broadcast_id", { length: 100 }),
    youtubeStreamId: varchar("youtube_stream_id", { length: 100 }),
    youtubeChannelId: varchar("youtube_channel_id", { length: 100 }),
    /// Owner of the OAuth account used to create/manage the YouTube broadcast.
    youtubeOwnerUserId: uuid("youtube_owner_user_id").references(() => users.id, {
      onDelete: "set null",
    }),

    /// True only when the attached YouTube video is verified playable in an
    /// external embedded player. Private videos and embedding-disabled videos
    /// are intentionally reported as unsupported instead of faking playback.
    playbackSupported: boolean("playback_supported").default(false).notNull(),
    playbackUnavailableReason: varchar("playback_unavailable_reason", {
      length: 500,
    })
      .default("")
      .notNull(),

    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at"),
    actualStartedAt: timestamp("actual_started_at"),
    actualEndedAt: timestamp("actual_ended_at"),

    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [
    index("live_sessions_course_status_idx").on(t.courseId, t.status),
    index("live_sessions_status_starts_idx").on(t.status, t.startsAt),
    index("live_sessions_starts_at_idx").on(t.startsAt),
    index("live_sessions_youtube_video_idx").on(t.youtubeVideoId),
    index("live_sessions_youtube_broadcast_idx").on(t.youtubeBroadcastId),
    index("live_sessions_youtube_owner_idx").on(t.youtubeOwnerUserId),
    check(
      "live_sessions_time_range_check",
      sql`${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`
    ),
  ]
);

export const liveSessionFaculty = pgTable(
  "live_session_faculty",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    facultyId: uuid("faculty_id").references(() => faculties.id, {
      onDelete: "cascade",
    }),
    /// Authenticated user allowed to access faculty endpoints for the session.
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    role: varchar("role", { length: 100 }).default("Faculty").notNull(),
    isPrimary: boolean("is_primary").default(false).notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at").defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_session_faculty_session_faculty_unique").on(
      t.sessionId,
      t.facultyId
    ),
    uniqueIndex("live_session_faculty_session_user_unique").on(
      t.sessionId,
      t.userId
    ),
    index("live_session_faculty_session_idx").on(t.sessionId),
    index("live_session_faculty_user_idx").on(t.userId),
    index("live_session_faculty_faculty_idx").on(t.facultyId),
    check(
      "live_session_faculty_member_check",
      sql`${t.facultyId} is not null or ${t.userId} is not null`
    ),
  ]
);
