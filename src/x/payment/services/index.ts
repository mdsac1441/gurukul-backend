import CourseRepository from "../../course/repositories";
import { logger } from "../../../libs/logger";
import {
  AppHttpError,
  computeValidityState,
  isUuid,
  paiseToInr,
  resolveUserRecord,
} from "../../course/helpers";
import PaymentRepository from "../repositories";
import {
  formatOrderReceipt,
  generateOrderNumber,
  generateReceiptNumber,
  normalizePaymentText,
} from "../helpers";
import {
  getPaymentGatewayProvider,
  isSupportedPaymentMethod,
  isSupportedPaymentProvider,
  type SupportedPaymentMethod,
} from "./paymentGateway";
import { resolveCouponPricing } from "./couponPricing";

export interface PurchaseCourseInput {
  courseId: string;
  paymentMethod: SupportedPaymentMethod;
  couponCode?: string;
}

export interface ValidateCouponInput {
  courseId: string;
  couponCode: string;
}

const MAX_INT4 = 2_147_483_647;
const MAX_TEXT_LENGTH = 10_000;

export const createEnrollmentPurchaseService = async (
  authId: string,
  input: PurchaseCourseInput
) => {
  if (!isUuid(input.courseId)) {
    throw new AppHttpError(400, "Invalid courseId");
  }
  if (!isSupportedPaymentMethod(input.paymentMethod)) {
    throw new AppHttpError(400, "Unsupported payment method");
  }

  const couponCode = normalizePaymentText(input.couponCode, "couponCode", 50);

  const userRecord = await resolveUserRecord(authId);
  const course = await CourseRepository.findCourseByIdOrSlug(input.courseId);
  if (!course || course.status !== "PUBLISHED") {
    throw new AppHttpError(404, "Course not found or not available for purchase");
  }

  const now = new Date();
  if (course.endDate && course.endDate < now) {
    throw new AppHttpError(400, "Course enrollment window has closed");
  }
  if (course.startDate && course.startDate > now) {
    throw new AppHttpError(400, "Course enrollment has not started yet");
  }

  /// Server selects the default medium: course language if configured,
  /// otherwise the first available medium (fallback "Hinglish").
  const allowedMediums = (
    course.mediums && course.mediums.length > 0
      ? course.mediums
      : [course.language]
  )
    .filter((m): m is string => typeof m === "string" && Boolean(m.trim()))
    .map((m) => m.trim());
  const courseLanguage = (course.language ?? "").trim();
  const matchedMedium =
    allowedMediums.find(
      (m) => m.toLowerCase() === courseLanguage.toLowerCase()
    ) ??
    allowedMediums[0] ??
    (courseLanguage || "Hinglish");

  /// Prevent duplicate active enrollment
  const existingEnrollment = await PaymentRepository.findActiveEnrollment(
    userRecord.id,
    course.id
  );
  if (existingEnrollment) {
    const validity = computeValidityState(
      existingEnrollment.status,
      existingEnrollment.validUntil,
      now
    );
    if (validity.effectiveStatus === "ACTIVE" && !validity.isExpired) {
      throw new AppHttpError(409, "You are already enrolled in this course");
    }
  }

  /// Server-side price calculation
  const courseSellingPaise = course.isFree
    ? 0
    : Math.max(0, Math.floor(Number(course.pricePaise) || 0));
  const baseAmountPaise = Math.max(
    0,
    Math.floor(Number(course.originalPricePaise) || 0),
    courseSellingPaise
  );
  const courseDiscountPaise = Math.max(0, baseAmountPaise - courseSellingPaise);

  let appliedCouponId: string | null = null;
  let appliedCouponCode: string | null = null;
  let couponDiscountPaise = 0;

  /// Free courses need no coupon; ignore coupon input so a coupon is never
  /// consumed or shown on a zero-price course order.
  if (couponCode && courseSellingPaise > 0) {
    const couponPricing = await resolveCouponPricing({
      couponCode,
      courseId: course.id,
      courseSellingPaise,
      now,
    });
    appliedCouponId = couponPricing.couponId;
    appliedCouponCode = couponPricing.couponCode;
    couponDiscountPaise = couponPricing.discountPaise;
  }

  const finalAmountPaise = Math.max(0, courseSellingPaise - couponDiscountPaise);
  if (finalAmountPaise > MAX_INT4) {
    throw new AppHttpError(400, "Course price is out of supported range");
  }

  const gateway = getPaymentGatewayProvider();
  const orderNumber = generateOrderNumber();
  const currency = (course.currency || "INR").trim().toUpperCase() || "INR";

  const order = await PaymentRepository.createOrder({
    orderNumber,
    userId: userRecord.id,
    courseId: course.id,
    couponId: appliedCouponId,
    couponCode: appliedCouponCode,
    medium: matchedMedium,
    paymentMethod: input.paymentMethod,
    provider: finalAmountPaise === 0 ? "free_checkout" : gateway.name,
    currency,
    baseAmountPaise,
    courseDiscountPaise,
    couponDiscountPaise,
    finalAmountPaise,
  });

  /// Free course or 100% coupon discount: no payment gateway charge required
  if (finalAmountPaise === 0) {
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: order.id,
      receiptNumber: generateReceiptNumber(),
      provider: "free_checkout",
    });

    return {
      statusCode: 201,
      message: "Course enrolled successfully",
      data: {
        enrollmentActivated: true,
        requiresPaymentConfirmation: false,
        order: formatOrderReceipt(finalized.order),
        receipt: formatOrderReceipt(finalized.order),
        enrollment: finalized.enrollment,
        gatewayCheckout: null,
      },
    };
  }

  /// Initialize gateway order (never mark an unverified payment as SUCCESS)
  const gatewayOrder = await gateway.createOrder({
    orderNumber: order.orderNumber,
    amountPaise: order.finalAmountPaise,
    currency: order.currency,
    paymentMethod: input.paymentMethod,
    courseId: course.id,
    userId: userRecord.id,
    customerId: userRecord.id,
    customerEmail: userRecord.email ?? undefined,
    customerPhone: userRecord.phone ?? undefined,
    customerName: userRecord.nickName ?? undefined,
  });

  if (gatewayOrder.status === "FAILED") {
    const failedOrder =
      (await PaymentRepository.markOrderFailed(
        order.id,
        gatewayOrder.failureReason ?? "Unable to initialize payment gateway",
        gatewayOrder.gatewayResponse
      )) ?? order;

    return {
      statusCode: 502,
      message:
        failedOrder.failureReason ?? "Payment gateway initialization failed",
      data: {
        enrollmentActivated: false,
        requiresPaymentConfirmation: false,
        order: formatOrderReceipt(failedOrder),
        receipt: null,
        enrollment: null,
        gatewayCheckout: null,
      },
    };
  }

  const updatedOrder =
    (await PaymentRepository.attachProviderOrder(
      order.id,
      gatewayOrder.provider,
      gatewayOrder.providerOrderId,
      gatewayOrder.gatewayResponse
    )) ?? order;

  return {
    statusCode: 202,
    message: gatewayOrder.configured
      ? "Payment order created. Complete checkout; enrollment activates only after signed payment webhook confirmation."
      : "Order created in PENDING state. Configure payment gateway credentials and webhook to activate enrollment.",
    data: {
      enrollmentActivated: false,
      requiresPaymentConfirmation: true,
      order: formatOrderReceipt(updatedOrder),
      receipt: null,
      enrollment: null,
      gatewayCheckout: gatewayOrder.checkoutPayload,
    },
  };
};

export const validateCouponService = async (
  authId: string,
  input: ValidateCouponInput
) => {
  if (!isUuid(input.courseId)) {
    throw new AppHttpError(400, "Invalid courseId");
  }

  const couponCode = normalizePaymentText(
    input.couponCode,
    "couponCode",
    50,
    true
  )!;
  await resolveUserRecord(authId);

  const course = await CourseRepository.findCourseByIdOrSlug(input.courseId);
  if (!course || course.status !== "PUBLISHED") {
    throw new AppHttpError(404, "Course not found or not available for purchase");
  }

  const courseSellingPaise = course.isFree
    ? 0
    : Math.max(0, Math.floor(Number(course.pricePaise) || 0));
  if (courseSellingPaise <= 0) {
    throw new AppHttpError(
      400,
      "Coupons are not applicable to free courses"
    );
  }

  const baseAmountPaise = Math.max(
    0,
    Math.floor(Number(course.originalPricePaise) || 0),
    courseSellingPaise
  );
  const courseDiscountPaise = Math.max(0, baseAmountPaise - courseSellingPaise);
  const now = new Date();

  const resolved = await resolveCouponPricing({
    couponCode,
    courseId: course.id,
    courseSellingPaise,
    now,
  });
  const finalAmountPaise = Math.max(0, courseSellingPaise - resolved.discountPaise);
  const coupon = resolved.coupon;

  return {
    valid: true,
    courseId: course.id,
    couponCode: resolved.couponCode,
    description: coupon.description,
    discountType: coupon.discountType,
    discountValue:
      coupon.discountType === "FIXED"
        ? paiseToInr(coupon.discountValue)
        : coupon.discountValue,
    maxDiscount:
      coupon.maxDiscountPaise === null
        ? null
        : paiseToInr(coupon.maxDiscountPaise),
    minOrderAmount: paiseToInr(coupon.minOrderAmountPaise),
    startsAt: coupon.startsAt,
    expiresAt: coupon.expiresAt,
    pricing: {
      originalAmount: paiseToInr(baseAmountPaise),
      courseDiscountAmount: paiseToInr(courseDiscountPaise),
      couponDiscountAmount: paiseToInr(resolved.discountPaise),
      finalAmount: paiseToInr(finalAmountPaise),
      currency: (course.currency || "INR").trim().toUpperCase() || "INR",
    },
  };
};

export const verifyCoursePaymentService = async (
  authId: string,
  input: {
    orderNumber: string;
    providerOrderId?: string;
    providerPaymentId?: string;
    providerSignature?: string;
  }
) => {
  const orderNumber = normalizePaymentText(
    input.orderNumber,
    "orderNumber",
    64,
    true
  )!;
  const requestedProviderOrderId = normalizePaymentText(
    input.providerOrderId,
    "providerOrderId",
    128
  );

  const userRecord = await resolveUserRecord(authId);
  const order = await PaymentRepository.findOrderByNumberAndUser(
    orderNumber,
    userRecord.id
  );

  if (!order) {
    throw new AppHttpError(404, "Payment order not found");
  }

  if (
    order.providerOrderId &&
    requestedProviderOrderId &&
    requestedProviderOrderId !== order.providerOrderId
  ) {
    throw new AppHttpError(
      400,
      "Provider order does not match this payment order"
    );
  }

  if (order.status === "SUCCESS") {
    const existingEnrollment = await PaymentRepository.findActiveEnrollment(
      userRecord.id,
      order.courseId
    );
    return {
      statusCode: 200,
      message: "Payment already confirmed via webhook and enrollment is active",
      data: {
        enrollmentActivated: true,
        order: formatOrderReceipt(order),
        receipt: formatOrderReceipt(order),
        enrollment: existingEnrollment,
      },
    };
  }

  if (
    order.status === "FAILED" ||
    order.status === "REFUNDED" ||
    order.status === "CANCELLED"
  ) {
    return {
      statusCode: 402,
      message:
        order.failureReason ??
        `Payment order is ${order.status.toLowerCase()}`,
      data: {
        enrollmentActivated: false,
        order: formatOrderReceipt(order),
        receipt: null,
        enrollment: null,
      },
    };
  }

  /// Paid enrollment activation is webhook-only: this endpoint never calls the
  /// gateway or mutates order state. It simply reports webhook-confirmed state.
  return {
    statusCode: 202,
    message: "Awaiting signed payment webhook confirmation",
    data: {
      enrollmentActivated: false,
      order: formatOrderReceipt(order),
      receipt: null,
      enrollment: null,
    },
  };
};

export const getPaymentOrderStatusService = async (
  authId: string,
  orderNumber: string
) => {
  const normalizedOrderNumber = normalizePaymentText(
    orderNumber,
    "orderNumber",
    64,
    true
  )!;
  const userRecord = await resolveUserRecord(authId);
  const order = await PaymentRepository.findOrderByNumberAndUser(
    normalizedOrderNumber,
    userRecord.id
  );
  if (!order) {
    throw new AppHttpError(404, "Payment order not found");
  }

  const enrollment =
    order.status === "SUCCESS"
      ? await PaymentRepository.findActiveEnrollment(
          userRecord.id,
          order.courseId
        )
      : null;

  return {
    order: formatOrderReceipt(order),
    receipt: order.status === "SUCCESS" ? formatOrderReceipt(order) : null,
    enrollment,
  };
};

export const handlePaymentWebhookService = async (
  providerName: string,
  rawBody: string,
  signature: string,
  timestamp = ""
) => {
  if (!isSupportedPaymentProvider(providerName)) {
    throw new AppHttpError(400, "Unsupported payment provider");
  }

  const gateway = getPaymentGatewayProvider(providerName);
  if (
    typeof rawBody !== "string" ||
    rawBody.length === 0 ||
    rawBody.length > MAX_TEXT_LENGTH ||
    typeof signature !== "string" ||
    typeof timestamp !== "string" ||
    !gateway.verifyWebhookSignature(rawBody, signature, timestamp)
  ) {
    logger.warn("Payment webhook rejected", {
      provider: providerName,
      reason: "Invalid or missing webhook signature/timestamp",
    });
    throw new AppHttpError(401, "Invalid webhook signature");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new AppHttpError(400, "Invalid webhook payload");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppHttpError(400, "Invalid webhook payload");
  }

  const root = parsed as Record<string, unknown>;
  const event = gateway.parseWebhook(root);

  if (event.kind === "IGNORED") {
    return {
      handled: false,
      reason: event.reason ?? `Ignored ${gateway.name} webhook event`,
    };
  }

  const providerOrderId = event.providerOrderId?.trim();
  if (!providerOrderId || providerOrderId.length > 128) {
    return { handled: false, reason: "No provider order_id in webhook payload" };
  }
  if (event.providerPaymentId && event.providerPaymentId.length > 128) {
    return {
      handled: false,
      reason: "Invalid provider payment id in webhook payload",
    };
  }

  const order = await PaymentRepository.findOrderByProviderOrderId(
    providerOrderId
  );
  if (!order) {
    return { handled: false, reason: "Order not found" };
  }
  if (order.provider !== gateway.name) {
    return { handled: false, reason: "Payment provider mismatch" };
  }

  const referencesMatch =
    (event.orderNumber === undefined ||
      event.orderNumber === order.orderNumber) &&
    (event.courseId === undefined || event.courseId === order.courseId) &&
    (event.userId === undefined || event.userId === order.userId);
  if (!referencesMatch) {
    return { handled: false, reason: "Payment order mismatch" };
  }

  const eventCurrency = event.currency?.trim().toUpperCase();
  if (
    event.amountPaise === null ||
    event.amountPaise === undefined ||
    event.amountPaise !== order.finalAmountPaise ||
    !eventCurrency ||
    eventCurrency !== order.currency.trim().toUpperCase()
  ) {
    return {
      handled: false,
      reason: "Payment amount, currency or status mismatch",
    };
  }

  if (event.kind === "SUCCESS") {
    if (!event.providerPaymentId) {
      return {
        handled: false,
        reason: "No provider payment id in success webhook payload",
      };
    }

    if (order.status === "REFUNDED" || order.status === "CANCELLED") {
      return {
        handled: false,
        reason: `Order is ${order.status.toLowerCase()}; success event ignored`,
      };
    }

    let finalized;
    try {
      finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
        orderId: order.id,
        receiptNumber: generateReceiptNumber(),
        provider: gateway.name,
        providerOrderId,
        providerPaymentId: event.providerPaymentId,
        gatewayResponse: root,
        /// Re-check these under the order row lock inside the transaction so
        /// an admin/runtime status, provider or amount change cannot race
        /// with webhook finalization.
        expectedProvider: gateway.name,
        expectedAmountPaise: event.amountPaise,
        expectedCurrency: eventCurrency,
      });
    } catch (error) {
      if (error instanceof AppHttpError && error.statusCode === 409) {
        logger.warn("Payment webhook success not finalized", {
          provider: gateway.name,
          orderNumber: order.orderNumber,
          reason: error.message,
        });
        return { handled: false, reason: error.message };
      }
      throw error;
    }
    logger.info("Payment webhook finalized order", {
      provider: gateway.name,
      orderNumber: order.orderNumber,
      alreadyProcessed: finalized.alreadyProcessed,
    });
    return {
      handled: true,
      status: "SUCCESS",
      orderNumber: order.orderNumber,
      alreadyProcessed: finalized.alreadyProcessed,
    };
  }

  if (event.kind === "FAILED") {
    if (order.status === "SUCCESS") {
      return {
        handled: false,
        reason: "Order is already successful; failure event ignored",
      };
    }
    if (order.status === "REFUNDED" || order.status === "CANCELLED") {
      return {
        handled: false,
        reason: `Order is ${order.status.toLowerCase()}; failure event ignored`,
      };
    }

    const failedOrder = await PaymentRepository.markOrderFailed(
      order.id,
      event.failureReason ?? "Payment failed via webhook",
      root,
      event.providerPaymentId
    );
    if (failedOrder?.status === "SUCCESS") {
      return {
        handled: false,
        reason: "Order is already successful; failure event ignored",
      };
    }
    logger.info("Payment webhook marked order failed", {
      provider: gateway.name,
      orderNumber: order.orderNumber,
    });
    return { handled: true, status: "FAILED", orderNumber: order.orderNumber };
  }

  return { handled: false, reason: `Ignored ${gateway.name} webhook event` };
};
