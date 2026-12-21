import {
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "../user/user";
import { courses } from "./courses";
import { courseLessons } from "./courseStructure";
import { paymentOrders } from "../payment/paymentOrders";
import { batches } from "./batches";
import { enrollmentStatusEnum } from "./enum";

export const courseEnrollments = pgTable(
  "course_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    paymentOrderId: uuid("payment_order_id").references(() => paymentOrders.id, {
      onDelete: "set null",
    }),
    batchId: uuid("batch_id").references(() => batches.id, {
      onDelete: "set null",
    }),
    medium: varchar("medium", { length: 50 }).default("Hinglish").notNull(),
    status: enrollmentStatusEnum("status").default("ACTIVE").notNull(),

    enrolledAt: timestamp("enrolled_at").defaultNow().notNull(),
    validFrom: timestamp("valid_from").defaultNow().notNull(),
    validUntil: timestamp("valid_until").notNull(),

    completedLecturesCount: integer("completed_lectures_count")
      .default(0)
      .notNull(),
    totalLecturesCount: integer("total_lectures_count").default(0).notNull(),
    progressPercent: integer("progress_percent").default(0).notNull(),

    lastWatchedLessonId: uuid("last_watched_lesson_id").references(
      () => courseLessons.id,
      { onDelete: "set null" }
    ),
    lastWatchedAt: timestamp("last_watched_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("course_enrollments_user_course_unique").on(
      t.userId,
      t.courseId
    ),
    index("course_enrollments_user_idx").on(t.userId),
    index("course_enrollments_course_idx").on(t.courseId),
    index("course_enrollments_batch_idx").on(t.batchId),
    index("course_enrollments_status_idx").on(t.status),
  ]
);
