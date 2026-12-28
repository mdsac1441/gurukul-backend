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
  liveProviderEnum,
  liveRecordingStatusEnum,
  liveYoutubePrivacyEnum,
} from "./enum";
import { liveSessions } from "./sessions";

export const liveRecordings = pgTable(
  "live_recordings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").default("").notNull(),
    provider: liveProviderEnum("provider").default("YOUTUBE").notNull(),
    youtubeVideoId: varchar("youtube_video_id", { length: 20 }).notNull(),
    thumbnailUrl: varchar("thumbnail_url", { length: 1000 }).default("").notNull(),
    durationSec: integer("duration_sec").default(0).notNull(),

    /// Verified from YouTube videos.list; private or non-embeddable videos are
    /// stored for admin review but can never be approved for student playback.
    privacyStatus: liveYoutubePrivacyEnum("privacy_status").notNull(),
    embeddingEnabled: boolean("embedding_enabled").default(false).notNull(),

    status: liveRecordingStatusEnum("status").default("PENDING").notNull(),
    availableFrom: timestamp("available_from"),
    availableUntil: timestamp("available_until"),

    submittedByUserId: uuid("submitted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at"),
    rejectedByUserId: uuid("rejected_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    rejectedAt: timestamp("rejected_at"),
    rejectionReason: varchar("rejection_reason", { length: 500 }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_recordings_session_video_unique").on(
      t.sessionId,
      t.youtubeVideoId
    ),
    index("live_recordings_course_status_idx").on(t.courseId, t.status),
    index("live_recordings_session_idx").on(t.sessionId),
    index("live_recordings_status_idx").on(t.status),
    index("live_recordings_youtube_video_idx").on(t.youtubeVideoId),
    check(
      "live_recordings_duration_check",
      sql`${t.durationSec} >= 0`
    ),
    check(
      "live_recordings_availability_range_check",
      sql`${t.availableFrom} is null or ${t.availableUntil} is null or ${t.availableUntil} > ${t.availableFrom}`
    ),
  ]
);

export const livePlaybackSessions = pgTable(
  "live_playback_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id")
      .references(() => courseEnrollments.id, { onDelete: "cascade" })
      .notNull(),
    sessionId: uuid("session_id").references(() => liveSessions.id, {
      onDelete: "cascade",
    }),
    recordingId: uuid("recording_id").references(() => liveRecordings.id, {
      onDelete: "cascade",
    }),

    /// SHA-256 of the signed playback token. The raw token is never stored.
    tokenHash: varchar("token_hash", { length: 128 }).notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: varchar("user_agent", { length: 500 }),

    startedAt: timestamp("started_at").defaultNow().notNull(),
    joinedAt: timestamp("joined_at"),
    expiresAt: timestamp("expires_at").notNull(),
    lastHeartbeatAt: timestamp("last_heartbeat_at"),
    endedAt: timestamp("ended_at"),
    totalWatchSeconds: integer("total_watch_seconds").default(0).notNull(),
    heartbeatCount: integer("heartbeat_count").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("live_playback_sessions_token_hash_unique").on(t.tokenHash),
    index("live_playback_sessions_user_idx").on(t.userId),
    index("live_playback_sessions_session_idx").on(t.sessionId),
    index("live_playback_sessions_recording_idx").on(t.recordingId),
    index("live_playback_sessions_expires_idx").on(t.expiresAt),
    check(
      "live_playback_sessions_target_check",
      sql`((${t.sessionId} is not null)::int + (${t.recordingId} is not null)::int) = 1`
    ),
    check(
      "live_playback_sessions_watch_seconds_check",
      sql`${t.totalWatchSeconds} >= 0`
    ),
    check(
      "live_playback_sessions_heartbeat_count_check",
      sql`${t.heartbeatCount} >= 0`
    ),
  ]
);
