import { and, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import {
  coupons,
  courseEnrollments,
  courseLessons,
  courses,
  DBClient,
  paymentOrders,
} from "../../../databases/postgres/schema";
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
  expectedTotalAmountPaise: number | null;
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
        expectedTotalAmountPaise: input.expectedTotalAmountPaise,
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
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(
        and(
          eq(paymentOrders.providerOrderId, providerOrderId),
          isNull(paymentOrders.deletedAt)
        )
      )
      .limit(1);

    return order ?? null;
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

      const [course] = await tx
        .select()
        .from(courses)
        .where(
          and(
            eq(courses.id, order.courseId),
            eq(courses.status, "PUBLISHED"),
            isNull(courses.deletedAt)
          )
        )
        .limit(1);

      if (!course) {
        throw new AppHttpError(404, "Course is no longer available");
      }

      const now = new Date();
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

      if (
        existingEnrollment &&
        existingEnrollment.status === "ACTIVE" &&
        existingEnrollment.validUntil > now
      ) {
        throw new AppHttpError(
          409,
          "User is already enrolled in this course"
        );
      }

      /// Atomically consume coupon usage if couponId was applied
      if (order.couponId) {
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
          throw new AppHttpError(
            400,
            "Coupon usage limit exceeded or coupon became inactive"
          );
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
          paidAt: now,
          updatedAt: now,
        })
        .where(eq(paymentOrders.id, order.id))
        .returning();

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

        await tx
          .update(courses)
          .set({
            enrolledCount: sql`${courses.enrolledCount} + 1`,
            updatedAt: now,
          })
          .where(eq(courses.id, course.id));
      }

      return {
        order: updatedOrder,
        enrollment,
        alreadyProcessed: false,
      };
    });
  }
}
