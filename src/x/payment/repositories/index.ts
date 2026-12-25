import { and, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import {
  coupons,
  courseEnrollments,
  courseLessons,
  courses,
  DBClient,
  paymentOrders,
  users,
} from "../../../databases/postgres/schema";
import { logger } from "../../../libs/logger";
import { AppHttpError } from "../../course/helpers";
import type { SupportedPaymentMethod } from "../services/paymentGateway";

export interface CreatePaymentOrderInput {
  orderNumber: string;
  userId: string;
  courseId: string;
  couponId: string | null;
  couponCode: string | null;
  medium: string;
  paymentMethod: SupportedPaymentMethod;
  provider: string;
  currency: string;
  baseAmountPaise: number;
  courseDiscountPaise: number;
  couponDiscountPaise: number;
  finalAmountPaise: number;
}

export default class PaymentRepository {
  static async findActiveEnrollment(userId: string, courseId: string) {
    const [enrollment] = await DBClient.select()
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.userId, userId),
          eq(courseEnrollments.courseId, courseId),
          isNull(courseEnrollments.deletedAt)
        )
      )
      .limit(1);

    return enrollment ?? null;
  }

  static async findCouponByCode(code: string) {
    const [coupon] = await DBClient.select()
      .from(coupons)
      .where(
        and(
          eq(coupons.code, code.trim().toUpperCase()),
          isNull(coupons.deletedAt)
        )
      )
      .limit(1);

    return coupon ?? null;
  }

  static async createOrder(input: CreatePaymentOrderInput) {
    const [order] = await DBClient.insert(paymentOrders)
      .values({
        orderNumber: input.orderNumber,
        userId: input.userId,
        courseId: input.courseId,
        couponId: input.couponId,
        couponCode: input.couponCode,
        medium: input.medium,
        paymentMethod: input.paymentMethod,
        provider: input.provider,
        currency: input.currency,
        baseAmountPaise: input.baseAmountPaise,
        courseDiscountPaise: input.courseDiscountPaise,
        couponDiscountPaise: input.couponDiscountPaise,
        finalAmountPaise: input.finalAmountPaise,
        status: "PENDING",
      })
      .returning();

    return order;
  }

  static async findOrderByNumberAndUser(orderNumber: string, userId: string) {
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(
        and(
          eq(paymentOrders.orderNumber, orderNumber),
          eq(paymentOrders.userId, userId),
          isNull(paymentOrders.deletedAt)
        )
      )
      .limit(1);

    return order ?? null;
  }

  static async findOrderByProviderOrderId(providerOrderId: string) {
    const orders = await DBClient.select()
      .from(paymentOrders)
      .where(
        and(
          eq(paymentOrders.providerOrderId, providerOrderId),
          isNull(paymentOrders.deletedAt)
        )
      )
      .limit(2);

    /// Provider order IDs are intended to be unique. If legacy/admin data
    /// ever created duplicates, refuse to guess which order a webhook belongs
    /// to instead of activating the wrong enrollment.
    if (orders.length > 1) {
      logger.warn("Ambiguous provider order id lookup", { providerOrderId });
      return null;
    }

    return orders[0] ?? null;
  }

  static async attachProviderOrder(
    orderId: string,
    provider: string,
    providerOrderId: string | null,
    gatewayResponse?: Record<string, unknown>
  ) {
    const [updated] = await DBClient.update(paymentOrders)
      .set({
        provider,
        providerOrderId,
        gatewayResponse: gatewayResponse ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentOrders.id, orderId),
          ne(paymentOrders.status, "SUCCESS")
        )
      )
      .returning();

    if (updated) return updated;

    const [existing] = await DBClient.select()
      .from(paymentOrders)
      .where(eq(paymentOrders.id, orderId))
      .limit(1);
    return existing;
  }

  static async markOrderFailed(
    orderId: string,
    failureReason: string,
    gatewayResponse?: Record<string, unknown>,
    providerPaymentId?: string,
    providerSignature?: string
  ) {
    const reason = failureReason.trim().slice(0, 500) || "Payment failed";
    const [updated] = await DBClient.update(paymentOrders)
      .set({
        status: "FAILED",
        failureReason: reason,
        providerPaymentId: providerPaymentId ?? null,
        providerSignature: providerSignature ?? null,
        gatewayResponse: gatewayResponse ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentOrders.id, orderId),
          inArray(paymentOrders.status, ["CREATED", "PENDING", "FAILED"])
        )
      )
      .returning();

    if (updated) return updated;

    const [existing] = await DBClient.select()
      .from(paymentOrders)
      .where(eq(paymentOrders.id, orderId))
      .limit(1);
    return existing;
  }

  static async markOrderPendingWithDetails(
    orderId: string,
    failureReason?: string,
    gatewayResponse?: Record<string, unknown>,
    providerPaymentId?: string,
    providerSignature?: string
  ) {
    const reason = failureReason
      ? failureReason.trim().slice(0, 500)
      : null;
    const [updated] = await DBClient.update(paymentOrders)
      .set({
        status: "PENDING",
        failureReason: reason,
        providerPaymentId: providerPaymentId ?? null,
        providerSignature: providerSignature ?? null,
        gatewayResponse: gatewayResponse ?? null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(paymentOrders.id, orderId),
          ne(paymentOrders.status, "SUCCESS")
        )
      )
      .returning();

    if (updated) return updated;

    const [existing] = await DBClient.select()
      .from(paymentOrders)
      .where(eq(paymentOrders.id, orderId))
      .limit(1);
    return existing;
  }

  static async finalizeOrderSuccessAndEnrollTx(params: {
    orderId: string;
    receiptNumber: string;
    provider: string;
    providerOrderId?: string | null;
    providerPaymentId?: string | null;
    providerSignature?: string | null;
    gatewayResponse?: Record<string, unknown>;
    paidAt?: Date | null;
    /// Webhook finalization passes the values it validated before acquiring
    /// the row lock so they are re-checked under the lock.
    expectedProvider?: string;
    expectedAmountPaise?: number;
    expectedCurrency?: string;
  }) {
    return DBClient.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(paymentOrders)
        .where(
          and(
            eq(paymentOrders.id, params.orderId),
            isNull(paymentOrders.deletedAt)
          )
        )
        .limit(1)
        .for("update");

      if (!order) {
        throw new AppHttpError(404, "Payment order not found");
      }

      /// Idempotency: if already succeeded, return existing order + enrollment
      if (order.status === "SUCCESS") {
        const [existingEnrollment] = await tx
          .select()
          .from(courseEnrollments)
          .where(
            and(
              eq(courseEnrollments.userId, order.userId),
              eq(courseEnrollments.courseId, order.courseId),
              isNull(courseEnrollments.deletedAt)
            )
          )
          .limit(1);
        return { order, enrollment: existingEnrollment ?? null, alreadyProcessed: true };
      }

      if (order.status === "REFUNDED" || order.status === "CANCELLED") {
        throw new AppHttpError(
          409,
          `Payment order is ${order.status.toLowerCase()} and cannot be finalized`
        );
      }

      const expectedMismatch =
        (params.expectedProvider !== undefined &&
          order.provider !== params.expectedProvider) ||
        (params.expectedAmountPaise !== undefined &&
          order.finalAmountPaise !== params.expectedAmountPaise) ||
        (params.expectedCurrency !== undefined &&
          order.currency.trim().toUpperCase() !==
            params.expectedCurrency.trim().toUpperCase()) ||
        (params.expectedProvider !== undefined &&
          Boolean(params.providerOrderId) &&
          order.providerOrderId !== params.providerOrderId);
      if (expectedMismatch) {
        throw new AppHttpError(
          409,
          "Payment order changed before finalization"
        );
      }

      if (
        params.providerOrderId &&
        params.providerOrderId !== order.providerOrderId
      ) {
        const [providerOrderConflict] = await tx
          .select({ id: paymentOrders.id })
          .from(paymentOrders)
          .where(
            and(
              eq(paymentOrders.providerOrderId, params.providerOrderId),
              ne(paymentOrders.id, order.id),
              isNull(paymentOrders.deletedAt)
            )
          )
          .limit(1);
        if (providerOrderConflict) {
          throw new AppHttpError(
            409,
            "Provider order id already belongs to another payment order"
          );
        }
      }

      /// Serialize finalizations for the same user so concurrent paid orders
      /// cannot race to create duplicate enrollment rows.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, order.userId))
        .limit(1)
        .for("update");

      /// Paid purchases stay valid even if the course was unpublished/archived
      /// after checkout started; only a deleted course blocks enrollment.
      const [course] = await tx
        .select()
        .from(courses)
        .where(
          and(
            eq(courses.id, order.courseId),
            isNull(courses.deletedAt)
          )
        )
        .limit(1);

      if (!course) {
        throw new AppHttpError(404, "Course is no longer available");
      }

      const now = new Date();

      /// The unique index is on (userId, courseId), so include soft-deleted
      /// rows and restore them instead of attempting a conflicting insert.
      const [existingEnrollment] = await tx
        .select()
        .from(courseEnrollments)
        .where(
          and(
            eq(courseEnrollments.userId, order.userId),
            eq(courseEnrollments.courseId, order.courseId)
          )
        )
        .limit(1);

      const activeEnrollment =
        existingEnrollment &&
        !existingEnrollment.deletedAt &&
        existingEnrollment.status === "ACTIVE" &&
        existingEnrollment.validUntil > now
          ? existingEnrollment
          : null;

      /// Consume coupon usage atomically when a coupon discount was actually
      /// applied and the coupon is still available. For free/100% coupon
      /// orders, fail closed if the coupon is no longer usable so its usage
      /// limit cannot be bypassed. For paid orders, payment is already
      /// captured; finalize at the paid amount rather than stranding it.
      if (order.couponId && order.couponDiscountPaise > 0) {
        const [updatedCoupon] = await tx
          .update(coupons)
          .set({
            usedCount: sql`${coupons.usedCount} + 1`,
            updatedAt: now,
          })
          .where(
            and(
              eq(coupons.id, order.couponId),
              eq(coupons.isActive, true),
              isNull(coupons.deletedAt),
              or(isNull(coupons.startsAt), lte(coupons.startsAt, now)),
              or(isNull(coupons.expiresAt), gt(coupons.expiresAt, now)),
              or(
                isNull(coupons.maxUses),
                lt(coupons.usedCount, coupons.maxUses)
              )
            )
          )
          .returning();

        if (!updatedCoupon) {
          if (order.finalAmountPaise === 0) {
            throw new AppHttpError(
              400,
              "Coupon usage limit exceeded or coupon became inactive"
            );
          }
          logger.warn("Coupon usage not incremented during payment finalization", {
            orderNumber: order.orderNumber,
            couponId: order.couponId,
          });
        }
      }

      const [updatedOrder] = await tx
        .update(paymentOrders)
        .set({
          status: "SUCCESS",
          receiptNumber: params.receiptNumber,
          provider: params.provider,
          providerOrderId: params.providerOrderId ?? order.providerOrderId,
          providerPaymentId: params.providerPaymentId ?? order.providerPaymentId,
          providerSignature: params.providerSignature ?? order.providerSignature,
          gatewayResponse: params.gatewayResponse ?? order.gatewayResponse,
          failureReason: null,
          paidAt: params.paidAt ?? now,
          updatedAt: now,
        })
        .where(eq(paymentOrders.id, order.id))
        .returning();

      /// A paid order can finalize even when the user already has an active
      /// enrollment (e.g. two checkouts/orders paid concurrently). Keep the
      /// existing enrollment instead of failing the webhook with 409.
      if (activeEnrollment) {
        return {
          order: updatedOrder,
          enrollment: activeEnrollment,
          alreadyProcessed: false,
        };
      }

      const [{ lectureCount }] = await tx
        .select({ lectureCount: sql<number>`count(*)::int` })
        .from(courseLessons)
        .where(
          and(
            eq(courseLessons.courseId, course.id),
            isNull(courseLessons.deletedAt)
          )
        );

      const totalLecturesCount = Math.max(
        lectureCount ?? 0,
        course.totalLecturesCount
      );

      const validityDays =
        Number.isFinite(course.validityDays) && course.validityDays > 0
          ? Math.floor(course.validityDays)
          : 365;
      const computedValidUntil =
        course.validUntil && course.validUntil > now
          ? course.validUntil
          : new Date(now.getTime() + validityDays * 24 * 60 * 60 * 1000);

      let enrollment;
      if (existingEnrollment) {
        const [reactivated] = await tx
          .update(courseEnrollments)
          .set({
            paymentOrderId: updatedOrder.id,
            medium: order.medium,
            status: "ACTIVE",
            enrolledAt: now,
            validFrom: now,
            validUntil: computedValidUntil,
            totalLecturesCount,
            deletedAt: null,
            updatedAt: now,
          })
          .where(eq(courseEnrollments.id, existingEnrollment.id))
          .returning();
        enrollment = reactivated;
      } else {
        const [inserted] = await tx
          .insert(courseEnrollments)
          .values({
            userId: order.userId,
            courseId: course.id,
            paymentOrderId: updatedOrder.id,
            medium: order.medium,
            status: "ACTIVE",
            enrolledAt: now,
            validFrom: now,
            validUntil: computedValidUntil,
            completedLecturesCount: 0,
            totalLecturesCount,
            progressPercent: 0,
          })
          .returning();
        enrollment = inserted;
      }

      await tx
        .update(courses)
        .set({
          enrolledCount: sql`${courses.enrolledCount} + 1`,
          updatedAt: now,
        })
        .where(eq(courses.id, course.id));

      return {
        order: updatedOrder,
        enrollment,
        alreadyProcessed: false,
      };
    });
  }
}
