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

const paymentVerificationSchema = t.Object({
  providerOrderId: t.Optional(t.String({ maxLength: 128 })),
  providerPaymentId: t.Optional(t.String({ maxLength: 128 })),
  providerSignature: t.Optional(t.String({ maxLength: 255 })),
});

export const purchaseCourseBodySchema = t.Object({
  courseId: uuidString(),
  paymentMethod: paymentMethodSchema,
  medium: t.String({ minLength: 1, maxLength: 50 }),
  couponCode: t.Optional(t.String({ maxLength: 50 })),
  expectedTotalAmount: t.Optional(
    t.Number({ minimum: 0, maximum: 21_474_836.47 })
  ),
  paymentVerification: t.Optional(paymentVerificationSchema),
});

export const verifyCoursePaymentBodySchema = t.Object({
  orderNumber: t.String({ minLength: 1, maxLength: 64 }),
  providerOrderId: t.Optional(t.String({ maxLength: 128 })),
  providerPaymentId: t.Optional(t.String({ maxLength: 128 })),
  providerSignature: t.Optional(t.String({ maxLength: 255 })),
});

export const paymentOrderStatusParamsSchema = t.Object({
  orderNumber: t.String({ minLength: 1, maxLength: 64 }),
});

export type PurchaseCourseBody = typeof purchaseCourseBodySchema.static;
export type VerifyCoursePaymentBody =
  typeof verifyCoursePaymentBodySchema.static;

export const paymentModelType = new Elysia().model({
  "payment.purchase.body": purchaseCourseBodySchema,
  "payment.verify.body": verifyCoursePaymentBodySchema,
  "payment.orderStatus.params": paymentOrderStatusParamsSchema,
});
