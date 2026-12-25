import {
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import timestamps from "../common";
import { users } from "../user/user";
import { courses } from "../course/courses";
import { coupons } from "../course/coupons";
import { paymentMethodEnum, paymentStatusEnum } from "./enum";

export const paymentOrders = pgTable(
  "payment_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: varchar("order_number", { length: 64 }).notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    courseId: uuid("course_id")
      .references(() => courses.id, { onDelete: "cascade" })
      .notNull(),
    couponId: uuid("coupon_id").references(() => coupons.id, {
      onDelete: "set null",
    }),
    couponCode: varchar("coupon_code", { length: 50 }),
    medium: varchar("medium", { length: 50 }).notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    provider: varchar("provider", { length: 50 }).notNull(),
    providerOrderId: varchar("provider_order_id", { length: 128 }),
    providerPaymentId: varchar("provider_payment_id", { length: 128 }),
    providerSignature: varchar("provider_signature", { length: 255 }),

    currency: varchar("currency", { length: 10 }).default("INR").notNull(),
    baseAmountPaise: integer("base_amount_paise").notNull(),
    courseDiscountPaise: integer("course_discount_paise").default(0).notNull(),
    couponDiscountPaise: integer("coupon_discount_paise").default(0).notNull(),
    finalAmountPaise: integer("final_amount_paise").notNull(),
    /// Informational only from client request; never used for billing
    expectedTotalAmountPaise: integer("expected_total_amount_paise"),

    status: paymentStatusEnum("status").default("PENDING").notNull(),
    receiptNumber: varchar("receipt_number", { length: 64 }),
    failureReason: varchar("failure_reason", { length: 500 }),
    paidAt: timestamp("paid_at"),
    gatewayResponse: jsonb("gateway_response").$type<Record<string, unknown>>(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("payment_orders_order_number_unique").on(t.orderNumber),
    uniqueIndex("payment_orders_receipt_number_unique").on(t.receiptNumber),
    index("payment_orders_user_idx").on(t.userId),
    index("payment_orders_course_idx").on(t.courseId),
    index("payment_orders_status_idx").on(t.status),
    index("payment_orders_provider_order_idx").on(t.providerOrderId),
  ]
);
