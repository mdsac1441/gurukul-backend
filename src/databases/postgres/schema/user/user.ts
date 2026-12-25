import { boolean, index, integer, pgEnum, pgTable, serial, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import timestamps from "../common";
import { auths } from "../auth/auths";
import { adminRoleEnum, userStatusEnum } from ".";

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  authId: uuid("auth_id").references(() => auths.id, { onDelete: "cascade" }).notNull(),
  referralCode: varchar('referral_code', { length: 11 }).notNull().unique(),
  nickName: varchar("nick_name", { length: 12 }).unique(),
  avatar: varchar("avatar", { length: 255 }).default(""),/// Profile picture URL
  bio: varchar("bio", { length: 255 }).default(""),
  status: userStatusEnum().default('ACTIVE'),
  adminRole: adminRoleEnum("admin_role").default('USER').notNull(),

  /// Account management
  statusUpdatedAt: timestamp("status_updated_at"),
  statusUpdatedBy: uuid("status_updated_by"), /// Admin who changed status
  statusReason: varchar("status_reason", { length: 255 }), /// Reason for suspension/ban

  /// Compliance
  marketingConsent: boolean("marketing_consent").default(false),
  acceptedTermsAt: timestamp("accepted_terms_at"),
  acceptedPrivacyAt: timestamp("accepted_privacy_at"),

  ...timestamps
}, (t) => [
  /// Primary indexes
  index("users_auth_id_idx").on(t.authId),

  /// Business logic indexes
  index("users_status_idx").on(t.status),
  index("users_admin_role_idx").on(t.adminRole),

  /// Unique constraints
  uniqueIndex("users_auth_id_unique").on(t.authId),
])

