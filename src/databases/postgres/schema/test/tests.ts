import {
  boolean,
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
import { sql } from "drizzle-orm";
import timestamps from "../common";
import { testStatusEnum, testTypeEnum } from "./enum";

export const practiceTests = pgTable(
  "practice_tests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 180 }).notNull(),
    type: testTypeEnum("type").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    subject: varchar("subject", { length: 100 }).notNull(),
    description: text("description").default("").notNull(),

    durationMinutes: integer("duration_minutes").notNull(),
    positiveMarks: integer("positive_marks").default(4).notNull(),
    negativeMarks: integer("negative_marks").default(1).notNull(),

    year: varchar("year", { length: 10 }),
    chapter: varchar("chapter", { length: 180 }),
    xpReward: integer("xp_reward"),

    badgeLabel: varchar("badge_label", { length: 80 }).default("").notNull(),
    isHighlighted: boolean("is_highlighted").default(false).notNull(),
    instructions: jsonb("instructions").$type<string[]>().default([]).notNull(),

    status: testStatusEnum("status").default("PUBLISHED").notNull(),
    publishedAt: timestamp("published_at").defaultNow().notNull(),
    displayOrder: integer("display_order").default(0).notNull(),

    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("practice_tests_slug_unique").on(t.slug),
    index("practice_tests_type_status_idx").on(t.type, t.status),
    index("practice_tests_subject_idx").on(t.subject),
    index("practice_tests_year_idx").on(t.year),
  ]
);

export const practiceTestSections = pgTable(
  "practice_test_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testId: uuid("test_id")
      .references(() => practiceTests.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 180 }).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("practice_test_sections_test_name_unique")
      .on(t.testId, t.name)
      .where(sql`${t.deletedAt} is null`),
    index("practice_test_sections_test_order_idx").on(
      t.testId,
      t.displayOrder
    ),
  ]
);

export const practiceTestQuestions = pgTable(
  "practice_test_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testId: uuid("test_id")
      .references(() => practiceTests.id, { onDelete: "cascade" })
      .notNull(),
    sectionId: uuid("section_id")
      .references(() => practiceTestSections.id, { onDelete: "cascade" })
      .notNull(),

    question: text("question").notNull(),
    options: jsonb("options").$type<string[]>().notNull(),
    correctIndex: integer("correct_index").notNull(),
    explanation: text("explanation").default("").notNull(),
    topperTimeSec: integer("topper_time_sec").default(0).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("practice_test_questions_test_idx").on(t.testId),
    index("practice_test_questions_section_idx").on(t.sectionId),
    index("practice_test_questions_test_order_idx").on(
      t.testId,
      t.displayOrder
    ),
  ]
);

export const practiceTestSolvedQuestions = pgTable(
  "practice_test_solved_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    testId: uuid("test_id")
      .references(() => practiceTests.id, { onDelete: "cascade" })
      .notNull(),
    section: varchar("section", { length: 180 }).notNull(),
    marks: integer("marks").default(1).notNull(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    steps: jsonb("steps").$type<string[]>().default([]).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("practice_test_solved_questions_test_idx").on(
      t.testId,
      t.displayOrder
    ),
  ]
);
