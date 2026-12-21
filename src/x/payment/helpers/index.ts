import { randomBytes } from "node:crypto";
import { AppHttpError, inrToPaise, paiseToInr } from "../../course/helpers";

const MAX_INT4 = 2_147_483_647;

export const generateOrderNumber = (): string => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = randomBytes(8).toString("hex").toUpperCase();
  return `ORD-${datePart}-${rand}`;
};

export const generateReceiptNumber = (): string => {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = randomBytes(8).toString("hex").toUpperCase();
  return `RCPT-${datePart}-${rand}`;
};

export interface PaymentOrderReceiptSource {
  id: string;
  orderNumber: string;
  receiptNumber: string | null;
  courseId: string;
  medium: string;
  paymentMethod: string;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  currency: string;
  baseAmountPaise: number;
  courseDiscountPaise: number;
  couponDiscountPaise: number;
  finalAmountPaise: number;
  couponCode: string | null;
  status: string;
  failureReason: string | null;
  paidAt: Date | null;
  createdAt: Date;
}

export const formatOrderReceipt = (order: PaymentOrderReceiptSource) => ({
  orderId: order.id,
  orderNumber: order.orderNumber,
  receiptNumber: order.receiptNumber,
  courseId: order.courseId,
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
  totalAmountPaise: order.finalAmountPaise,
  couponCode: order.couponCode,
  status: order.status,
  failureReason: order.failureReason,
  paidAt: order.paidAt,
  createdAt: order.createdAt,
});

export const normalizeExpectedTotalAmountPaise = (
  value: unknown
): number | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new AppHttpError(400, "Invalid expectedTotalAmount");
  }
  const paise = inrToPaise(value);
  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_INT4) {
    throw new AppHttpError(400, "expectedTotalAmount is out of range");
  }
  return paise;
};

export const normalizePaymentText = (
  value: unknown,
  fieldName: string,
  maxLength: number,
  required = false
): string | null => {
  if (value === undefined || value === null) {
    if (required) {
      throw new AppHttpError(400, `${fieldName} is required`);
    }
    return null;
  }
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) {
      throw new AppHttpError(400, `${fieldName} is required`);
    }
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new AppHttpError(
      400,
      `${fieldName} must be at most ${maxLength} characters`
    );
  }
  return trimmed;
};
