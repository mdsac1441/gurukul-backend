import { Elysia, t } from "elysia";
import { nullableIsoDate, nullableUuid, uuidParam } from "../../../admin/helpers";
import { nullableInr, optionalInr, optionalString } from "../../../admin/types";

export const paymentMethodSchema = t.Union([
  t.Literal("upi_gpay"),
  t.Literal("upi_phonepe"),
  t.Literal("card"),
  t.Literal("netbanking"),
  t.Literal("wallet"),
]);

export const paymentStatusSchema = t.Union([
  t.Literal("CREATED"),
  t.Literal("PENDING"),
  t.Literal("SUCCESS"),
  t.Literal("FAILED"),
  t.Literal("REFUNDED"),
  t.Literal("CANCELLED"),
]);

export const paymentOrderCreateBodySchema = t.Object({
  orderNumber: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  userId: uuidParam("User id"),
  courseId: uuidParam("Course id"),
  couponId: nullableUuid("Coupon id"),
  couponCode: t.Optional(t.String({ maxLength: 50 })),
  medium: optionalString(50),
  paymentMethod: paymentMethodSchema,
  provider: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  currency: t.Optional(t.String({ minLength: 3, maxLength: 10 })),
  baseAmount: optionalInr,
  courseDiscount: optionalInr,
  couponDiscount: optionalInr,
  finalAmount: optionalInr,
  expectedTotalAmount: nullableInr,
  status: t.Optional(paymentStatusSchema),
  receiptNumber: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])),
  failureReason: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
  paidAt: nullableIsoDate("Payment time"),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const paymentOrderPatchBodySchema = t.Object({
  paymentMethod: t.Optional(paymentMethodSchema),
  medium: optionalString(50),
  provider: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  currency: t.Optional(t.String({ minLength: 3, maxLength: 10 })),
  baseAmount: optionalInr,
  courseDiscount: optionalInr,
  couponDiscount: optionalInr,
  finalAmount: optionalInr,
  expectedTotalAmount: nullableInr,
  status: t.Optional(paymentStatusSchema),
  receiptNumber: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])),
  failureReason: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
  paidAt: nullableIsoDate("Payment time"),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const paymentOrderVerifyBodySchema = t.Object({
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  receiptNumber: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const paymentOrderParamsSchema = t.Object({
  orderId: uuidParam("Payment order id"),
});

export type PaymentOrderCreateBody =
  typeof paymentOrderCreateBodySchema.static;
export type PaymentOrderPatchBody =
  typeof paymentOrderPatchBodySchema.static;
export type PaymentOrderVerifyBody =
  typeof paymentOrderVerifyBodySchema.static;

export const adminPaymentModelType = new Elysia().model({
  "admin.paymentOrder.create": paymentOrderCreateBodySchema,
  "admin.paymentOrder.patch": paymentOrderPatchBodySchema,
  "admin.paymentOrder.verify": paymentOrderVerifyBodySchema,
  "admin.paymentOrder.params": paymentOrderParamsSchema,
});
