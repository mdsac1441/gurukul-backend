import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "../user/user";

export const userGoogleAccounts = pgTable(
  "user_google_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    googleSub: varchar("google_sub", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    name: varchar("name", { length: 255 }).default("").notNull(),
    pictureUrl: varchar("picture_url", { length: 1000 }).default("").notNull(),

    /// OAuth tokens are stored AES-256-GCM encrypted and are never returned
    /// to clients.
    scopes: jsonb("scopes").$type<string[]>().default([]).notNull(),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    tokenExpiresAt: timestamp("token_expires_at"),

    youtubeChannelId: varchar("youtube_channel_id", { length: 100 })
      .default("")
      .notNull(),
    youtubeChannelTitle: varchar("youtube_channel_title", { length: 500 })
      .default("")
      .notNull(),

    revokedAt: timestamp("revoked_at"),
    lastSyncedAt: timestamp("last_synced_at"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("user_google_accounts_user_unique").on(t.userId),
    uniqueIndex("user_google_accounts_google_sub_unique").on(t.googleSub),
    index("user_google_accounts_email_idx").on(t.email),
  ]
);
