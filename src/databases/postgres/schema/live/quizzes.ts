import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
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
import { courseEnrollments } from "../course/enrollments";
import { users } from "../user/user";
import { liveQuizStatusEnum } from "./enum";
import { liveSessions } from "./sessions";

export const liveQuizzes = pgTable(
  "live_quizzes",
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
    status: liveQuizStatusEnum("status").default("DRAFT").notNull(),

    startsAt: timestamp("starts_at"),
    endsAt: timestamp("ends_at"),
    durationSeconds: integer("duration_seconds"),
    activatedAt: timestamp("activated_at"),
    endedAt: timestamp("ended_at"),

    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ...timestamps,
  },
  (t) => [
    index("live_quizzes_session_idx").on(t.sessionId),
    index("live_quizzes_course_status_idx").on(t.courseId, t.status),
    index("live_quizzes_status_window_idx").on(t.status, t.startsAt, t.endsAt),
    check(
      "live_quizzes_time_range_check",
      sql`${t.startsAt} is null or ${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`
    ),
    check(
      "live_quizzes_duration_check",
      sql`${t.durationSeconds} is null or (${t.durationSeconds} > 0 and ${t.durationSeconds} <= 86400)`
    ),
  ]
);

export const liveQuizQuestions = pgTable(
  "live_quiz_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quizId: uuid("quiz_id")
      .references(() => liveQuizzes.id, { onDelete: "cascade" })
      .notNull(),
    question: text("question").notNull(),
    options: jsonb("options").$type<string[]>().notNull(),
    correctIndex: integer("correct_index").notNull(),
    explanation: text("explanation").default("").notNull(),
    marks: integer("marks").default(1).notNull(),
    negativeMarks: integer("negative_marks").default(0).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("live_quiz_questions_quiz_order_idx").on(t.quizId, t.displayOrder),
    check(
      "live_quiz_questions_options_count_check",
      sql`jsonb_array_length(${t.options}) between 2 and 6`
    ),
    check(
      "live_quiz_questions_correct_index_check",
      sql`${t.correctIndex} >= 0 and ${t.correctIndex} < jsonb_array_length(${t.options})`
    ),
    check("live_quiz_questions_marks_check", sql`${t.marks} > 0`),
    check(
      "live_quiz_questions_negative_marks_check",
      sql`${t.negativeMarks} >= 0`
    ),
  ]
);

export const liveQuizAttempts = pgTable(
  "live_quiz_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    quizId: uuid("quiz_id")
      .references(() => liveQuizzes.id, { onDelete: "cascade" })
      .notNull(),
    questionId: uuid("question_id")
      .references(() => liveQuizQuestions.id, { onDelete: "cascade" })
      .notNull(),
    sessionId: uuid("session_id")
      .references(() => liveSessions.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id").references(() => courseEnrollments.id, {
      onDelete: "set null",
    }),

    selectedOptionIndex: integer("selected_option_index").notNull(),
    isCorrect: boolean("is_correct").notNull(),
    marksAwarded: integer("marks_awarded").default(0).notNull(),
    timeTakenSec: integer("time_taken_sec").default(0).notNull(),
    submittedAt: timestamp("submitted_at").defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [
    /// One accepted answer per question per student. The database constraint is
    /// the final guard against duplicate/race submissions.
    uniqueIndex("live_quiz_attempts_quiz_question_user_unique").on(
      t.quizId,
      t.questionId,
      t.userId
    ),
    index("live_quiz_attempts_quiz_user_idx").on(t.quizId, t.userId),
    index("live_quiz_attempts_session_idx").on(t.sessionId),
    index("live_quiz_attempts_question_idx").on(t.questionId),
    check(
      "live_quiz_attempts_selected_option_check",
      sql`${t.selectedOptionIndex} >= 0`
    ),
    check(
      "live_quiz_attempts_time_taken_check",
      sql`${t.timeTakenSec} >= 0`
    ),
  ]
);
