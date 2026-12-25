import {
  boolean,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "../user/user";
import { courses } from "./courses";
import {
  courseLessons,
  courseSections,
  courseSubjects,
} from "./courseStructure";
import { courseMaterials } from "./courseMaterials";
import { courseEnrollments } from "./enrollments";

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id")
      .references(() => courseEnrollments.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id")
      .references(() => courseSubjects.id, { onDelete: "cascade" })
      .notNull(),
    sectionId: uuid("section_id")
      .references(() => courseSections.id, { onDelete: "cascade" })
      .notNull(),
    lessonId: uuid("lesson_id")
      .references(() => courseLessons.id, { onDelete: "cascade" })
      .notNull(),

    currentTimeSec: integer("current_time_sec").default(0).notNull(),
    durationSec: integer("duration_sec").default(0).notNull(),
    watchedPercent: integer("watched_percent").default(0).notNull(),
    isCompleted: boolean("is_completed").default(false).notNull(),
    completedAt: timestamp("completed_at"),
    lastWatchedAt: timestamp("last_watched_at").defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("lesson_progress_user_lesson_unique").on(t.userId, t.lessonId),
    index("lesson_progress_user_last_watched_idx").on(
      t.userId,
      t.lastWatchedAt
    ),
    index("lesson_progress_enrollment_section_idx").on(
      t.enrollmentId,
      t.sectionId
    ),
    index("lesson_progress_enrollment_subject_idx").on(
      t.enrollmentId,
      t.subjectId
    ),
  ]
);

export const materialCompletions = pgTable(
  "material_completions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    enrollmentId: uuid("enrollment_id")
      .references(() => courseEnrollments.id, { onDelete: "cascade" })
      .notNull(),
    materialId: uuid("material_id")
      .references(() => courseMaterials.id, { onDelete: "cascade" })
      .notNull(),
    isCompleted: boolean("is_completed").default(true).notNull(),
    completedAt: timestamp("completed_at").defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("material_completions_user_enrollment_material_unique").on(
      t.userId,
      t.enrollmentId,
      t.materialId
    ),
    index("material_completions_enrollment_idx").on(t.enrollmentId),
  ]
);
