import { Elysia, t } from "elysia";
import { UUID_PATTERN } from "../../course/types";

const uuidString = (maxLength = 36) =>
  t.String({
    minLength: 36,
    maxLength,
    pattern: UUID_PATTERN,
  });

const paymentMethodSchema = t.Union([
  t.Literal("upi_gpay"),
  t.Literal("upi_phonepe"),
  t.Literal("card"),
  t.Literal("netbanking"),
  t.Literal("wallet"),
]);

export const purchaseCourseBodySchema = t.Object({
  courseId: uuidString(),
  paymentMethod: paymentMethodSchema,
  couponCode: t.Optional(t.String({ maxLength: 50 })),
});

/// `providerPaymentId` and `providerSignature` are kept for backward-compatible
/// request validation only; paid activation is webhook-only and these fields
/// are ignored by the read-only status check.
export const verifyCoursePaymentBodySchema = t.Object({
  orderNumber: t.String({ minLength: 1, maxLength: 64 }),
  providerOrderId: t.Optional(t.String({ maxLength: 128 })),
  providerPaymentId: t.Optional(t.String({ maxLength: 128 })),
  providerSignature: t.Optional(t.String({ maxLength: 255 })),
});

export const validateCouponBodySchema = t.Object({
  courseId: uuidString(),
  couponCode: t.String({ minLength: 1, maxLength: 50 }),
});

export const paymentOrderStatusParamsSchema = t.Object({
  orderNumber: t.String({ minLength: 1, maxLength: 64 }),
});

export type PurchaseCourseBody = typeof purchaseCourseBodySchema.static;
export type ValidateCouponBody = typeof validateCouponBodySchema.static;
export type VerifyCoursePaymentBody =
  typeof verifyCoursePaymentBodySchema.static;

export const paymentModelType = new Elysia().model({
  "payment.purchase.body": purchaseCourseBodySchema,
  "payment.coupon.validate.body": validateCouponBodySchema,
  "payment.verify.body": verifyCoursePaymentBodySchema,
  "payment.orderStatus.params": paymentOrderStatusParamsSchema,
});
