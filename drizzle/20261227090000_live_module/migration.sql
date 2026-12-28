CREATE TYPE "live_provider" AS ENUM('YOUTUBE');--> statement-breakpoint
CREATE TYPE "live_session_status" AS ENUM('DRAFT', 'SCHEDULED', 'LIVE', 'ENDED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "live_youtube_privacy" AS ENUM('PUBLIC', 'UNLISTED', 'PRIVATE');--> statement-breakpoint
CREATE TYPE "live_attendance_status" AS ENUM('JOINED', 'ATTENDED', 'PARTIAL');--> statement-breakpoint
CREATE TYPE "live_chat_message_type" AS ENUM('TEXT', 'ANNOUNCEMENT');--> statement-breakpoint
CREATE TYPE "live_doubt_status" AS ENUM('OPEN', 'ANSWERED', 'RESOLVED', 'HIDDEN');--> statement-breakpoint
CREATE TYPE "live_quiz_status" AS ENUM('DRAFT', 'SCHEDULED', 'ACTIVE', 'ENDED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "live_recording_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TABLE "user_google_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"google_sub" varchar(255) NOT NULL,
	"email" varchar(255) NOT NULL,
	"name" varchar(255) DEFAULT '' NOT NULL,
	"picture_url" varchar(1000) DEFAULT '' NOT NULL,
	"scopes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text,
	"token_expires_at" timestamp,
	"youtube_channel_id" varchar(100) DEFAULT '' NOT NULL,
	"youtube_channel_title" varchar(500) DEFAULT '' NOT NULL,
	"revoked_at" timestamp,
	"last_synced_at" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE UNIQUE INDEX "user_google_accounts_user_unique" ON "user_google_accounts" ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_google_accounts_google_sub_unique" ON "user_google_accounts" ("google_sub");--> statement-breakpoint
CREATE INDEX "user_google_accounts_email_idx" ON "user_google_accounts" ("email");--> statement-breakpoint
ALTER TABLE "user_google_accounts" ADD CONSTRAINT "user_google_accounts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TABLE "live_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"subject_id" uuid,
	"title" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"provider" "live_provider" DEFAULT 'YOUTUBE'::"live_provider" NOT NULL,
	"status" "live_session_status" DEFAULT 'DRAFT'::"live_session_status" NOT NULL,
	"privacy_status" "live_youtube_privacy" DEFAULT 'UNLISTED'::"live_youtube_privacy" NOT NULL,
	"youtube_video_id" varchar(20),
	"youtube_broadcast_id" varchar(100),
	"youtube_stream_id" varchar(100),
	"youtube_channel_id" varchar(100),
	"youtube_owner_user_id" uuid,
	"playback_supported" boolean DEFAULT false NOT NULL,
	"playback_unavailable_reason" varchar(500) DEFAULT '' NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp,
	"actual_started_at" timestamp,
	"actual_ended_at" timestamp,
	"created_by_user_id" uuid,
	"metadata" jsonb,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_sessions_time_range_check" CHECK ("ends_at" is null or "ends_at" > "starts_at")
);
--> statement-breakpoint
CREATE INDEX "live_sessions_course_status_idx" ON "live_sessions" ("course_id","status");--> statement-breakpoint
CREATE INDEX "live_sessions_status_starts_idx" ON "live_sessions" ("status","starts_at");--> statement-breakpoint
CREATE INDEX "live_sessions_starts_at_idx" ON "live_sessions" ("starts_at");--> statement-breakpoint
CREATE INDEX "live_sessions_youtube_video_idx" ON "live_sessions" ("youtube_video_id");--> statement-breakpoint
CREATE INDEX "live_sessions_youtube_broadcast_idx" ON "live_sessions" ("youtube_broadcast_id");--> statement-breakpoint
CREATE INDEX "live_sessions_youtube_owner_idx" ON "live_sessions" ("youtube_owner_user_id");--> statement-breakpoint
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_youtube_owner_user_id_users_id_fkey" FOREIGN KEY ("youtube_owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "live_sessions" ADD CONSTRAINT "live_sessions_created_by_user_id_users_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_session_faculty" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"faculty_id" uuid,
	"user_id" uuid,
	"role" varchar(100) DEFAULT 'Faculty' NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"assigned_by_user_id" uuid,
	"assigned_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_session_faculty_member_check" CHECK ("faculty_id" is not null or "user_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_session_faculty_session_faculty_unique" ON "live_session_faculty" ("session_id","faculty_id");--> statement-breakpoint
CREATE UNIQUE INDEX "live_session_faculty_session_user_unique" ON "live_session_faculty" ("session_id","user_id");--> statement-breakpoint
CREATE INDEX "live_session_faculty_session_idx" ON "live_session_faculty" ("session_id");--> statement-breakpoint
CREATE INDEX "live_session_faculty_user_idx" ON "live_session_faculty" ("user_id");--> statement-breakpoint
CREATE INDEX "live_session_faculty_faculty_idx" ON "live_session_faculty" ("faculty_id");--> statement-breakpoint
ALTER TABLE "live_session_faculty" ADD CONSTRAINT "live_session_faculty_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_session_faculty" ADD CONSTRAINT "live_session_faculty_faculty_id_faculties_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_session_faculty" ADD CONSTRAINT "live_session_faculty_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_session_faculty" ADD CONSTRAINT "live_session_faculty_assigned_by_user_id_users_id_fkey" FOREIGN KEY ("assigned_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid,
	"first_joined_at" timestamp DEFAULT now() NOT NULL,
	"last_heartbeat_at" timestamp,
	"left_at" timestamp,
	"total_watch_seconds" integer DEFAULT 0 NOT NULL,
	"heartbeat_count" integer DEFAULT 0 NOT NULL,
	"join_count" integer DEFAULT 0 NOT NULL,
	"status" "live_attendance_status" DEFAULT 'JOINED'::"live_attendance_status" NOT NULL,
	"first_ip_address" varchar(64),
	"first_user_agent" varchar(500),
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_attendance_watch_seconds_check" CHECK ("total_watch_seconds" >= 0),
	CONSTRAINT "live_attendance_heartbeat_count_check" CHECK ("heartbeat_count" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_attendance_session_user_unique" ON "live_attendance" ("session_id","user_id");--> statement-breakpoint
CREATE INDEX "live_attendance_session_idx" ON "live_attendance" ("session_id");--> statement-breakpoint
CREATE INDEX "live_attendance_user_idx" ON "live_attendance" ("user_id");--> statement-breakpoint
CREATE INDEX "live_attendance_status_idx" ON "live_attendance" ("status");--> statement-breakpoint
ALTER TABLE "live_attendance" ADD CONSTRAINT "live_attendance_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_attendance" ADD CONSTRAINT "live_attendance_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_attendance" ADD CONSTRAINT "live_attendance_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"message" text NOT NULL,
	"type" "live_chat_message_type" DEFAULT 'TEXT'::"live_chat_message_type" NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"deleted_by_user_id" uuid,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_chat_messages_length_check" CHECK (char_length("message") between 1 and 1000)
);
--> statement-breakpoint
CREATE INDEX "live_chat_messages_session_created_idx" ON "live_chat_messages" ("session_id","created_at");--> statement-breakpoint
CREATE INDEX "live_chat_messages_user_session_idx" ON "live_chat_messages" ("user_id","session_id");--> statement-breakpoint
CREATE INDEX "live_chat_messages_deleted_idx" ON "live_chat_messages" ("session_id","is_deleted");--> statement-breakpoint
ALTER TABLE "live_chat_messages" ADD CONSTRAINT "live_chat_messages_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_chat_messages" ADD CONSTRAINT "live_chat_messages_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_chat_messages" ADD CONSTRAINT "live_chat_messages_deleted_by_user_id_users_id_fkey" FOREIGN KEY ("deleted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_doubts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid,
	"question" text NOT NULL,
	"status" "live_doubt_status" DEFAULT 'OPEN'::"live_doubt_status" NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"moderated_by_user_id" uuid,
	"moderated_at" timestamp,
	"moderation_note" varchar(500),
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_doubts_length_check" CHECK (char_length("question") between 1 and 2000)
);
--> statement-breakpoint
CREATE INDEX "live_doubts_session_status_idx" ON "live_doubts" ("session_id","status");--> statement-breakpoint
CREATE INDEX "live_doubts_user_created_idx" ON "live_doubts" ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "live_doubts_course_status_idx" ON "live_doubts" ("course_id","status");--> statement-breakpoint
ALTER TABLE "live_doubts" ADD CONSTRAINT "live_doubts_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_doubts" ADD CONSTRAINT "live_doubts_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_doubts" ADD CONSTRAINT "live_doubts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_doubts" ADD CONSTRAINT "live_doubts_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "live_doubts" ADD CONSTRAINT "live_doubts_moderated_by_user_id_users_id_fkey" FOREIGN KEY ("moderated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_doubt_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"doubt_id" uuid NOT NULL,
	"author_user_id" uuid,
	"author_role" varchar(20) DEFAULT 'FACULTY' NOT NULL,
	"message" text NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_doubt_replies_length_check" CHECK (char_length("message") between 1 and 2000)
);
--> statement-breakpoint
CREATE INDEX "live_doubt_replies_doubt_created_idx" ON "live_doubt_replies" ("doubt_id","created_at");--> statement-breakpoint
CREATE INDEX "live_doubt_replies_author_idx" ON "live_doubt_replies" ("author_user_id");--> statement-breakpoint
ALTER TABLE "live_doubt_replies" ADD CONSTRAINT "live_doubt_replies_doubt_id_live_doubts_id_fkey" FOREIGN KEY ("doubt_id") REFERENCES "live_doubts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_doubt_replies" ADD CONSTRAINT "live_doubt_replies_author_user_id_users_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid,
	"rating" integer NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"is_anonymous" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_feedback_rating_check" CHECK ("rating" between 1 and 5),
	CONSTRAINT "live_feedback_comment_length_check" CHECK (char_length("comment") <= 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_feedback_session_user_unique" ON "live_feedback" ("session_id","user_id");--> statement-breakpoint
CREATE INDEX "live_feedback_session_rating_idx" ON "live_feedback" ("session_id","rating");--> statement-breakpoint
ALTER TABLE "live_feedback" ADD CONSTRAINT "live_feedback_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_feedback" ADD CONSTRAINT "live_feedback_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_feedback" ADD CONSTRAINT "live_feedback_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"status" "live_quiz_status" DEFAULT 'DRAFT'::"live_quiz_status" NOT NULL,
	"starts_at" timestamp,
	"ends_at" timestamp,
	"duration_seconds" integer,
	"activated_at" timestamp,
	"ended_at" timestamp,
	"created_by_user_id" uuid,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_quizzes_time_range_check" CHECK ("starts_at" is null or "ends_at" is null or "ends_at" > "starts_at"),
	CONSTRAINT "live_quizzes_duration_check" CHECK ("duration_seconds" is null or ("duration_seconds" > 0 and "duration_seconds" <= 86400))
);
--> statement-breakpoint
CREATE INDEX "live_quizzes_session_idx" ON "live_quizzes" ("session_id");--> statement-breakpoint
CREATE INDEX "live_quizzes_course_status_idx" ON "live_quizzes" ("course_id","status");--> statement-breakpoint
CREATE INDEX "live_quizzes_status_window_idx" ON "live_quizzes" ("status","starts_at","ends_at");--> statement-breakpoint
ALTER TABLE "live_quizzes" ADD CONSTRAINT "live_quizzes_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quizzes" ADD CONSTRAINT "live_quizzes_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quizzes" ADD CONSTRAINT "live_quizzes_created_by_user_id_users_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_quiz_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"quiz_id" uuid NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_index" integer NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"marks" integer DEFAULT 1 NOT NULL,
	"negative_marks" integer DEFAULT 0 NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_quiz_questions_options_count_check" CHECK (jsonb_array_length("options") between 2 and 6),
	CONSTRAINT "live_quiz_questions_correct_index_check" CHECK ("correct_index" >= 0 and "correct_index" < jsonb_array_length("options")),
	CONSTRAINT "live_quiz_questions_marks_check" CHECK ("marks" > 0),
	CONSTRAINT "live_quiz_questions_negative_marks_check" CHECK ("negative_marks" >= 0)
);
--> statement-breakpoint
CREATE INDEX "live_quiz_questions_quiz_order_idx" ON "live_quiz_questions" ("quiz_id","display_order");--> statement-breakpoint
ALTER TABLE "live_quiz_questions" ADD CONSTRAINT "live_quiz_questions_quiz_id_live_quizzes_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "live_quizzes"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE TABLE "live_quiz_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"quiz_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid,
	"selected_option_index" integer NOT NULL,
	"is_correct" boolean NOT NULL,
	"marks_awarded" integer DEFAULT 0 NOT NULL,
	"time_taken_sec" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_quiz_attempts_selected_option_check" CHECK ("selected_option_index" >= 0),
	CONSTRAINT "live_quiz_attempts_time_taken_check" CHECK ("time_taken_sec" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_quiz_attempts_quiz_question_user_unique" ON "live_quiz_attempts" ("quiz_id","question_id","user_id");--> statement-breakpoint
CREATE INDEX "live_quiz_attempts_quiz_user_idx" ON "live_quiz_attempts" ("quiz_id","user_id");--> statement-breakpoint
CREATE INDEX "live_quiz_attempts_session_idx" ON "live_quiz_attempts" ("session_id");--> statement-breakpoint
CREATE INDEX "live_quiz_attempts_question_idx" ON "live_quiz_attempts" ("question_id");--> statement-breakpoint
ALTER TABLE "live_quiz_attempts" ADD CONSTRAINT "live_quiz_attempts_quiz_id_live_quizzes_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "live_quizzes"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quiz_attempts" ADD CONSTRAINT "live_quiz_attempts_question_id_live_quiz_questions_id_fkey" FOREIGN KEY ("question_id") REFERENCES "live_quiz_questions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quiz_attempts" ADD CONSTRAINT "live_quiz_attempts_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quiz_attempts" ADD CONSTRAINT "live_quiz_attempts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_quiz_attempts" ADD CONSTRAINT "live_quiz_attempts_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_recordings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"session_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"provider" "live_provider" DEFAULT 'YOUTUBE'::"live_provider" NOT NULL,
	"youtube_video_id" varchar(20) NOT NULL,
	"thumbnail_url" varchar(1000) DEFAULT '' NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"privacy_status" "live_youtube_privacy" NOT NULL,
	"embedding_enabled" boolean DEFAULT false NOT NULL,
	"status" "live_recording_status" DEFAULT 'PENDING'::"live_recording_status" NOT NULL,
	"available_from" timestamp,
	"available_until" timestamp,
	"submitted_by_user_id" uuid,
	"approved_by_user_id" uuid,
	"approved_at" timestamp,
	"rejected_by_user_id" uuid,
	"rejected_at" timestamp,
	"rejection_reason" varchar(500),
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_recordings_duration_check" CHECK ("duration_sec" >= 0),
	CONSTRAINT "live_recordings_availability_range_check" CHECK ("available_from" is null or "available_until" is null or "available_until" > "available_from")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_recordings_session_video_unique" ON "live_recordings" ("session_id","youtube_video_id");--> statement-breakpoint
CREATE INDEX "live_recordings_course_status_idx" ON "live_recordings" ("course_id","status");--> statement-breakpoint
CREATE INDEX "live_recordings_session_idx" ON "live_recordings" ("session_id");--> statement-breakpoint
CREATE INDEX "live_recordings_status_idx" ON "live_recordings" ("status");--> statement-breakpoint
CREATE INDEX "live_recordings_youtube_video_idx" ON "live_recordings" ("youtube_video_id");--> statement-breakpoint
ALTER TABLE "live_recordings" ADD CONSTRAINT "live_recordings_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_recordings" ADD CONSTRAINT "live_recordings_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_recordings" ADD CONSTRAINT "live_recordings_submitted_by_user_id_users_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "live_recordings" ADD CONSTRAINT "live_recordings_approved_by_user_id_users_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "live_recordings" ADD CONSTRAINT "live_recordings_rejected_by_user_id_users_id_fkey" FOREIGN KEY ("rejected_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
CREATE TABLE "live_playback_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"session_id" uuid,
	"recording_id" uuid,
	"token_hash" varchar(128) NOT NULL,
	"ip_address" varchar(64),
	"user_agent" varchar(500),
	"started_at" timestamp DEFAULT now() NOT NULL,
	"joined_at" timestamp,
	"expires_at" timestamp NOT NULL,
	"last_heartbeat_at" timestamp,
	"ended_at" timestamp,
	"total_watch_seconds" integer DEFAULT 0 NOT NULL,
	"heartbeat_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	CONSTRAINT "live_playback_sessions_target_check" CHECK ((("session_id" is not null)::int + ("recording_id" is not null)::int) = 1),
	CONSTRAINT "live_playback_sessions_watch_seconds_check" CHECK ("total_watch_seconds" >= 0),
	CONSTRAINT "live_playback_sessions_heartbeat_count_check" CHECK ("heartbeat_count" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "live_playback_sessions_token_hash_unique" ON "live_playback_sessions" ("token_hash");--> statement-breakpoint
CREATE INDEX "live_playback_sessions_user_idx" ON "live_playback_sessions" ("user_id");--> statement-breakpoint
CREATE INDEX "live_playback_sessions_session_idx" ON "live_playback_sessions" ("session_id");--> statement-breakpoint
CREATE INDEX "live_playback_sessions_recording_idx" ON "live_playback_sessions" ("recording_id");--> statement-breakpoint
CREATE INDEX "live_playback_sessions_expires_idx" ON "live_playback_sessions" ("expires_at");--> statement-breakpoint
ALTER TABLE "live_playback_sessions" ADD CONSTRAINT "live_playback_sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_playback_sessions" ADD CONSTRAINT "live_playback_sessions_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_playback_sessions" ADD CONSTRAINT "live_playback_sessions_session_id_live_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "live_sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "live_playback_sessions" ADD CONSTRAINT "live_playback_sessions_recording_id_live_recordings_id_fkey" FOREIGN KEY ("recording_id") REFERENCES "live_recordings"("id") ON DELETE CASCADE;
