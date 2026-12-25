import {
  boolean,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { courses } from "./courses";
import { discountTypeEnum } from "./enum";

export const coupons = pgTable(
  "coupons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 50 }).notNull(),
    courseId: uuid("course_id").references(() => courses.id, {
      onDelete: "cascade",
    }),
    description: varchar("description", { length: 255 }).default("").notNull(),
    discountType: discountTypeEnum("discount_type").notNull(),
    /// Percentage (1-100) for PERCENTAGE, or integer paise for FIXED
    discountValue: integer("discount_value").notNull(),
    maxDiscountPaise: integer("max_discount_paise"),
    minOrderAmountPaise: integer("min_order_amount_paise").default(0).notNull(),
    maxUses: integer("max_uses"),
    usedCount: integer("used_count").default(0).notNull(),
    isPublic: boolean("is_public").default(true).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    startsAt: timestamp("starts_at"),
    expiresAt: timestamp("expires_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("coupons_code_unique").on(t.code),
    index("coupons_course_idx").on(t.courseId),
    index("coupons_active_idx").on(t.isActive),
  ]
);
