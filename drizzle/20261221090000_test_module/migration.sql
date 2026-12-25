CREATE TYPE "test_type" AS ENUM('tests', 'quiz', 'pyq');--> statement-breakpoint
CREATE TYPE "test_status" AS ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED');--> statement-breakpoint
CREATE TABLE "practice_tests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"slug" varchar(180) NOT NULL,
	"type" "test_type" NOT NULL,
	"title" varchar(255) NOT NULL,
	"subject" varchar(100) NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"duration_minutes" integer NOT NULL,
	"positive_marks" integer DEFAULT 4 NOT NULL,
	"negative_marks" integer DEFAULT 1 NOT NULL,
	"year" varchar(10),
	"chapter" varchar(180),
	"xp_reward" integer,
	"badge_label" varchar(80) DEFAULT '' NOT NULL,
	"is_highlighted" boolean DEFAULT false NOT NULL,
	"instructions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "test_status" DEFAULT 'PUBLISHED'::"test_status" NOT NULL,
	"published_at" timestamp DEFAULT now() NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"metadata" jsonb,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "practice_test_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"test_id" uuid NOT NULL,
	"name" varchar(180) NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "practice_test_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"test_id" uuid NOT NULL,
	"section_id" uuid NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"correct_index" integer NOT NULL,
	"explanation" text DEFAULT '' NOT NULL,
	"topper_time_sec" integer DEFAULT 0 NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "practice_test_solved_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"test_id" uuid NOT NULL,
	"section" varchar(180) NOT NULL,
	"marks" integer DEFAULT 1 NOT NULL,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "practice_test_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"test_id" uuid NOT NULL,
	"test_title" varchar(255) NOT NULL,
	"test_type" "test_type" NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"total_marks" integer DEFAULT 0 NOT NULL,
	"correct_count" integer DEFAULT 0 NOT NULL,
	"wrong_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"accuracy_percent" integer DEFAULT 0 NOT NULL,
	"time_taken_sec" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp DEFAULT now() NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"review_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subject_breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "practice_test_bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"updated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "practice_test_sections" ADD CONSTRAINT "practice_test_sections_test_id_practice_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."practice_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_questions" ADD CONSTRAINT "practice_test_questions_test_id_practice_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."practice_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_questions" ADD CONSTRAINT "practice_test_questions_section_id_practice_test_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."practice_test_sections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_solved_questions" ADD CONSTRAINT "practice_test_solved_questions_test_id_practice_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."practice_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_attempts" ADD CONSTRAINT "practice_test_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_attempts" ADD CONSTRAINT "practice_test_attempts_test_id_practice_tests_id_fk" FOREIGN KEY ("test_id") REFERENCES "public"."practice_tests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_bookmarks" ADD CONSTRAINT "practice_test_bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_test_bookmarks" ADD CONSTRAINT "practice_test_bookmarks_question_id_practice_test_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."practice_test_questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "practice_tests_slug_unique" ON "practice_tests" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "practice_tests_type_status_idx" ON "practice_tests" USING btree ("type","status");--> statement-breakpoint
CREATE INDEX "practice_tests_subject_idx" ON "practice_tests" USING btree ("subject");--> statement-breakpoint
CREATE INDEX "practice_tests_year_idx" ON "practice_tests" USING btree ("year");--> statement-breakpoint
CREATE UNIQUE INDEX "practice_test_sections_test_name_unique" ON "practice_test_sections" USING btree ("test_id","name") WHERE "practice_test_sections"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "practice_test_sections_test_order_idx" ON "practice_test_sections" USING btree ("test_id","display_order");--> statement-breakpoint
CREATE INDEX "practice_test_questions_test_idx" ON "practice_test_questions" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "practice_test_questions_section_idx" ON "practice_test_questions" USING btree ("section_id");--> statement-breakpoint
CREATE INDEX "practice_test_questions_test_order_idx" ON "practice_test_questions" USING btree ("test_id","display_order");--> statement-breakpoint
CREATE INDEX "practice_test_solved_questions_test_idx" ON "practice_test_solved_questions" USING btree ("test_id","display_order");--> statement-breakpoint
CREATE INDEX "practice_test_attempts_user_submitted_idx" ON "practice_test_attempts" USING btree ("user_id","submitted_at");--> statement-breakpoint
CREATE INDEX "practice_test_attempts_test_idx" ON "practice_test_attempts" USING btree ("test_id");--> statement-breakpoint
CREATE INDEX "practice_test_attempts_user_test_idx" ON "practice_test_attempts" USING btree ("user_id","test_id");--> statement-breakpoint
CREATE UNIQUE INDEX "practice_test_bookmarks_user_question_unique" ON "practice_test_bookmarks" USING btree ("user_id","question_id");--> statement-breakpoint
CREATE INDEX "practice_test_bookmarks_user_idx" ON "practice_test_bookmarks" USING btree ("user_id");
