import PaymentRepository from "../../repositories";
import { generateOrderNumber, generateReceiptNumber } from "../../helpers";
import CourseAdminRepository from "../../../course/admin/repositories";
import {
  ensureCourse,
  normalizeMediumForCourse,
} from "../../../course/admin/helpers";
import PaymentAdminRepository from "../repositories";
import { formatPaymentOrder } from "../helpers";
import {
  AppHttpError,
  assertAdminPermission,
  ensurePatchNotEmpty,
  normalizeCurrency,
  optionalText,
  parseOptionalDate,
  requiredText,
  runDb,
  toPaise,
  type AdminContext,
} from "../../../admin/helpers";
import type {
  PaymentOrderCreateBody,
  PaymentOrderPatchBody,
  PaymentOrderVerifyBody,
} from "../types";

const now = () => new Date();

/// Payment orders

const buildPaymentOrderCreateValues = async (input: PaymentOrderCreateBody) => {
  const user = await CourseAdminRepository.findUserById(input.userId);
  if (!user) throw new AppHttpError(404, "User not found");
  const course = await ensureCourse(input.courseId);

  const orderNumber = input.orderNumber
    ? requiredText(input.orderNumber, "orderNumber", 64)
    : generateOrderNumber();
  const duplicate = await PaymentAdminRepository.findPaymentOrderByNumber(
    orderNumber,
    true
  );
  if (duplicate) throw new AppHttpError(409, "Order number already exists");

  const providerOrderId = input.providerOrderId?.trim() || null;
  if (providerOrderId) {
    const duplicateProviderOrder =
      await PaymentAdminRepository.findPaymentOrderByProviderOrderId(
        providerOrderId
      );
    if (duplicateProviderOrder) {
      throw new AppHttpError(409, "Provider order id already exists");
    }
  }

  const medium = normalizeMediumForCourse(course, input.medium);
  let couponId: string | null = input.couponId ?? null;
  let couponCode: string | null = input.couponCode
    ? requiredText(input.couponCode, "couponCode", 50).toUpperCase()
    : null;
  if (couponId) {
    const coupon = await CourseAdminRepository.findCouponById(couponId);
    if (!coupon) throw new AppHttpError(404, "Coupon not found");
    if (coupon.courseId && coupon.courseId !== course.id) {
      throw new AppHttpError(400, "Coupon is not valid for this course");
    }
    couponCode = coupon.code;
  } else if (couponCode) {
    const coupon = await CourseAdminRepository.findCouponByCode(couponCode, true);
    if (coupon) couponId = coupon.id;
  }

  const baseAmountPaise =
    input.baseAmount !== undefined
      ? toPaise(input.baseAmount, "baseAmount")
      : Math.max(course.originalPricePaise, course.pricePaise);
  const courseDiscountPaise =
    input.courseDiscount !== undefined
      ? toPaise(input.courseDiscount, "courseDiscount")
      : Math.max(
          0,
          baseAmountPaise - (course.isFree ? 0 : course.pricePaise)
        );
  const couponDiscountPaise =
    input.couponDiscount !== undefined
      ? toPaise(input.couponDiscount, "couponDiscount")
      : 0;
  const computedFinal = Math.max(
    0,
    baseAmountPaise - courseDiscountPaise - couponDiscountPaise
  );
  const finalAmountPaise =
    input.finalAmount !== undefined
      ? toPaise(input.finalAmount, "finalAmount")
      : computedFinal;
  if (finalAmountPaise !== computedFinal) {
    throw new AppHttpError(
      400,
      "finalAmount must equal baseAmount - courseDiscount - couponDiscount"
    );
  }

  const status = input.status ?? "PENDING";
  const paidAt =
    parseOptionalDate(input.paidAt, "paidAt") ??
    (status === "SUCCESS" ? now() : null);
  const receiptNumber =
    input.receiptNumber ?? (status === "SUCCESS" ? generateReceiptNumber() : null);

  return {
    orderNumber,
    userId: user.id,
    courseId: course.id,
    couponId,
    couponCode,
    medium,
    paymentMethod: input.paymentMethod,
    provider: optionalText(input.provider, "provider", 50, "manual"),
    providerOrderId,
    providerPaymentId: input.providerPaymentId ?? null,
    providerSignature: input.providerSignature ?? null,
    currency: normalizeCurrency(input.currency, course.currency),
    baseAmountPaise,
    courseDiscountPaise,
    couponDiscountPaise,
    finalAmountPaise,
    expectedTotalAmountPaise:
      input.expectedTotalAmount === undefined ||
      input.expectedTotalAmount === null
        ? null
        : toPaise(input.expectedTotalAmount, "expectedTotalAmount"),
    status,
    receiptNumber,
    failureReason: input.failureReason ?? null,
    paidAt,
    gatewayResponse: input.gatewayResponse ?? null,
    metadata: input.metadata ?? null,
  };
};

export const createPaymentOrderService = async (
  admin: AdminContext,
  input: PaymentOrderCreateBody
) => {
  assertAdminPermission(admin, "payment:manage");
  const values = await buildPaymentOrderCreateValues(input);
  const shouldFinalizeSuccess = values.status === "SUCCESS";

  /// Insert as PENDING first so finalizeOrderSuccessAndEnrollTx runs the full
  /// enrollment/coupon transaction instead of hitting its idempotent SUCCESS
  /// shortcut on a freshly inserted order.
  const order = await runDb(
    () =>
      PaymentAdminRepository.createPaymentOrder(
        shouldFinalizeSuccess ? { ...values, status: "PENDING" } : values
      ),
    "Payment order"
  );

  if (shouldFinalizeSuccess) {
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: order.id,
      receiptNumber: values.receiptNumber ?? generateReceiptNumber(),
      provider: order.provider,
      providerOrderId: order.providerOrderId,
      providerPaymentId: order.providerPaymentId,
      providerSignature: order.providerSignature,
      gatewayResponse: order.gatewayResponse ?? undefined,
      paidAt: values.paidAt ?? undefined,
    });
    return {
      order: formatPaymentOrder(finalized.order),
      enrollment: finalized.enrollment,
    };
  }

  return { order: formatPaymentOrder(order), enrollment: null };
};

export const updatePaymentOrderService = async (
  admin: AdminContext,
  orderId: string,
  input: PaymentOrderPatchBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "payment:manage");
  const existing = await PaymentAdminRepository.findPaymentOrderById(orderId);
  if (!existing) throw new AppHttpError(404, "Payment order not found");
  ensurePatchNotEmpty(input as Record<string, unknown>);

  if (existing.status === "SUCCESS") {
    if (input.status !== undefined && input.status !== "SUCCESS") {
      throw new AppHttpError(
        409,
        "A successful payment order cannot be moved to another status"
      );
    }
    if (
      input.baseAmount !== undefined ||
      input.courseDiscount !== undefined ||
      input.couponDiscount !== undefined ||
      input.finalAmount !== undefined
    ) {
      throw new AppHttpError(
        409,
        "Amounts of a successful payment order cannot be changed"
      );
    }
  }

  const course = await ensureCourse(existing.courseId);
  const values: Record<string, unknown> = {};
  if (replace || input.paymentMethod !== undefined) {
    values.paymentMethod = input.paymentMethod ?? existing.paymentMethod;
  }
  if (replace || input.medium !== undefined) {
    values.medium = normalizeMediumForCourse(course, input.medium);
  }
  if (replace || input.provider !== undefined) {
    values.provider = optionalText(
      input.provider,
      "provider",
      50,
      "manual"
    );
  }
  if (replace || input.providerOrderId !== undefined) {
    const nextProviderOrderId = input.providerOrderId?.trim() || null;
    if (nextProviderOrderId) {
      const duplicateProviderOrder =
        await PaymentAdminRepository.findPaymentOrderByProviderOrderId(
          nextProviderOrderId,
          existing.id
        );
      if (duplicateProviderOrder) {
        throw new AppHttpError(409, "Provider order id already exists");
      }
    }
    values.providerOrderId = nextProviderOrderId;
  }
  if (replace || input.providerPaymentId !== undefined) {
    values.providerPaymentId = input.providerPaymentId ?? null;
  }
  if (replace || input.providerSignature !== undefined) {
    values.providerSignature = input.providerSignature ?? null;
  }
  if (replace || input.currency !== undefined) {
    values.currency = normalizeCurrency(input.currency, existing.currency);
  }

  const baseAmountPaise =
    input.baseAmount !== undefined
      ? toPaise(input.baseAmount, "baseAmount")
      : existing.baseAmountPaise;
  const courseDiscountPaise =
    input.courseDiscount !== undefined
      ? toPaise(input.courseDiscount, "courseDiscount")
      : existing.courseDiscountPaise;
  const couponDiscountPaise =
    input.couponDiscount !== undefined
      ? toPaise(input.couponDiscount, "couponDiscount")
      : existing.couponDiscountPaise;
  const computedFinal = Math.max(
    0,
    baseAmountPaise - courseDiscountPaise - couponDiscountPaise
  );
  const finalAmountPaise =
    input.finalAmount !== undefined
      ? toPaise(input.finalAmount, "finalAmount")
      : existing.finalAmountPaise;
  if (finalAmountPaise !== computedFinal) {
    throw new AppHttpError(
      400,
      "finalAmount must equal baseAmount - courseDiscount - couponDiscount"
    );
  }
  if (
    replace ||
    input.baseAmount !== undefined ||
    input.courseDiscount !== undefined ||
    input.couponDiscount !== undefined ||
    input.finalAmount !== undefined
  ) {
    values.baseAmountPaise = baseAmountPaise;
    values.courseDiscountPaise = courseDiscountPaise;
    values.couponDiscountPaise = couponDiscountPaise;
    values.finalAmountPaise = finalAmountPaise;
  }
  if (replace || input.expectedTotalAmount !== undefined) {
    values.expectedTotalAmountPaise =
      input.expectedTotalAmount === undefined ||
      input.expectedTotalAmount === null
        ? null
        : toPaise(input.expectedTotalAmount, "expectedTotalAmount");
  }
  if (replace || input.receiptNumber !== undefined) {
    values.receiptNumber = input.receiptNumber ?? null;
  }
  if (replace || input.failureReason !== undefined) {
    values.failureReason = input.failureReason ?? null;
  }
  if (replace || input.paidAt !== undefined) {
    values.paidAt = parseOptionalDate(input.paidAt, "paidAt") ?? null;
  }
  if (replace || input.gatewayResponse !== undefined) {
    values.gatewayResponse = input.gatewayResponse ?? null;
  }
  if (replace || input.metadata !== undefined) {
    values.metadata = input.metadata ?? null;
  }

  if (input.status === "SUCCESS" && existing.status !== "SUCCESS") {
    if (existing.status === "REFUNDED" || existing.status === "CANCELLED") {
      throw new AppHttpError(
        409,
        `A ${existing.status.toLowerCase()} payment order cannot be marked SUCCESS`
      );
    }

    /// Apply the non-status patch fields before finalizing so metadata/amounts/
    /// payment details supplied alongside status:"SUCCESS" are not dropped.
    const preUpdated =
      Object.keys(values).length > 0
        ? await runDb(
            () =>
              PaymentAdminRepository.updatePaymentOrder(orderId, values),
            "Payment order"
          )
        : existing;
    if (!preUpdated) throw new AppHttpError(404, "Payment order not found");

    const receiptNumber =
      preUpdated.receiptNumber ?? generateReceiptNumber();
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: existing.id,
      receiptNumber,
      provider: preUpdated.provider || existing.provider || "manual",
      providerOrderId: preUpdated.providerOrderId,
      providerPaymentId: preUpdated.providerPaymentId,
      providerSignature: preUpdated.providerSignature,
      gatewayResponse: preUpdated.gatewayResponse ?? undefined,
      paidAt: preUpdated.paidAt ?? undefined,
    });
    return {
      order: formatPaymentOrder(finalized.order),
      enrollment: finalized.enrollment,
    };
  }

  if (input.status !== undefined && input.status !== "SUCCESS") {
    values.status = input.status;
    if (input.status === "FAILED" || input.status === "CANCELLED") {
      values.paidAt = null;
    }
  }

  const updated = await runDb(
    () => PaymentAdminRepository.updatePaymentOrder(orderId, values),
    "Payment order"
  );
  if (!updated) throw new AppHttpError(404, "Payment order not found");
  return { order: formatPaymentOrder(updated), enrollment: null };
};

export const verifyPaymentOrderService = async (
  admin: AdminContext,
  orderId: string,
  input: PaymentOrderVerifyBody
) => {
  assertAdminPermission(admin, "payment:manage");
  const order = await PaymentAdminRepository.findPaymentOrderById(orderId);
  if (!order) throw new AppHttpError(404, "Payment order not found");

  if (order.status === "SUCCESS") {
    const enrollment = await CourseAdminRepository.findEnrollmentByUserAndCourse(
      order.userId,
      order.courseId,
      false
    );
    return { order: formatPaymentOrder(order), enrollment };
  }

  if (!["CREATED", "PENDING", "FAILED"].includes(order.status)) {
    throw new AppHttpError(
      409,
      `Cannot verify a payment order in ${order.status} status`
    );
  }

  const receiptNumber = input.receiptNumber ?? generateReceiptNumber();
  const requestedProviderOrderId = input.providerOrderId?.trim() || null;
  const nextProviderOrderId =
    requestedProviderOrderId ?? order.providerOrderId;
  if (
    requestedProviderOrderId &&
    requestedProviderOrderId !== order.providerOrderId
  ) {
    const duplicateProviderOrder =
      await PaymentAdminRepository.findPaymentOrderByProviderOrderId(
        requestedProviderOrderId,
        order.id
      );
    if (duplicateProviderOrder) {
      throw new AppHttpError(409, "Provider order id already exists");
    }
  }
  const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
    orderId: order.id,
    receiptNumber,
    provider: order.provider || "manual",
    providerOrderId: nextProviderOrderId,
    providerPaymentId: input.providerPaymentId ?? order.providerPaymentId,
    providerSignature: input.providerSignature ?? order.providerSignature,
    gatewayResponse: input.gatewayResponse ?? order.gatewayResponse ?? undefined,
  });

  if (input.metadata) {
    await PaymentAdminRepository.updatePaymentOrder(order.id, {
      metadata: input.metadata,
    });
  }

  return {
    order: formatPaymentOrder(finalized.order),
    enrollment: finalized.enrollment,
  };
};

export const deletePaymentOrderService = async (
  admin: AdminContext,
  orderId: string
) => {
  assertAdminPermission(admin, "payment:manage");
  const existing = await PaymentAdminRepository.findPaymentOrderById(orderId);
  if (!existing) throw new AppHttpError(404, "Payment order not found");
  await PaymentAdminRepository.softDeletePaymentOrder(orderId);
  return { id: orderId, deleted: true };
};

export const listPaymentOrdersService = async (
  admin: AdminContext,
  filters: { userId?: string; courseId?: string; status?: string }
) => {
  assertAdminPermission(admin, "payment:manage");
  const rows = await PaymentAdminRepository.listPaymentOrders(filters);
  return rows.map(formatPaymentOrder);
};
