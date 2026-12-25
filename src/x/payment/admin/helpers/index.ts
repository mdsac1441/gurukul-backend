import { paiseToInr } from "../../../course/helpers";
import type { paymentOrders } from "../../../../databases/postgres/schema";

type PaymentOrderRow = typeof paymentOrders.$inferSelect;

export const formatPaymentOrder = (order: PaymentOrderRow) => ({
  orderId: order.id,
  orderNumber: order.orderNumber,
  userId: order.userId,
  courseId: order.courseId,
  couponId: order.couponId,
  couponCode: order.couponCode,
  receiptNumber: order.receiptNumber,
  medium: order.medium,
  paymentMethod: order.paymentMethod,
  provider: order.provider,
  providerOrderId: order.providerOrderId,
  providerPaymentId: order.providerPaymentId,
  currency: order.currency,
  originalAmount: paiseToInr(order.baseAmountPaise),
  courseDiscountAmount: paiseToInr(order.courseDiscountPaise),
  couponDiscountAmount: paiseToInr(order.couponDiscountPaise),
  totalPaidAmount: paiseToInr(order.finalAmountPaise),
  expectedTotalAmount:
    order.expectedTotalAmountPaise === null
      ? null
      : paiseToInr(order.expectedTotalAmountPaise),
  status: order.status,
  failureReason: order.failureReason,
  paidAt: order.paidAt,
  metadata: order.metadata,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});
