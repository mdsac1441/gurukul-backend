import {
  boolean,
  index,
  integer,
  pgTable,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courses } from "./courses";
import {
  courseLessons,
  courseSections,
  courseSubjects,
} from "./courseStructure";
import { materialScopeEnum } from "./enum";

export const courseMaterials = pgTable(
  "course_materials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id").references(() => courseSubjects.id, {
      onDelete: "set null",
    }),
    sectionId: uuid("section_id").references(() => courseSections.id, {
      onDelete: "set null",
    }),
    lessonId: uuid("lesson_id").references(() => courseLessons.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 255 }).notNull(),
    category: varchar("category", { length: 100 }).notNull(),
    scope: materialScopeEnum("scope").default("CHAPTER").notNull(),
    fileUrl: varchar("file_url", { length: 1000 }).notNull(),
    pageCount: integer("page_count").default(0).notNull(),
    fileSizeBytes: integer("file_size_bytes").default(0).notNull(),
    isFreePreview: boolean("is_free_preview").default(false).notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    index("course_materials_course_idx").on(t.courseId),
    index("course_materials_subject_idx").on(t.subjectId),
    index("course_materials_section_idx").on(t.sectionId),
    index("course_materials_lesson_idx").on(t.lessonId),
    index("course_materials_category_idx").on(t.category),
  ]
);
