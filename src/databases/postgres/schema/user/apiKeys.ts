import { boolean, index, inet, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from ".";
import { apiKeyStatusEnum } from ".";
import { eq, sql } from "drizzle-orm";

/// Define permissions type 
export const ApiKeyPermissions = {
    read: boolean("read").default(true),
    trade: jsonb("trade").$type<{
        swap: boolean;
        spot?: boolean;
        margin?: boolean;
        futures?: boolean;
        options?: {
            binary?: boolean;
            european?: boolean;
        };
        orderTypes: {
            market: boolean;
            limit?: boolean;
            stop?: boolean;
        };
        actions: {
            createOrder: boolean;
            cancelOrder?: boolean;
        };
    }>(),
    wallet: jsonb("wallet").$type<{
        deposit: boolean;
        withdraw: boolean;
        transfer?: boolean; /// internal transfers
    }>(),
    /// Add other modules as needed here
}


export const userApiKeys = pgTable("user_api_keys", {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("auth_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    apiKey: varchar("api_key").unique().notNull(),
    apiSecret: varchar("api_secret").notNull(),
    salt: varchar("salt").notNull(),
    status: apiKeyStatusEnum().default("ACTIVE"),

    /// Usage restrictions
    allowedIps: text("allowed_ips").$type<string[]>(),
    allowedOrigins: text("allowed_origins").$type<string[]>(),

    permission: jsonb("permissions").$type<typeof ApiKeyPermissions>()
        .notNull()
        .default(
            sql`'{
            "read": true,
            "trade": {
            "swap": false,
            "orderTypes": {"market": false},
            "actions": {"createOrder": false}
            },
            "wallet": {
            "deposit": false,
            "withdraw": false
            }
          }'::jsonb`
    ),
    isRevoked: boolean("is_revoked").default(false),
    lastUsedIp: inet("last_used_ip"),

    revokedAt: timestamp("revoked_at"),
    expiresAt: timestamp("expires_at"),
    lastUsedAt: timestamp("last_used_at"),
    ...timestamps
}, (t) => [
    uniqueIndex("api_key_idx").on(t.apiKey),
    index("api_key_composite_idx").on(
        t.userId,
        t.status
    ).where(sql`status= 'ACTIVE'`)
])



/// Additional security tracking
export const apiKeyUsageLogs = pgTable("api_key_usage_logs", {
    id: uuid("id").primaryKey().defaultRandom(),
    apiKeyId: uuid("api_key_id").references(() => userApiKeys.id).notNull(),

    /// Request details
    endpoint: varchar("endpoint").notNull(),
    method: varchar("method", { length: 10 }).notNull(),
    statusCode: integer("status_code").notNull(),

    /// Context
    ipAddress: inet("ip_address").notNull(),
    userAgent: varchar("user_agent", { length: 512 }),
    location: varchar("location", { length: 100 }),
    deviceFingerprint: varchar("device_fingerprint", { length: 64 }),

    /// GeoIP details
    countryCode: varchar("country_code", { length: 3 }), /// ISO 3166-1 alpha-3
    isProxy: boolean("is_proxy"),
    isVpn: boolean("is_vpn"),

    /// Timing
    durationMs: integer("duration_ms"),

    metadata: jsonb("metadata").$type<Record<string, any>>().default({}),

    ...timestamps
}, (t) => [
    index("api_key_usage_idx").on(t.apiKeyId),
])