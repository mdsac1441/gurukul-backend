import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "./user";

export const userReferrals = pgTable(
  "user_referrals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referrerId: uuid("referrer_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    /// Unique: a user can be referred only once
    referredUserId: uuid("referred_user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    referredAt: timestamp("referred_at").defaultNow().notNull(),
    ...timestamps,
  },
  (t) => [
    check(
      "user_referrals_no_self_referral",
      sql`${t.referrerId} <> ${t.referredUserId}`
    ),
    uniqueIndex("user_referrals_referred_user_unique").on(t.referredUserId),
    index("user_referrals_referrer_referred_at_idx").on(
      t.referrerId,
      t.referredAt
    ),
  ]
);
