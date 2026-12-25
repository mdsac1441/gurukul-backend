import {
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "../user/user";
import { testTypeEnum } from "./enum";
import { practiceTestQuestions, practiceTests } from "./tests";

export interface TestSubjectBreakdown {
  subject: string;
  correct: number;
  total: number;
  accuracy: number;
}

export const practiceTestAttempts = pgTable(
  "practice_test_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    testId: uuid("test_id")
      .references(() => practiceTests.id, { onDelete: "cascade" })
      .notNull(),

    /// Snapshot fields keep attempt history readable if the test is renamed.
    testTitle: varchar("test_title", { length: 255 }).notNull(),
    testType: testTypeEnum("test_type").notNull(),

    score: integer("score").default(0).notNull(),
    totalMarks: integer("total_marks").default(0).notNull(),
    correctCount: integer("correct_count").default(0).notNull(),
    wrongCount: integer("wrong_count").default(0).notNull(),
    skippedCount: integer("skipped_count").default(0).notNull(),
    accuracyPercent: integer("accuracy_percent").default(0).notNull(),
    timeTakenSec: integer("time_taken_sec").default(0).notNull(),

    submittedAt: timestamp("submitted_at").defaultNow().notNull(),
    answers: jsonb("answers").$type<Record<string, number>>().default({}).notNull(),
    reviewIds: jsonb("review_ids").$type<string[]>().default([]).notNull(),
    subjectBreakdown: jsonb("subject_breakdown")
      .$type<TestSubjectBreakdown[]>()
      .default([])
      .notNull(),
    ...timestamps,
  },
  (t) => [
    index("practice_test_attempts_user_submitted_idx").on(
      t.userId,
      t.submittedAt
    ),
    index("practice_test_attempts_test_idx").on(t.testId),
    index("practice_test_attempts_user_test_idx").on(t.userId, t.testId),
  ]
);

export const practiceTestBookmarks = pgTable(
  "practice_test_bookmarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    questionId: uuid("question_id")
      .references(() => practiceTestQuestions.id, { onDelete: "cascade" })
      .notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("practice_test_bookmarks_user_question_unique").on(
      t.userId,
      t.questionId
    ),
    index("practice_test_bookmarks_user_idx").on(t.userId),
  ]
);
