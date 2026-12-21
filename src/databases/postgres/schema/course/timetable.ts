import {
  index,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courses } from "./courses";
import { courseSubjects } from "./courseStructure";
import { faculties } from "./faculties";

export const courseTimetables = pgTable(
  "course_timetables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    subjectId: uuid("subject_id").references(() => courseSubjects.id, {
      onDelete: "set null",
    }),
    facultyId: uuid("faculty_id").references(() => faculties.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 255 }).notNull(),
    dayOfWeek: varchar("day_of_week", { length: 20 }),
    sessionDate: timestamp("session_date"),
    startTime: varchar("start_time", { length: 20 }).notNull(),
    endTime: varchar("end_time", { length: 20 }).notNull(),
    sessionType: varchar("session_type", { length: 50 }).default("LIVE").notNull(),
    meetingUrl: varchar("meeting_url", { length: 1000 }),
    displayOrder: integer("display_order").default(0).notNull(),
    ...timestamps,
  },
  (t) => [index("course_timetables_course_idx").on(t.courseId)]
);
