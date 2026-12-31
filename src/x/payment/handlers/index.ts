/**
 * PRODUCTION WEBHOOK REQUIREMENTS
 * - Expose the API over public HTTPS at /api/v1/payment/webhook/:provider and
 *   configure that exact URL in the provider dashboard (Cashfree/Razorpay).
 * - Reverse proxy/CDN must preserve the exact raw body bytes and forward
 *   x-webhook-signature + x-webhook-timestamp (Cashfree) or
 *   x-razorpay-signature (Razorpay); otherwise signature verification returns 401.
 * - Gateway secrets live only in env (see paymentGateway.ts header). Never add
 *   a user-auth requirement to this route: providers call it server-to-server.
 * - Cashfree uses hosted checkout: frontend redirects the browser to the
 *   returned checkoutUrl; no frontend gateway SDK/secret is needed. Configure
 *   CASHFREE_RETURN_URL so Cashfree redirects back to the frontend result page.
 * - Keep body limits and provider signature/replay checks enabled; use edge
 *   rate limiting/WAF for public endpoints in production.
 */
import { Elysia } from "elysia";
import { loadConfig, logger } from "../../../libs";
import { authMiddleware } from "../../../middlewares/authMiddleware";
import {
  AppHttpError,
  formatRouteError,
} from "../../course/helpers";
import {
  createEnrollmentPurchaseService,
  getPaymentOrderStatusService,
  handlePaymentWebhookService,
  validateCouponService,
  verifyCoursePaymentService,
} from "../services";
import {
  paymentModelType,
  type PurchaseCourseBody,
  type ValidateCouponBody,
  type VerifyCoursePaymentBody,
} from "../types";
import { isSupportedPaymentProvider } from "../services/paymentGateway";

const config = await loadConfig("payment");
const tag = !config.service.enabled ? "Payment Module" : "Payment";

const MAX_WEBHOOK_BODY_BYTES = 10_000;

const readLimitedRawBody = async (
  request: Request,
  maxBytes: number
): Promise<string> => {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (
      !Number.isFinite(contentLength) ||
      contentLength < 0 ||
      contentLength > maxBytes
    ) {
      throw new AppHttpError(413, "Webhook payload too large");
    }
  }

  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new AppHttpError(413, "Webhook payload too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: true }).decode(combined);
};

const protectedPaymentRoutes = new Elysia()
  .use(paymentModelType)
  .use(authMiddleware)
  .post(
    "/coupons/validate",
    async ({ body, user, set }) => {
      const payload = body as ValidateCouponBody;
      const data = await validateCouponService(user, {
        courseId: payload.courseId,
        couponCode: payload.couponCode,
      });
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Coupon is valid",
        data,
      };
    },
    {
      body: "payment.coupon.validate.body",
      detail: {
        tags: [tag],
        summary: "Validate a coupon for a course",
        description:
          "Checks whether the coupon exists, is active, applies to the selected course, has not expired or reached its usage limit, meets the minimum order amount, and returns the calculated discount and final course price. Does not mark the coupon as used.",
      },
    }
  )
  .post(
    "/purchase",
    async ({ body, user, set }) => {
      const payload = body as PurchaseCourseBody;
      const result = await createEnrollmentPurchaseService(user, {
        courseId: payload.courseId,
        paymentMethod: payload.paymentMethod,
        couponCode: payload.couponCode,
      });
      set.status = result.statusCode;
      return {
        success: result.statusCode >= 200 && result.statusCode < 400,
        code: result.statusCode,
        msg: result.message,
        data: result.data,
      };
    },
    {
      body: "payment.purchase.body",
      detail: {
        tags: [tag],
        summary: "Purchase a course",
        description:
          "Creates a payment order for a course using server-side pricing and the course's default medium. Body accepts only courseId, paymentMethod and optional couponCode. Free or fully discounted purchases enroll immediately; paid orders return gateway checkout details (Cashfree hosted checkoutUrl for browser redirect) and activate enrollment only after a signed gateway webhook is verified.",
      },
    }
  )
  .post(
    "/verify",
    async ({ body, user, set }) => {
      const payload = body as VerifyCoursePaymentBody;
      const result = await verifyCoursePaymentService(user, {
        orderNumber: payload.orderNumber,
        providerOrderId: payload.providerOrderId,
      });
      set.status = result.statusCode;
      return {
        success: result.statusCode >= 200 && result.statusCode < 400,
        code: result.statusCode,
        msg: result.message,
        data: result.data,
      };
    },
    {
      body: "payment.verify.body",
      detail: {
        tags: [tag],
        summary: "Check a course payment status",
        description:
          "Reports the webhook-confirmed state of the authenticated user's payment order. Paid enrollment activation happens only through signed Cashfree/Razorpay webhooks, so this endpoint is read-only and never calls the gateway.",
      },
    }
  )
  .get(
    "/orders/:orderNumber/status",
    async ({ params, user, set }) => {
      const { orderNumber } = params as { orderNumber: string };
      const data = await getPaymentOrderStatusService(user, orderNumber);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Payment order status retrieved successfully",
        data,
      };
    },
    {
      params: "payment.orderStatus.params",
      detail: {
        tags: [tag],
        summary: "Get payment order status",
        description:
          "Returns payment order status, receipt details and enrollment state for the authenticated user's order.",
      },
    }
  );

const xPaymentHandlers = new Elysia({
  prefix: "/payment",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Payment request failed")
  )
  .use(paymentModelType)
  .post(
    "/webhook/:provider",
    async ({ params, request, set }) => {
      const providerName = (
        (params as { provider?: string }).provider ?? ""
      )
        .trim()
        .toLowerCase();
      if (!isSupportedPaymentProvider(providerName)) {
        throw new AppHttpError(404, "Unsupported payment provider");
      }

      let rawBody: string;
      try {
        rawBody = await readLimitedRawBody(
          request,
          MAX_WEBHOOK_BODY_BYTES
        );
      } catch (error) {
        if (error instanceof AppHttpError) throw error;
        throw new AppHttpError(400, "Invalid webhook payload");
      }

      const signature =
        providerName === "razorpay"
          ? request.headers.get("x-razorpay-signature") ?? ""
          : request.headers.get("x-webhook-signature") ?? "";
      const timestamp =
        providerName === "cashfree"
          ? request.headers.get("x-webhook-timestamp") ?? ""
          : "";
      const data = await handlePaymentWebhookService(
        providerName,
        rawBody,
        signature,
        timestamp
      );
      logger.info("Payment webhook processed", {
        provider: providerName,
        handled: data.handled,
        status: "status" in data ? data.status : undefined,
        orderNumber: "orderNumber" in data ? data.orderNumber : undefined,
        reason: "reason" in data ? data.reason : undefined,
      });
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Payment webhook processed",
        data,
      };
    },
    {
      parse: "none",
      detail: {
        tags: [tag],
        summary: "Payment gateway webhook",
        description:
          "Receives signed provider webhooks at /payment/webhook/cashfree and /payment/webhook/razorpay. The raw request body is verified against x-webhook-signature + x-webhook-timestamp (Cashfree, including replay freshness) or x-razorpay-signature (Razorpay) before idempotently finalizing or failing the matching course purchase order.",
      },
    }
  )
  .use(protectedPaymentRoutes);

export default xPaymentHandlers;
