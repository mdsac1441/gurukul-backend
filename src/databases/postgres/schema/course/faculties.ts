import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courses } from "./courses";

export const faculties = pgTable(
  "faculties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 150 }).notNull(),
    title: varchar("title", { length: 150 }).default("").notNull(),
    bio: text("bio").default("").notNull(),
    avatarUrl: varchar("avatar_url", { length: 500 }).default("").notNull(),
    qualification: varchar("qualification", { length: 255 }).default("").notNull(),
    experienceYears: integer("experience_years").default(0).notNull(),
    subjects: jsonb("subjects").$type<string[]>().default([]).notNull(),
    ...timestamps,
  },
  (t) => [index("faculties_name_idx").on(t.name)]
);

export const courseFaculties = pgTable(
  "course_faculties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    facultyId: uuid("faculty_id")
      .references(() => faculties.id, { onDelete: "cascade" })
      .notNull(),
    role: varchar("role", { length: 100 }).default("Faculty").notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("course_faculties_unique").on(t.courseId, t.facultyId),
    index("course_faculties_course_idx").on(t.courseId),
  ]
);
