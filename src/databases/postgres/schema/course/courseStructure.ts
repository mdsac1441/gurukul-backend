import {
  boolean,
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
import { courses } from "./courses";
import { faculties } from "./faculties";
import { lessonTypeEnum } from "./enum";

export const courseSubjects = pgTable(
  "course_subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    facultyId: uuid("faculty_id").references(() => faculties.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 180 }).notNull(),
    slug: varchar("slug", { length: 180 }).notNull(),
    description: text("description").default("").notNull(),
    iconUrl: varchar("icon_url", { length: 500 }).default("").notNull(),
    colorHex: varchar("color_hex", { length: 20 }).default("#2563EB").notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("course_subjects_course_slug_unique").on(t.courseId, t.slug),
    index("course_subjects_course_idx").on(t.courseId),
  ]
);

export const courseSections = pgTable(
  "course_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id")
      .references(() => courseSubjects.id, { onDelete: "cascade" })
      .notNull(),
    chapterNumber: integer("chapter_number").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").default("").notNull(),
    category: varchar("category", { length: 100 }).default("Core").notNull(),
    isLocked: boolean("is_locked").default(false).notNull(),
    isFreePreview: boolean("is_free_preview").default(false).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("course_sections_course_subject_idx").on(t.courseId, t.subjectId),
    index("course_sections_category_idx").on(t.category),
    uniqueIndex("course_sections_subject_chapter_unique").on(
      t.subjectId,
      t.chapterNumber
    ),
  ]
);

export const courseLessons = pgTable(
  "course_lessons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id")
      .references(() => courseSubjects.id, { onDelete: "cascade" })
      .notNull(),
    sectionId: uuid("section_id")
      .references(() => courseSections.id, { onDelete: "cascade" })
      .notNull(),
    facultyId: uuid("faculty_id").references(() => faculties.id, {
      onDelete: "set null",
    }),
    lectureNumber: integer("lecture_number").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").default("").notNull(),
    lessonType: lessonTypeEnum("lesson_type").default("VIDEO").notNull(),
    videoUrl: varchar("video_url", { length: 1000 }).notNull(),
    thumbnailUrl: varchar("thumbnail_url", { length: 500 }).default("").notNull(),
    durationSec: integer("duration_sec").default(0).notNull(),
    slidePdfUrl: varchar("slide_pdf_url", { length: 1000 }),
    slidePdfTitle: varchar("slide_pdf_title", { length: 255 }),
    slidePdfPages: integer("slide_pdf_pages"),
    slidePdfSizeBytes: integer("slide_pdf_size_bytes"),
    isFreePreview: boolean("is_free_preview").default(false).notNull(),
    publishedAt: timestamp("published_at").defaultNow().notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("course_lessons_section_order_idx").on(t.sectionId, t.displayOrder),
    index("course_lessons_course_idx").on(t.courseId),
    index("course_lessons_subject_idx").on(t.subjectId),
  ]
);
