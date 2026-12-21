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
import { batchStatusEnum } from "./enum";

export const batches = pgTable(
  "batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 180 }).notNull(),
    code: varchar("code", { length: 50 }).notNull(),
    description: text("description").default("").notNull(),
    startDate: timestamp("start_date"),
    endDate: timestamp("end_date"),
    status: batchStatusEnum("status").default("DRAFT").notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("batches_code_unique").on(t.code),
    index("batches_status_idx").on(t.status),
  ]
);

export const batchCourses = pgTable(
  "batch_courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .references(() => batches.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("batch_courses_batch_course_unique").on(t.batchId, t.courseId),
    index("batch_courses_batch_idx").on(t.batchId),
    index("batch_courses_course_idx").on(t.courseId),
  ]
);
