import { boolean, integer, pgTable, uuid, varchar, timestamp, index } from "drizzle-orm/pg-core"
import timestamps from "../common"
import { users } from "../user"

export const userExchangeSettings = pgTable('user_exchange_settings', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull().unique(),
  
  /// Trading preferences
  defaultTradingPair: varchar("default_trading_pair", { length: 20 }).default("BTC/USDT"),
  advancedOrderTypes: boolean("advanced_order_types").default(false),
  chartType: varchar("chart_type", { length: 20 }).default("candlestick"),
  
  /// Notification preferences (trading specific)
  priceAlerts: boolean("price_alerts").default(true),
  orderFillNotifications: boolean("order_fill_notifications").default(true),
  marketUpdateNotifications: boolean("market_update_notifications").default(false),
  
  /// Security preferences
  requireConfirmationForTrades: boolean("require_confirmation_for_trades").default(false),
  tradingSessionTimeout: integer("trading_session_timeout").default(1800), // 30 minutes
  
  /// API settings
  hasApiAccess: boolean("has_api_access").default(false),
  maxApiKeys: integer("max_api_keys").default(3),
  
  ...timestamps
}, (table) => ({
  userIdIdx: index("user_exchange_settings_user_id_idx").on(table.userId),
}));
