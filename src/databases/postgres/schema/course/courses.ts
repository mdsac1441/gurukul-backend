import {
  boolean,
  doublePrecision,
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
import timestamps from "../common";
import { courseStatusEnum } from "./enum";

export interface CourseSyllabusUnit {
  title: string;
  description?: string;
  topics: string[];
}

export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 160 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    subtitle: varchar("subtitle", { length: 500 }).default("").notNull(),
    description: text("description").default("").notNull(),
    thumbnailUrl: varchar("thumbnail_url", { length: 500 }).default("").notNull(),
    bannerUrl: varchar("banner_url", { length: 500 }).default("").notNull(),

    category: varchar("category", { length: 100 }).notNull(),
    classLevel: varchar("class_level", { length: 80 }).notNull(),
    board: varchar("board", { length: 100 }).default("All Boards").notNull(),
    language: varchar("language", { length: 80 }).default("Hinglish").notNull(),
    mediums: jsonb("mediums").$type<string[]>().default(["Hinglish"]).notNull(),

    inclusions: jsonb("inclusions").$type<string[]>().default([]).notNull(),
    syllabus: jsonb("syllabus").$type<CourseSyllabusUnit[]>().default([]).notNull(),

    /// Pricing stored in integer paise to eliminate floating-point rounding bugs
    originalPricePaise: integer("original_price_paise").notNull(),
    pricePaise: integer("price_paise").notNull(),
    currency: varchar("currency", { length: 10 }).default("INR").notNull(),
    isFree: boolean("is_free").default(false).notNull(),

    validityDays: integer("validity_days").default(365).notNull(),
    validUntil: timestamp("valid_until"),
    startDate: timestamp("start_date"),
    endDate: timestamp("end_date"),

    isPopular: boolean("is_popular").default(false).notNull(),
    status: courseStatusEnum("status").default("PUBLISHED").notNull(),

    totalLecturesCount: integer("total_lectures_count").default(0).notNull(),
    totalDurationSec: integer("total_duration_sec").default(0).notNull(),
    rating: doublePrecision("rating").default(0).notNull(),
    enrolledCount: integer("enrolled_count").default(0).notNull(),

    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("courses_slug_unique").on(t.slug),
    index("courses_status_idx").on(t.status),
    index("courses_category_idx").on(t.category),
    index("courses_class_level_idx").on(t.classLevel),
    index("courses_board_idx").on(t.board),
    index("courses_language_idx").on(t.language),
    index("courses_is_popular_idx").on(t.isPopular),
  ]
);
