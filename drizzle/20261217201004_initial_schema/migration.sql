CREATE TYPE "admin_role" AS ENUM('USER', 'ADMIN', 'SUPER_ADMIN');--> statement-breakpoint
CREATE TYPE "user_status" AS ENUM('PENDING_VERIFICATION', 'ACTIVE', 'INACTIVE', 'SUSPENDED', 'FROZEN', 'BANNED', 'ARCHIVED', 'CLOSED', 'UNDER_REVIEW');--> statement-breakpoint
CREATE TYPE "batch_status" AS ENUM('DRAFT', 'UPCOMING', 'ACTIVE', 'COMPLETED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "course_status" AS ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "discount_type" AS ENUM('PERCENTAGE', 'FIXED');--> statement-breakpoint
CREATE TYPE "enrollment_status" AS ENUM('ACTIVE', 'EXPIRED', 'CANCELLED', 'PENDING');--> statement-breakpoint
CREATE TYPE "lesson_type" AS ENUM('VIDEO', 'LIVE', 'RECORDED');--> statement-breakpoint
CREATE TYPE "material_scope" AS ENUM('BATCH', 'SUBJECT', 'CHAPTER', 'LESSON');--> statement-breakpoint
CREATE TYPE "payment_method" AS ENUM('upi_gpay', 'upi_phonepe', 'card', 'netbanking', 'wallet');--> statement-breakpoint
CREATE TYPE "payment_status" AS ENUM('CREATED', 'PENDING', 'SUCCESS', 'FAILED', 'REFUNDED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"auth_id" uuid NOT NULL,
	"referral_code" varchar(11) NOT NULL UNIQUE,
	"nick_name" varchar(12) UNIQUE,
	"avatar" varchar(255) DEFAULT '',
	"bio" varchar(255) DEFAULT '',
	"status" "user_status" DEFAULT 'ACTIVE'::"user_status",
	"admin_role" "admin_role" DEFAULT 'USER'::"admin_role" NOT NULL,
	"status_updated_at" timestamp,
	"status_updated_by" uuid,
	"status_reason" varchar(255),
	"marketing_consent" boolean DEFAULT false,
	"accepted_terms_at" timestamp,
	"accepted_privacy_at" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "auths" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"email" varchar NOT NULL UNIQUE,
	"phone" varchar,
	"is_email_verified" boolean DEFAULT false,
	"is_phone_verified" boolean DEFAULT false,
	"password" varchar,
	"password_changed_at" timestamp,
	"metadata" jsonb,
	"consent_at" timestamp,
	"retention_until_at" timestamp,
	"email_verified_at" timestamp,
	"phone_verified_at" timestamp,
	"last_login_at" timestamp,
	"last_activity_at" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "auth_rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"auth_id" uuid,
	"email" varchar,
	"phone" varchar,
	"ip_address" varchar(50) NOT NULL,
	"limit_type" varchar(50) NOT NULL,
	"attempt_count" integer DEFAULT 0,
	"window_start" timestamp NOT NULL,
	"window_end" timestamp NOT NULL,
	"is_blocked" boolean DEFAULT false,
	"blocked_reason" varchar(255),
	"blocked_until" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "one_time_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"token_id" varchar NOT NULL,
	"token_type" varchar NOT NULL,
	"expires_at" timestamp NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"slug" varchar(160) NOT NULL,
	"title" varchar(255) NOT NULL,
	"subtitle" varchar(500) DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"thumbnail_url" varchar(500) DEFAULT '' NOT NULL,
	"banner_url" varchar(500) DEFAULT '' NOT NULL,
	"category" varchar(100) NOT NULL,
	"class_level" varchar(80) NOT NULL,
	"board" varchar(100) DEFAULT 'All Boards' NOT NULL,
	"language" varchar(80) DEFAULT 'Hinglish' NOT NULL,
	"mediums" jsonb DEFAULT '["Hinglish"]' NOT NULL,
	"inclusions" jsonb DEFAULT '[]' NOT NULL,
	"syllabus" jsonb DEFAULT '[]' NOT NULL,
	"original_price_paise" integer NOT NULL,
	"price_paise" integer NOT NULL,
	"currency" varchar(10) DEFAULT 'INR' NOT NULL,
	"is_free" boolean DEFAULT false NOT NULL,
	"validity_days" integer DEFAULT 365 NOT NULL,
	"valid_until" timestamp,
	"start_date" timestamp,
	"end_date" timestamp,
	"is_popular" boolean DEFAULT false NOT NULL,
	"status" "course_status" DEFAULT 'PUBLISHED'::"course_status" NOT NULL,
	"total_lectures_count" integer DEFAULT 0 NOT NULL,
	"total_duration_sec" integer DEFAULT 0 NOT NULL,
	"rating" double precision DEFAULT 0 NOT NULL,
	"enrolled_count" integer DEFAULT 0 NOT NULL,
	"metadata" jsonb,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_faculties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"faculty_id" uuid NOT NULL,
	"role" varchar(100) DEFAULT 'Faculty' NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "faculties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(150) NOT NULL,
	"title" varchar(150) DEFAULT '' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"avatar_url" varchar(500) DEFAULT '' NOT NULL,
	"qualification" varchar(255) DEFAULT '' NOT NULL,
	"experience_years" integer DEFAULT 0 NOT NULL,
	"subjects" jsonb DEFAULT '[]' NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"faculty_id" uuid,
	"lecture_number" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"lesson_type" "lesson_type" DEFAULT 'VIDEO'::"lesson_type" NOT NULL,
	"video_url" varchar(1000) NOT NULL,
	"thumbnail_url" varchar(500) DEFAULT '' NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"slide_pdf_url" varchar(1000),
	"slide_pdf_title" varchar(255),
	"slide_pdf_pages" integer,
	"slide_pdf_size_bytes" integer,
	"is_free_preview" boolean DEFAULT false NOT NULL,
	"published_at" timestamp DEFAULT now() NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"chapter_number" integer NOT NULL,
	"title" varchar(255) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"category" varchar(100) DEFAULT 'Core' NOT NULL,
	"is_locked" boolean DEFAULT false NOT NULL,
	"is_free_preview" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"faculty_id" uuid,
	"title" varchar(180) NOT NULL,
	"slug" varchar(180) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"icon_url" varchar(500) DEFAULT '' NOT NULL,
	"color_hex" varchar(20) DEFAULT '#2563EB' NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_materials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"subject_id" uuid,
	"section_id" uuid,
	"lesson_id" uuid,
	"title" varchar(255) NOT NULL,
	"category" varchar(100) NOT NULL,
	"scope" "material_scope" DEFAULT 'CHAPTER'::"material_scope" NOT NULL,
	"file_url" varchar(1000) NOT NULL,
	"page_count" integer DEFAULT 0 NOT NULL,
	"file_size_bytes" integer DEFAULT 0 NOT NULL,
	"is_free_preview" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_timetables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"course_id" uuid NOT NULL,
	"subject_id" uuid,
	"faculty_id" uuid,
	"title" varchar(255) NOT NULL,
	"day_of_week" varchar(20),
	"session_date" timestamp,
	"start_time" varchar(20) NOT NULL,
	"end_time" varchar(20) NOT NULL,
	"session_type" varchar(50) DEFAULT 'LIVE' NOT NULL,
	"meeting_url" varchar(1000),
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "batch_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"batch_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"name" varchar(180) NOT NULL,
	"code" varchar(50) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"start_date" timestamp,
	"end_date" timestamp,
	"status" "batch_status" DEFAULT 'DRAFT'::"batch_status" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "coupons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"code" varchar(50) NOT NULL,
	"course_id" uuid,
	"description" varchar(255) DEFAULT '' NOT NULL,
	"discount_type" "discount_type" NOT NULL,
	"discount_value" integer NOT NULL,
	"max_discount_paise" integer,
	"min_order_amount_paise" integer DEFAULT 0 NOT NULL,
	"max_uses" integer,
	"used_count" integer DEFAULT 0 NOT NULL,
	"is_public" boolean DEFAULT true NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"starts_at" timestamp,
	"expires_at" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "course_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"payment_order_id" uuid,
	"batch_id" uuid,
	"medium" varchar(50) DEFAULT 'Hinglish' NOT NULL,
	"status" "enrollment_status" DEFAULT 'ACTIVE'::"enrollment_status" NOT NULL,
	"enrolled_at" timestamp DEFAULT now() NOT NULL,
	"valid_from" timestamp DEFAULT now() NOT NULL,
	"valid_until" timestamp NOT NULL,
	"completed_lectures_count" integer DEFAULT 0 NOT NULL,
	"total_lectures_count" integer DEFAULT 0 NOT NULL,
	"progress_percent" integer DEFAULT 0 NOT NULL,
	"last_watched_lesson_id" uuid,
	"last_watched_at" timestamp,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "lesson_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"current_time_sec" integer DEFAULT 0 NOT NULL,
	"duration_sec" integer DEFAULT 0 NOT NULL,
	"watched_percent" integer DEFAULT 0 NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp,
	"last_watched_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "material_completions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"material_id" uuid NOT NULL,
	"is_completed" boolean DEFAULT true NOT NULL,
	"completed_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "payment_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"order_number" varchar(64) NOT NULL,
	"user_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"coupon_id" uuid,
	"coupon_code" varchar(50),
	"medium" varchar(50) NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"provider" varchar(50) NOT NULL,
	"provider_order_id" varchar(128),
	"provider_payment_id" varchar(128),
	"provider_signature" varchar(255),
	"currency" varchar(10) DEFAULT 'INR' NOT NULL,
	"base_amount_paise" integer NOT NULL,
	"course_discount_paise" integer DEFAULT 0 NOT NULL,
	"coupon_discount_paise" integer DEFAULT 0 NOT NULL,
	"final_amount_paise" integer NOT NULL,
	"expected_total_amount_paise" integer,
	"status" "payment_status" DEFAULT 'PENDING'::"payment_status" NOT NULL,
	"receipt_number" varchar(64),
	"failure_reason" varchar(500),
	"paid_at" timestamp,
	"gateway_response" jsonb,
	"metadata" jsonb,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "users_auth_id_idx" ON "users" ("auth_id");--> statement-breakpoint
CREATE INDEX "users_status_idx" ON "users" ("status");--> statement-breakpoint
CREATE INDEX "users_admin_role_idx" ON "users" ("admin_role");--> statement-breakpoint
CREATE UNIQUE INDEX "users_auth_id_unique" ON "users" ("auth_id");--> statement-breakpoint
CREATE INDEX "auths_email_idx" ON "auths" ("email");--> statement-breakpoint
CREATE INDEX "auths_phone_idx" ON "auths" ("phone");--> statement-breakpoint
CREATE INDEX "auth_idx" ON "auths" ("id");--> statement-breakpoint
CREATE INDEX "auth_rate_ip_type_idx" ON "auth_rate_limits" ("ip_address","limit_type");--> statement-breakpoint
CREATE INDEX "auth_rate_email_type_idx" ON "auth_rate_limits" ("email","limit_type");--> statement-breakpoint
CREATE INDEX "auth_rate_window_end_idx" ON "auth_rate_limits" ("window_end");--> statement-breakpoint
CREATE INDEX "auth_rate_blocked_until_idx" ON "auth_rate_limits" ("blocked_until");--> statement-breakpoint
CREATE UNIQUE INDEX "courses_slug_unique" ON "courses" ("slug");--> statement-breakpoint
CREATE INDEX "courses_status_idx" ON "courses" ("status");--> statement-breakpoint
CREATE INDEX "courses_category_idx" ON "courses" ("category");--> statement-breakpoint
CREATE INDEX "courses_class_level_idx" ON "courses" ("class_level");--> statement-breakpoint
CREATE INDEX "courses_board_idx" ON "courses" ("board");--> statement-breakpoint
CREATE INDEX "courses_language_idx" ON "courses" ("language");--> statement-breakpoint
CREATE INDEX "courses_is_popular_idx" ON "courses" ("is_popular");--> statement-breakpoint
CREATE UNIQUE INDEX "course_faculties_unique" ON "course_faculties" ("course_id","faculty_id");--> statement-breakpoint
CREATE INDEX "course_faculties_course_idx" ON "course_faculties" ("course_id");--> statement-breakpoint
CREATE INDEX "faculties_name_idx" ON "faculties" ("name");--> statement-breakpoint
CREATE INDEX "course_lessons_section_order_idx" ON "course_lessons" ("section_id","display_order");--> statement-breakpoint
CREATE INDEX "course_lessons_course_idx" ON "course_lessons" ("course_id");--> statement-breakpoint
CREATE INDEX "course_lessons_subject_idx" ON "course_lessons" ("subject_id");--> statement-breakpoint
CREATE INDEX "course_sections_course_subject_idx" ON "course_sections" ("course_id","subject_id");--> statement-breakpoint
CREATE INDEX "course_sections_category_idx" ON "course_sections" ("category");--> statement-breakpoint
CREATE UNIQUE INDEX "course_sections_subject_chapter_unique" ON "course_sections" ("subject_id","chapter_number");--> statement-breakpoint
CREATE UNIQUE INDEX "course_subjects_course_slug_unique" ON "course_subjects" ("course_id","slug");--> statement-breakpoint
CREATE INDEX "course_subjects_course_idx" ON "course_subjects" ("course_id");--> statement-breakpoint
CREATE INDEX "course_materials_course_idx" ON "course_materials" ("course_id");--> statement-breakpoint
CREATE INDEX "course_materials_subject_idx" ON "course_materials" ("subject_id");--> statement-breakpoint
CREATE INDEX "course_materials_section_idx" ON "course_materials" ("section_id");--> statement-breakpoint
CREATE INDEX "course_materials_lesson_idx" ON "course_materials" ("lesson_id");--> statement-breakpoint
CREATE INDEX "course_materials_category_idx" ON "course_materials" ("category");--> statement-breakpoint
CREATE INDEX "course_timetables_course_idx" ON "course_timetables" ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "batch_courses_batch_course_unique" ON "batch_courses" ("batch_id","course_id");--> statement-breakpoint
CREATE INDEX "batch_courses_batch_idx" ON "batch_courses" ("batch_id");--> statement-breakpoint
CREATE INDEX "batch_courses_course_idx" ON "batch_courses" ("course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "batches_code_unique" ON "batches" ("code");--> statement-breakpoint
CREATE INDEX "batches_status_idx" ON "batches" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "coupons_code_unique" ON "coupons" ("code");--> statement-breakpoint
CREATE INDEX "coupons_course_idx" ON "coupons" ("course_id");--> statement-breakpoint
CREATE INDEX "coupons_active_idx" ON "coupons" ("is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "course_enrollments_user_course_unique" ON "course_enrollments" ("user_id","course_id");--> statement-breakpoint
CREATE INDEX "course_enrollments_user_idx" ON "course_enrollments" ("user_id");--> statement-breakpoint
CREATE INDEX "course_enrollments_course_idx" ON "course_enrollments" ("course_id");--> statement-breakpoint
CREATE INDEX "course_enrollments_batch_idx" ON "course_enrollments" ("batch_id");--> statement-breakpoint
CREATE INDEX "course_enrollments_status_idx" ON "course_enrollments" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_progress_user_lesson_unique" ON "lesson_progress" ("user_id","lesson_id");--> statement-breakpoint
CREATE INDEX "lesson_progress_user_last_watched_idx" ON "lesson_progress" ("user_id","last_watched_at");--> statement-breakpoint
CREATE INDEX "lesson_progress_enrollment_section_idx" ON "lesson_progress" ("enrollment_id","section_id");--> statement-breakpoint
CREATE INDEX "lesson_progress_enrollment_subject_idx" ON "lesson_progress" ("enrollment_id","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "material_completions_user_enrollment_material_unique" ON "material_completions" ("user_id","enrollment_id","material_id");--> statement-breakpoint
CREATE INDEX "material_completions_enrollment_idx" ON "material_completions" ("enrollment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_order_number_unique" ON "payment_orders" ("order_number");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_orders_receipt_number_unique" ON "payment_orders" ("receipt_number");--> statement-breakpoint
CREATE INDEX "payment_orders_user_idx" ON "payment_orders" ("user_id");--> statement-breakpoint
CREATE INDEX "payment_orders_course_idx" ON "payment_orders" ("course_id");--> statement-breakpoint
CREATE INDEX "payment_orders_status_idx" ON "payment_orders" ("status");--> statement-breakpoint
CREATE INDEX "payment_orders_provider_order_idx" ON "payment_orders" ("provider_order_id");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_auth_id_auths_id_fkey" FOREIGN KEY ("auth_id") REFERENCES "auths"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "auth_rate_limits" ADD CONSTRAINT "auth_rate_limits_auth_id_auths_id_fkey" FOREIGN KEY ("auth_id") REFERENCES "auths"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_faculties" ADD CONSTRAINT "course_faculties_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_faculties" ADD CONSTRAINT "course_faculties_faculty_id_faculties_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_lessons" ADD CONSTRAINT "course_lessons_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_lessons" ADD CONSTRAINT "course_lessons_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_lessons" ADD CONSTRAINT "course_lessons_section_id_course_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_lessons" ADD CONSTRAINT "course_lessons_faculty_id_faculties_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_sections" ADD CONSTRAINT "course_sections_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_sections" ADD CONSTRAINT "course_sections_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_subjects" ADD CONSTRAINT "course_subjects_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_subjects" ADD CONSTRAINT "course_subjects_faculty_id_faculties_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_section_id_course_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_lesson_id_course_lessons_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "course_lessons"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_timetables" ADD CONSTRAINT "course_timetables_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_timetables" ADD CONSTRAINT "course_timetables_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_timetables" ADD CONSTRAINT "course_timetables_faculty_id_faculties_id_fkey" FOREIGN KEY ("faculty_id") REFERENCES "faculties"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "batch_courses" ADD CONSTRAINT "batch_courses_batch_id_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "batch_courses" ADD CONSTRAINT "batch_courses_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_payment_order_id_payment_orders_id_fkey" FOREIGN KEY ("payment_order_id") REFERENCES "payment_orders"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_batch_id_batches_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "course_enrollments" ADD CONSTRAINT "course_enrollments_OPU1zqTcCxzC_fkey" FOREIGN KEY ("last_watched_lesson_id") REFERENCES "course_lessons"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_subject_id_course_subjects_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "course_subjects"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_section_id_course_sections_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lesson_id_course_lessons_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "course_lessons"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "material_completions" ADD CONSTRAINT "material_completions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "material_completions" ADD CONSTRAINT "material_completions_enrollment_id_course_enrollments_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "course_enrollments"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "material_completions" ADD CONSTRAINT "material_completions_material_id_course_materials_id_fkey" FOREIGN KEY ("material_id") REFERENCES "course_materials"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_course_id_courses_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_coupon_id_coupons_id_fkey" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE SET NULL;