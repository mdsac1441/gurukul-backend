import { pgEnum } from "drizzle-orm/pg-core";

export const liveProviderEnum = pgEnum("live_provider", ["YOUTUBE"]);

export const liveSessionStatusEnum = pgEnum("live_session_status", [
  "DRAFT",
  "SCHEDULED",
  "LIVE",
  "ENDED",
  "CANCELLED",
]);

export const liveYoutubePrivacyEnum = pgEnum("live_youtube_privacy", [
  "PUBLIC",
  "UNLISTED",
  "PRIVATE",
]);

export const liveAttendanceStatusEnum = pgEnum("live_attendance_status", [
  "JOINED",
  "ATTENDED",
  "PARTIAL",
]);

export const liveChatMessageTypeEnum = pgEnum("live_chat_message_type", [
  "TEXT",
  "ANNOUNCEMENT",
]);

export const liveDoubtStatusEnum = pgEnum("live_doubt_status", [
  "OPEN",
  "ANSWERED",
  "RESOLVED",
  "HIDDEN",
]);

export const liveQuizStatusEnum = pgEnum("live_quiz_status", [
  "DRAFT",
  "SCHEDULED",
  "ACTIVE",
  "ENDED",
  "CANCELLED",
]);

export const liveRecordingStatusEnum = pgEnum("live_recording_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);
