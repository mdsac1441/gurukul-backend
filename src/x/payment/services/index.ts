import CourseRepository from "../../course/repositories";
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
  normalizeExpectedTotalAmountPaise,
  normalizePaymentText,
} from "../helpers";
import {
  getPaymentGatewayProvider,
  isSupportedPaymentMethod,
  SupportedPaymentMethod,
} from "./paymentGateway";

export interface PurchaseCourseInput {
  courseId: string;
  paymentMethod: SupportedPaymentMethod;
  couponCode?: string;
  medium: string;
  expectedTotalAmount?: number;
  paymentVerification?: {
    providerOrderId?: string;
    providerPaymentId?: string;
    providerSignature?: string;
  };
}

const MAX_INT4 = 2_147_483_647;
const MAX_TEXT_LENGTH = 10_000;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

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

  const requestedMedium = normalizePaymentText(input.medium, "medium", 50, true)!;
  const couponCode = normalizePaymentText(input.couponCode, "couponCode", 50);
  const expectedTotalAmountPaise = normalizeExpectedTotalAmountPaise(
    input.expectedTotalAmount
  );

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

  /// Validate requested medium against course mediums/language
  const allowedMediums = (
    course.mediums && course.mediums.length > 0
      ? course.mediums
      : [course.language]
  )
    .filter((m): m is string => typeof m === "string" && Boolean(m.trim()))
    .map((m) => m.trim());
  const matchedMedium = allowedMediums.find(
    (m) => m.toLowerCase() === requestedMedium.toLowerCase()
  );
  if (!matchedMedium) {
    throw new AppHttpError(
      400,
      `Unsupported medium '${requestedMedium}'. Allowed mediums: ${allowedMediums.join(", ")}`
    );
  }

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

  /// Server-side price calculation (NEVER trust client expectedTotalAmount)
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

  if (couponCode) {
    const coupon = await PaymentRepository.findCouponByCode(couponCode);
    if (!coupon || !coupon.isActive) {
      throw new AppHttpError(400, "Invalid or inactive coupon code");
    }
    if (coupon.courseId && coupon.courseId !== course.id) {
      throw new AppHttpError(
        400,
        "This coupon is not valid for the selected course"
      );
    }
    if (coupon.startsAt && coupon.startsAt > now) {
      throw new AppHttpError(400, "This coupon is not active yet");
    }
    if (coupon.expiresAt && coupon.expiresAt <= now) {
      throw new AppHttpError(400, "This coupon has expired");
    }
    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
      throw new AppHttpError(400, "This coupon has reached its usage limit");
    }
    const minOrderAmountPaise = Math.max(
      0,
      Math.floor(Number(coupon.minOrderAmountPaise) || 0)
    );
    if (courseSellingPaise < minOrderAmountPaise) {
      throw new AppHttpError(
        400,
        `Minimum order amount of INR ${paiseToInr(minOrderAmountPaise)} required for this coupon`
      );
    }

    if (
      !Number.isFinite(coupon.discountValue) ||
      coupon.discountValue <= 0
    ) {
      throw new AppHttpError(400, "Invalid coupon configuration");
    }

    if (coupon.discountType === "PERCENTAGE") {
      const percentage = Math.min(100, coupon.discountValue);
      couponDiscountPaise = Math.floor(
        (courseSellingPaise * percentage) / 100
      );
      if (
        coupon.maxDiscountPaise !== null &&
        coupon.maxDiscountPaise !== undefined &&
        Number.isFinite(coupon.maxDiscountPaise) &&
        coupon.maxDiscountPaise >= 0 &&
        couponDiscountPaise > coupon.maxDiscountPaise
      ) {
        couponDiscountPaise = Math.floor(coupon.maxDiscountPaise);
      }
    } else {
      couponDiscountPaise = Math.floor(coupon.discountValue);
    }

    couponDiscountPaise = Math.min(
      courseSellingPaise,
      Math.max(0, couponDiscountPaise)
    );
    appliedCouponId = coupon.id;
    appliedCouponCode = coupon.code;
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
    expectedTotalAmountPaise,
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

  /// Paid course with client verification payload submitted directly.
  /// Gateway verifies signature AND that the gateway order belongs to this local order.
  if (input.paymentVerification) {
    const providerOrderId = normalizePaymentText(
      input.paymentVerification.providerOrderId,
      "providerOrderId",
      128
    );
    const providerPaymentId = normalizePaymentText(
      input.paymentVerification.providerPaymentId,
      "providerPaymentId",
      128
    );
    const providerSignature = normalizePaymentText(
      input.paymentVerification.providerSignature,
      "providerSignature",
      255
    );

    const verification = await gateway.verifyPayment({
      orderNumber: order.orderNumber,
      expectedAmountPaise: order.finalAmountPaise,
      expectedCurrency: order.currency,
      expectedCourseId: course.id,
      expectedUserId: userRecord.id,
      providerOrderId: providerOrderId ?? undefined,
      providerPaymentId: providerPaymentId ?? undefined,
      providerSignature: providerSignature ?? undefined,
    });

    if (verification.verified && verification.status === "SUCCESS") {
      const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
        orderId: order.id,
        receiptNumber: generateReceiptNumber(),
        provider: gateway.name,
        providerOrderId: providerOrderId ?? null,
        providerPaymentId: verification.providerPaymentId ?? null,
        providerSignature: verification.providerSignature ?? null,
        gatewayResponse: verification.gatewayResponse,
      });

      return {
        statusCode: 201,
        message: "Payment verified and course enrolled successfully",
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

    if (verification.status === "FAILED") {
      const failedOrder =
        (await PaymentRepository.markOrderFailed(
          order.id,
          verification.failureReason ?? "Payment verification failed",
          verification.gatewayResponse,
          verification.providerPaymentId,
          verification.providerSignature
        )) ?? order;

      return {
        statusCode: 402,
        message: failedOrder.failureReason ?? "Payment failed",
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

    const pendingOrder =
      (await PaymentRepository.markOrderPendingWithDetails(
        order.id,
        verification.failureReason,
        verification.gatewayResponse,
        verification.providerPaymentId,
        verification.providerSignature
      )) ?? order;

    return {
      statusCode: 202,
      message: pendingOrder.failureReason ?? "Payment is pending verification",
      data: {
        enrollmentActivated: false,
        requiresPaymentConfirmation: true,
        order: formatOrderReceipt(pendingOrder),
        receipt: null,
        enrollment: null,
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
      ? "Payment order created. Complete and verify payment to activate enrollment."
      : "Order created in PENDING state. Configure payment gateway credentials to verify and complete payment.",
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
  const providerPaymentId = normalizePaymentText(
    input.providerPaymentId,
    "providerPaymentId",
    128
  );
  const providerSignature = normalizePaymentText(
    input.providerSignature,
    "providerSignature",
    255
  );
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
  const providerOrderId = order.providerOrderId ?? requestedProviderOrderId;

  if (order.status === "SUCCESS") {
    const existingEnrollment = await PaymentRepository.findActiveEnrollment(
      userRecord.id,
      order.courseId
    );
    return {
      statusCode: 200,
      message: "Payment already verified and enrollment is active",
      data: {
        enrollmentActivated: true,
        order: formatOrderReceipt(order),
        receipt: formatOrderReceipt(order),
        enrollment: existingEnrollment,
      },
    };
  }

  const gateway = getPaymentGatewayProvider();
  const verification = await gateway.verifyPayment({
    orderNumber: order.orderNumber,
    expectedAmountPaise: order.finalAmountPaise,
    expectedCurrency: order.currency,
    expectedCourseId: order.courseId,
    expectedUserId: order.userId,
    providerOrderId: providerOrderId ?? undefined,
    providerPaymentId: providerPaymentId ?? undefined,
    providerSignature: providerSignature ?? undefined,
  });

  if (verification.verified && verification.status === "SUCCESS") {
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: order.id,
      receiptNumber: generateReceiptNumber(),
      provider: gateway.name,
      providerOrderId: providerOrderId ?? null,
      providerPaymentId: verification.providerPaymentId ?? null,
      providerSignature: verification.providerSignature ?? null,
      gatewayResponse: verification.gatewayResponse,
    });

    return {
      statusCode: 200,
      message: "Payment verified and course enrolled successfully",
      data: {
        enrollmentActivated: true,
        order: formatOrderReceipt(finalized.order),
        receipt: formatOrderReceipt(finalized.order),
        enrollment: finalized.enrollment,
      },
    };
  }

  if (verification.status === "FAILED") {
    const failedOrder =
      (await PaymentRepository.markOrderFailed(
        order.id,
        verification.failureReason ?? "Payment failed",
        verification.gatewayResponse,
        verification.providerPaymentId,
        verification.providerSignature
      )) ?? order;

    return {
      statusCode: 402,
      message: failedOrder.failureReason ?? "Payment failed",
      data: {
        enrollmentActivated: false,
        order: formatOrderReceipt(failedOrder),
        receipt: null,
        enrollment: null,
      },
    };
  }

  const pendingOrder =
    (await PaymentRepository.markOrderPendingWithDetails(
      order.id,
      verification.failureReason,
      verification.gatewayResponse,
      verification.providerPaymentId,
      verification.providerSignature
    )) ?? order;

  return {
    statusCode: 202,
    message: pendingOrder.failureReason ?? "Payment is pending verification",
    data: {
      enrollmentActivated: false,
      order: formatOrderReceipt(pendingOrder),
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

const webhookIdToString = (value: unknown): string => {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
};

const webhookAmountToPaise = (value: unknown): number | null => {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(num)) return null;
  const paise = Math.round(num * 100);
  return Number.isSafeInteger(paise) && paise >= 0 ? paise : null;
};

const WEBHOOK_SUCCESS_EVENTS = new Set([
  "PAYMENT_SUCCESS_WEBHOOK",
  "PAYMENT_SUCCESS",
]);

const WEBHOOK_FAILED_EVENTS = new Set([
  "PAYMENT_FAILED_WEBHOOK",
  "PAYMENT_FAILED",
  "PAYMENT_USER_DROPPED_WEBHOOK",
  "PAYMENT_USER_DROPPED",
]);

export const handlePaymentWebhookService = async (
  rawBody: string,
  signature: string,
  timestamp = ""
) => {
  const gateway = getPaymentGatewayProvider();
  if (
    typeof rawBody !== "string" ||
    rawBody.length === 0 ||
    rawBody.length > MAX_TEXT_LENGTH ||
    typeof signature !== "string" ||
    typeof timestamp !== "string" ||
    !gateway.verifyWebhookSignature(rawBody, signature, timestamp)
  ) {
    throw new AppHttpError(401, "Invalid webhook signature");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new AppHttpError(400, "Invalid webhook payload");
  }

  const root = asRecord(parsed);
  const event =
    typeof root.type === "string" ? root.type.trim().toUpperCase() : "";
  const data = asRecord(root.data);
  const orderData = asRecord(data.order);
  const payment = asRecord(data.payment);

  const providerOrderId =
    webhookIdToString(orderData.order_id) ||
    webhookIdToString(payment.order_id);
  if (!providerOrderId) {
    return { handled: false, reason: "No provider order_id in webhook payload" };
  }

  const order = await PaymentRepository.findOrderByProviderOrderId(
    providerOrderId
  );
  if (!order) {
    return { handled: false, reason: "Order not found" };
  }

  const paymentOrderId = webhookIdToString(payment.order_id);
  const orderAmountPaise = webhookAmountToPaise(orderData.order_amount);
  const orderCurrency =
    typeof orderData.order_currency === "string"
      ? orderData.order_currency.trim().toUpperCase()
      : "";
  const orderTags = asRecord(orderData.order_tags);

  const orderMatches =
    providerOrderId === order.providerOrderId &&
    orderAmountPaise === order.finalAmountPaise &&
    orderCurrency === order.currency.toUpperCase() &&
    (!paymentOrderId || paymentOrderId === providerOrderId) &&
    (orderTags.order_number === undefined ||
      orderTags.order_number === order.orderNumber) &&
    (orderTags.course_id === undefined ||
      orderTags.course_id === order.courseId) &&
    (orderTags.user_id === undefined || orderTags.user_id === order.userId);

  if (!orderMatches) {
    return { handled: false, reason: "Payment order mismatch" };
  }

  if (WEBHOOK_SUCCESS_EVENTS.has(event)) {
    const paymentStatus =
      typeof payment.payment_status === "string"
        ? payment.payment_status.trim().toUpperCase()
        : "";
    const paymentAmountPaise = webhookAmountToPaise(payment.payment_amount);
    const paymentCurrency =
      typeof payment.payment_currency === "string"
        ? payment.payment_currency.trim().toUpperCase()
        : "";
    const paymentId = webhookIdToString(payment.cf_payment_id);
    const isCaptured = payment.is_captured !== false;

    if (
      paymentStatus !== "SUCCESS" ||
      paymentAmountPaise !== order.finalAmountPaise ||
      paymentCurrency !== order.currency.toUpperCase() ||
      !paymentId ||
      !isCaptured
    ) {
      return {
        handled: false,
        reason: "Payment amount, currency or status mismatch",
      };
    }

    await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: order.id,
      receiptNumber: generateReceiptNumber(),
      provider: gateway.name,
      providerOrderId,
      providerPaymentId: paymentId,
      gatewayResponse: root,
    });
    return { handled: true, status: "SUCCESS", orderNumber: order.orderNumber };
  }

  if (WEBHOOK_FAILED_EVENTS.has(event)) {
    const paymentStatus =
      typeof payment.payment_status === "string"
        ? payment.payment_status.trim().toUpperCase()
        : "";
    if (paymentStatus === "SUCCESS") {
      return { handled: false, reason: "Payment status mismatch" };
    }

    if (order.status !== "SUCCESS") {
      const paymentId = webhookIdToString(payment.cf_payment_id) || undefined;
      const errorDetails = asRecord(payment.error_details);
      const rawReason =
        (typeof payment.payment_message === "string" &&
          payment.payment_message.trim()) ||
        (typeof errorDetails.error_description === "string" &&
          errorDetails.error_description.trim()) ||
        "Payment failed via webhook";
      await PaymentRepository.markOrderFailed(
        order.id,
        rawReason,
        root,
        paymentId
      );
    }
    return { handled: true, status: "FAILED", orderNumber: order.orderNumber };
  }

  return { handled: false, reason: `Ignored event ${event || "unknown"}` };
};
