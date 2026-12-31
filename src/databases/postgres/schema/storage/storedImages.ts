import {
  bytea,
  integer,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const storedImages = pgTable("stored_images", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: varchar("key", { length: 500 }).notNull().unique(),
  contentType: varchar("content_type", { length: 100 }).notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
