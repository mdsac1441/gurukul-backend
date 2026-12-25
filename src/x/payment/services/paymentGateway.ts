/**
 * PAYMENT GATEWAY ENV CONFIGURATION
 *
 * Local / sandbox (.env):
 *   NODE_ENV=development
 *   PAYMENT_PROVIDER=cashfree             # cashfree | razorpay | auto
 *   CASHFREE_ENV=sandbox
 *   CASHFREE_CLIENT_ID=<sandbox client id>
 *   CASHFREE_CLIENT_SECRET=<sandbox client secret>
 *   CASHFREE_WEBHOOK_SECRET=              # leave empty; falls back to CASHFREE_CLIENT_SECRET
 *   CASHFREE_RETURN_URL=http://localhost:3000/payment/result?order_id={order_id}
 *                                         # frontend result page Cashfree sends the user back to
 *
 * Production checklist (set via process env / secret manager; never commit):
 *   NODE_ENV=production
 *   PAYMENT_PROVIDER=cashfree             # or razorpay; set explicitly when both are configured
 *
 *   Cashfree live:
 *   CASHFREE_ENV=production
 *   CASHFREE_CLIENT_ID=<live client id>
 *   CASHFREE_CLIENT_SECRET=<live client secret>
 *   CASHFREE_WEBHOOK_SECRET=              # keep empty unless Cashfree signs webhooks with a different secret
 *   CASHFREE_API_VERSION=2023-08-01
 *   CASHFREE_WEBHOOK_TOLERANCE_SECONDS=300
 *   CASHFREE_RETURN_URL=https://<frontend-domain>/payment/result?order_id={order_id}
 *                                         # required for redirect-back UX; public HTTPS frontend URL
 *   # Legacy aliases CASHFREE_APP_ID / CASHFREE_SECRET_KEY are also accepted.
 *
 *   Razorpay live:
 *   RAZORPAY_KEY_ID=<live key id>
 *   RAZORPAY_KEY_SECRET=<live key secret>
 *   RAZORPAY_WEBHOOK_SECRET=<required: exact secret from Razorpay Dashboard -> Webhooks>
 *   # Optional: RAZORPAY_API_BASE (defaults to https://api.razorpay.com/v1)
 *
 * Cashfree checkout flow (hosted checkout, no browser SDK):
 *   - Backend returns checkoutPayload.checkoutUrl
 *       sandbox:    https://payments-test.cashfree.com/order/#<paymentSessionId>
 *       production: https://payments.cashfree.com/order/#<paymentSessionId>
 *   - Frontend redirects the browser to checkoutUrl. Cashfree redirects back to
 *     CASHFREE_RETURN_URL (order_id query param added when placeholder is absent).
 *   - Never trust the browser redirect for activation: the frontend polls
 *     /api/v1/payment/orders/:orderNumber/status and enrollment activates only
 *     after the signed webhook is processed.
 *
 * Provider dashboard webhook URLs (public HTTPS; no localhost/ngrok in production):
 *   Cashfree: https://<api-domain>/api/v1/payment/webhook/cashfree
 *   Razorpay: https://<api-domain>/api/v1/payment/webhook/razorpay
 * Cashfree dashboard: use webhook API version 2022-09-01 and enable
 *   PAYMENT_SUCCESS_WEBHOOK + PAYMENT_FAILED_WEBHOOK.
 * Razorpay dashboard: enable payment.captured, order.paid and payment.failed.
 */
import { createHmac } from "node:crypto";
import { timingSafeCompare } from "../../../libs/timingSafeCompare";

const GATEWAY_TIMEOUT_MS = 10_000;
const CASHFREE_PROD_API_BASE = "https://api.cashfree.com/pg";
const CASHFREE_SANDBOX_API_BASE = "https://sandbox.cashfree.com/pg";
const CASHFREE_PROD_CHECKOUT_BASE = "https://payments.cashfree.com/order/#";
const CASHFREE_SANDBOX_CHECKOUT_BASE = "https://payments-test.cashfree.com/order/#";
const CASHFREE_RETURN_URL_MAX_LENGTH = 250;
const DEFAULT_CASHFREE_API_VERSION = "2023-08-01";
const RAZORPAY_DEFAULT_API_BASE = "https://api.razorpay.com/v1";
const DEFAULT_CASHFREE_WEBHOOK_TOLERANCE_SECONDS = 300;
const MAX_REASON_LENGTH = 500;
const MAX_CASHFREE_TAGS = 10;
const MAX_RAZORPAY_TAGS = 15;

export const SUPPORTED_PAYMENT_METHODS = [
  "upi_gpay",
  "upi_phonepe",
  "card",
  "netbanking",
  "wallet",
] as const;

export type SupportedPaymentMethod =
  (typeof SUPPORTED_PAYMENT_METHODS)[number];

export const isSupportedPaymentMethod = (
  value: unknown
): value is SupportedPaymentMethod =>
  typeof value === "string" &&
  (SUPPORTED_PAYMENT_METHODS as readonly string[]).includes(value);

const CASHFREE_PAYMENT_METHODS: Record<
  SupportedPaymentMethod,
  string | undefined
> = {
  upi_gpay: "upi",
  upi_phonepe: "upi",
  card: "cc,dc",
  netbanking: "nb",
  wallet: undefined,
};

export interface CreateGatewayOrderInput {
  orderNumber: string;
  amountPaise: number;
  currency: string;
  paymentMethod: SupportedPaymentMethod;
  courseId: string;
  userId: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  notes?: Record<string, string>;
}

export interface CreateGatewayOrderResult {
  configured: boolean;
  provider: string;
  status: "PENDING" | "FAILED";
  providerOrderId: string | null;
  checkoutPayload: Record<string, unknown> | null;
  failureReason?: string;
  gatewayResponse?: Record<string, unknown>;
}

export interface VerifyGatewayPaymentInput {
  orderNumber: string;
  expectedAmountPaise: number;
  expectedCurrency: string;
  expectedCourseId?: string;
  expectedUserId?: string;
  providerOrderId?: string;
  providerPaymentId?: string;
  providerSignature?: string;
}

export interface VerifyGatewayPaymentResult {
  verified: boolean;
  status: "SUCCESS" | "PENDING" | "FAILED";
  providerPaymentId?: string;
  providerSignature?: string;
  failureReason?: string;
  gatewayResponse?: Record<string, unknown>;
}

export interface PaymentWebhookEvent {
  kind: "SUCCESS" | "FAILED" | "IGNORED";
  providerOrderId?: string;
  providerPaymentId?: string;
  amountPaise?: number | null;
  currency?: string;
  orderNumber?: string;
  courseId?: string;
  userId?: string;
  failureReason?: string;
  reason?: string;
  payload: Record<string, unknown>;
}

export interface IPaymentGatewayProvider {
  readonly name: string;
  isConfigured(): boolean;
  createOrder(input: CreateGatewayOrderInput): Promise<CreateGatewayOrderResult>;
  verifyPayment(
    input: VerifyGatewayPaymentInput
  ): Promise<VerifyGatewayPaymentResult>;
  verifyWebhookSignature(
    rawBody: string,
    signature: string,
    timestamp?: string
  ): boolean;
  parseWebhook(root: Record<string, unknown>): PaymentWebhookEvent;
}

const safeJsonObject = async (
  response: Response
): Promise<Record<string, unknown>> => {
  try {
    const parsed: unknown = await response.json();
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

const safeJsonArray = async (
  response: Response
): Promise<Record<string, unknown>[]> => {
  try {
    const parsed: unknown = await response.json();
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item)
    );
  } catch {
    return [];
  }
};

const safeReason = (reason: string): string =>
  reason.trim().slice(0, MAX_REASON_LENGTH) || "Payment gateway error";

const asRecord = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
};

const paiseToAmount = (paise: number): number => Math.round(paise) / 100;

const directPaise = (value: unknown): number | null => {
  const num =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  if (!Number.isFinite(num)) return null;
  const paise = Math.round(num);
  return Number.isSafeInteger(paise) && paise >= 0 ? paise : null;
};

const resolveRazorpayApiBaseUrl = (): string => {
  const configured = (process.env.RAZORPAY_API_BASE || "").trim();
  return (configured || RAZORPAY_DEFAULT_API_BASE).replace(/\/+$/, "");
};

const amountToPaise = (value: unknown): number | null => {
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

const idToString = (value: unknown): string | null => {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
};

const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
};

const normalizeCustomerId = (value: string): string => {
  const cleaned = value.replace(/[^A-Za-z0-9]/g, "").slice(0, 50);
  return cleaned.length >= 3 ? cleaned : "guestcustomer";
};

const normalizeCustomerPhone = (phone?: string): string => {
  const raw = (phone ?? "").trim();
  if (!raw) return "9999999999";

  if (raw.startsWith("+")) {
    const digits = raw.slice(1).replace(/\D/g, "");
    return digits.length >= 8 ? `+${digits}` : "9999999999";
  }

  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (digits.length === 10) return digits;
  if (digits.length > 10) return `+${digits}`;
  return "9999999999";
};

const normalizeCustomerEmail = (email?: string): string | null => {
  const normalized = (email ?? "").trim();
  if (
    normalized.length < 3 ||
    normalized.length > 100 ||
    !normalized.includes("@")
  ) {
    return null;
  }
  return normalized;
};

const normalizeCustomerName = (name?: string): string | null => {
  const normalized = (name ?? "").trim();
  if (normalized.length < 3 || normalized.length > 100) return null;
  return normalized;
};

const resolveCashfreeApiBaseUrl = (): string => {
  const env = (
    process.env.CASHFREE_ENV ||
    (process.env.NODE_ENV === "production" ? "production" : "sandbox")
  )
    .trim()
    .toLowerCase();
  return ["production", "prod", "live"].includes(env)
    ? CASHFREE_PROD_API_BASE
    : CASHFREE_SANDBOX_API_BASE;
};

/// Build the hosted-checkout return URL from CASHFREE_RETURN_URL.
/// Supports the `{order_id}` placeholder; if absent, appends `order_id`.
/// Returns `url: null` only when a configured value is invalid so checkout
/// fails with a clear configuration error instead of silently dropping it.
const resolveCashfreeReturnUrl = (
  orderNumber: string
): { url: string | null; error?: string } => {
  const configured = (process.env.CASHFREE_RETURN_URL || "").trim();
  if (!configured) return { url: null };

  const hasPlaceholder = configured.includes("{order_id}");
  const candidate = hasPlaceholder
    ? configured.split("{order_id}").join(orderNumber)
    : configured;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { url: null, error: "CASHFREE_RETURN_URL must be a valid URL" };
  }

  const isProduction = process.env.NODE_ENV === "production";
  const protocolAllowed =
    parsed.protocol === "https:" ||
    (parsed.protocol === "http:" && !isProduction);
  if (!protocolAllowed) {
    return {
      url: null,
      error: "CASHFREE_RETURN_URL must use https in production",
    };
  }
  if (parsed.username || parsed.password) {
    return {
      url: null,
      error: "CASHFREE_RETURN_URL must not contain credentials",
    };
  }

  if (!hasPlaceholder) {
    parsed.searchParams.set("order_id", orderNumber);
  }

  const finalUrl = parsed.toString();
  if (finalUrl.length > CASHFREE_RETURN_URL_MAX_LENGTH) {
    return {
      url: null,
      error: `CASHFREE_RETURN_URL must be at most ${CASHFREE_RETURN_URL_MAX_LENGTH} characters`,
    };
  }
  return { url: finalUrl };
};

const FAILED_STATUSES = new Set([
  "FAILED",
  "USER_DROPPED",
  "CANCELLED",
  "VOID",
]);

/// Cashfree sends `x-webhook-timestamp` as Unix milliseconds (some SDK/sample
/// versions use Unix seconds). Normalize both; reject anything unparseable.
const parseCashfreeWebhookTimestampMs = (value: string): number | null => {
  const normalized = value.trim();
  if (!/^\d{10,16}$/.test(normalized)) return null;
  const numeric = Number(normalized);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) return null;
  return normalized.length <= 10 ? numeric * 1000 : numeric;
};

const resolveCashfreeWebhookToleranceMs = (): number => {
  const raw = (process.env.CASHFREE_WEBHOOK_TOLERANCE_SECONDS ?? "").trim();
  if (!raw) {
    return DEFAULT_CASHFREE_WEBHOOK_TOLERANCE_SECONDS * 1000;
  }
  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return DEFAULT_CASHFREE_WEBHOOK_TOLERANCE_SECONDS * 1000;
  }
  return Math.floor(seconds * 1000);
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

const PAYMENT_STATUS_REASON: Record<string, string> = {
  NOT_ATTEMPTED: "Payment was not attempted",
  FAILED: "Payment failed at gateway",
  USER_DROPPED: "Payment was dropped by the user",
  CANCELLED: "Payment was cancelled",
  VOID: "Payment was voided",
  PENDING: "Payment is currently pending",
};

const extractReasonFromPayload = (
  payload: Record<string, unknown>,
  fallback: string
): string => {
  const errorDetails = asRecord(payload.error_details);
  const directMessage =
    typeof payload.payment_message === "string"
      ? payload.payment_message
      : "";
  const nestedDescription =
    typeof errorDetails.error_description === "string"
      ? errorDetails.error_description
      : "";
  const nestedReason =
    typeof errorDetails.error_reason === "string"
      ? errorDetails.error_reason
      : "";
  const reason = directMessage || nestedDescription || nestedReason;
  return safeReason(reason || fallback);
};

export class CashfreePaymentGateway implements IPaymentGatewayProvider {
  readonly name = "cashfree";

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly webhookSecret: string;
  private readonly apiVersion: string;
  private readonly apiBaseUrl: string;

  constructor(
    clientId = process.env.CASHFREE_CLIENT_ID ||
      process.env.CASHFREE_APP_ID ||
      "",
    clientSecret = process.env.CASHFREE_CLIENT_SECRET ||
      process.env.CASHFREE_SECRET_KEY ||
      "",
    webhookSecret = process.env.CASHFREE_WEBHOOK_SECRET || "",
    apiVersion = process.env.CASHFREE_API_VERSION || DEFAULT_CASHFREE_API_VERSION,
    apiBaseUrl = resolveCashfreeApiBaseUrl()
  ) {
    this.clientId = clientId.trim();
    this.clientSecret = clientSecret.trim();
    this.webhookSecret = webhookSecret.trim() || this.clientSecret;
    this.apiVersion = apiVersion.trim() || DEFAULT_CASHFREE_API_VERSION;
    this.apiBaseUrl = apiBaseUrl.trim().replace(/\/+$/, "");
  }

  isConfigured(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  private getApiHeaders(includeContentType = false): Record<string, string> {
    return {
      "x-client-id": this.clientId,
      "x-client-secret": this.clientSecret,
      "x-api-version": this.apiVersion,
      Accept: "application/json",
      ...(includeContentType ? { "Content-Type": "application/json" } : {}),
    };
  }

  private extractFailureReason(
    data: Record<string, unknown>,
    fallback: string
  ): string {
    const message = typeof data.message === "string" ? data.message : "";
    if (message.trim()) return message;
    const errorObject = asRecord(data.error);
    const description =
      typeof errorObject.description === "string"
        ? errorObject.description
        : typeof errorObject.message === "string"
          ? errorObject.message
          : "";
    return description.trim() || fallback;
  }

  async createOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: "Cashfree credentials are not configured",
      };
    }

    const returnUrlResult = resolveCashfreeReturnUrl(input.orderNumber);
    if (returnUrlResult.error) {
      return {
        configured: true,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: returnUrlResult.error,
      };
    }

    const customerDetails: Record<string, string> = {
      customer_id: normalizeCustomerId(input.customerId ?? input.userId),
      customer_phone: normalizeCustomerPhone(input.customerPhone),
    };
    const customerEmail = normalizeCustomerEmail(input.customerEmail);
    if (customerEmail) customerDetails.customer_email = customerEmail;
    const customerName = normalizeCustomerName(input.customerName);
    if (customerName) customerDetails.customer_name = customerName;

    const orderTags: Record<string, string> = {};
    for (const [key, value] of Object.entries(input.notes ?? {})) {
      if (Object.keys(orderTags).length >= MAX_CASHFREE_TAGS - 4) break;
      const cleanKey = key.trim().slice(0, 64);
      const cleanValue = String(value ?? "").trim().slice(0, 255);
      if (cleanKey && cleanValue) orderTags[cleanKey] = cleanValue;
    }
    orderTags.order_number = input.orderNumber;
    orderTags.course_id = input.courseId;
    orderTags.user_id = input.userId;
    orderTags.payment_method = input.paymentMethod;

    const paymentMethods = CASHFREE_PAYMENT_METHODS[input.paymentMethod];
    const orderMeta: Record<string, string> = {};
    if (paymentMethods) orderMeta.payment_methods = paymentMethods;
    if (returnUrlResult.url) orderMeta.return_url = returnUrlResult.url;

    try {
      const response = await fetch(`${this.apiBaseUrl}/orders`, {
        method: "POST",
        headers: this.getApiHeaders(true),
        body: JSON.stringify({
          order_id: input.orderNumber,
          order_amount: paiseToAmount(input.amountPaise),
          order_currency: input.currency.toUpperCase(),
          customer_details: customerDetails,
          order_tags: orderTags,
          ...(Object.keys(orderMeta).length > 0
            ? { order_meta: orderMeta }
            : {}),
        }),
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      });

      const data = await safeJsonObject(response);
      const returnedOrderId =
        typeof data.order_id === "string" ? data.order_id.trim() : "";
      const paymentSessionId =
        typeof data.payment_session_id === "string"
          ? data.payment_session_id.trim()
          : "";

      if (
        !response.ok ||
        !returnedOrderId ||
        returnedOrderId !== input.orderNumber ||
        !paymentSessionId
      ) {
        return {
          configured: true,
          provider: this.name,
          status: "FAILED",
          providerOrderId: null,
          checkoutPayload: null,
          failureReason: safeReason(
            this.extractFailureReason(
              data,
              "Failed to initialize payment order with gateway"
            )
          ),
          gatewayResponse: data,
        };
      }

      const checkoutBaseUrl =
        this.apiBaseUrl === CASHFREE_PROD_API_BASE
          ? CASHFREE_PROD_CHECKOUT_BASE
          : CASHFREE_SANDBOX_CHECKOUT_BASE;
      const checkoutUrl = `${checkoutBaseUrl}${encodeURIComponent(
        paymentSessionId
      )}`;

      return {
        configured: true,
        provider: this.name,
        status: "PENDING",
        providerOrderId: returnedOrderId,
        checkoutPayload: {
          provider: this.name,
          orderId: returnedOrderId,
          orderNumber: input.orderNumber,
          providerOrderId: returnedOrderId,
          cfOrderId: idToString(data.cf_order_id),
          paymentSessionId,
          checkoutUrl,
          returnUrl: returnUrlResult.url,
          amountPaise: input.amountPaise,
          amount: paiseToAmount(input.amountPaise),
          currency: input.currency.toUpperCase(),
          preferredMethod: input.paymentMethod,
          orderStatus:
            typeof data.order_status === "string"
              ? data.order_status
              : "ACTIVE",
        },
        gatewayResponse: data,
      };
    } catch {
      return {
        configured: true,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: "Unable to reach payment gateway",
      };
    }
  }

  async verifyPayment(
    input: VerifyGatewayPaymentInput
  ): Promise<VerifyGatewayPaymentResult> {
    if (!this.isConfigured()) {
      return {
        verified: false,
        status: "PENDING",
        failureReason: "Cashfree credentials are not configured",
      };
    }

    if (!input.orderNumber) {
      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: input.providerPaymentId,
        failureReason: "Missing order number for payment verification",
      };
    }

    /// Cashfree order_id is always the merchant order number for this backend.
    if (
      input.providerOrderId &&
      input.providerOrderId !== input.orderNumber
    ) {
      return {
        verified: false,
        status: "FAILED",
        providerPaymentId: input.providerPaymentId,
        failureReason: "Payment order does not match this purchase",
      };
    }

    const orderId = input.orderNumber;
    const expectedCurrency = input.expectedCurrency.toUpperCase();
    const timeoutSignal = () => AbortSignal.timeout(GATEWAY_TIMEOUT_MS);

    try {
      const [orderResponse, paymentsResponse] = await Promise.all([
        fetch(`${this.apiBaseUrl}/orders/${encodeURIComponent(orderId)}`, {
          method: "GET",
          headers: this.getApiHeaders(),
          signal: timeoutSignal(),
        }),
        fetch(
          `${this.apiBaseUrl}/orders/${encodeURIComponent(orderId)}/payments`,
          {
            method: "GET",
            headers: this.getApiHeaders(),
            signal: timeoutSignal(),
          }
        ),
      ]);

      const [orderData, paymentsData] = await Promise.all([
        safeJsonObject(orderResponse),
        safeJsonArray(paymentsResponse),
      ]);

      if (!orderResponse.ok || !paymentsResponse.ok) {
        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: input.providerPaymentId,
          failureReason: "Unable to verify payment status with gateway",
          gatewayResponse: { order: orderData, payments: paymentsData },
        };
      }

      const returnedOrderId =
        typeof orderData.order_id === "string"
          ? orderData.order_id.trim()
          : "";
      const orderAmountPaise = amountToPaise(orderData.order_amount);
      const orderCurrency =
        typeof orderData.order_currency === "string"
          ? orderData.order_currency.trim().toUpperCase()
          : "";
      const orderTags = asRecord(orderData.order_tags);

      const orderMatchesPurchase =
        returnedOrderId === orderId &&
        orderAmountPaise === input.expectedAmountPaise &&
        orderCurrency === expectedCurrency &&
        orderTags.order_number === input.orderNumber &&
        (!input.expectedCourseId ||
          orderTags.course_id === input.expectedCourseId) &&
        (!input.expectedUserId || orderTags.user_id === input.expectedUserId);

      if (!orderMatchesPurchase) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: input.providerPaymentId,
          failureReason: "Payment order does not match this purchase",
          gatewayResponse: { order: orderData, payments: paymentsData },
        };
      }

      const toEvaluatedPayment = (payment: Record<string, unknown>) => {
        const id = idToString(payment.cf_payment_id);
        const paymentOrderId = idToString(payment.order_id);
        const status =
          typeof payment.payment_status === "string"
            ? payment.payment_status.trim().toUpperCase()
            : "";
        return {
          raw: payment,
          id,
          orderId: paymentOrderId,
          status,
          amountPaise: amountToPaise(payment.payment_amount),
          currency:
            typeof payment.payment_currency === "string"
              ? payment.payment_currency.trim().toUpperCase()
              : "",
          captured: payment.is_captured !== false,
        };
      };

      const evaluatedPayments = paymentsData.map(toEvaluatedPayment);

      if (input.providerPaymentId) {
        const matched = evaluatedPayments.find(
          (payment) => payment.id === input.providerPaymentId
        );
        if (!matched) {
          return {
            verified: false,
            status: "PENDING",
            providerPaymentId: input.providerPaymentId,
            failureReason: "Payment not found for this order",
            gatewayResponse: { order: orderData, payments: paymentsData },
          };
        }

        if (matched.orderId !== orderId) {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: input.providerPaymentId,
            failureReason: "Payment does not belong to this order",
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (
          matched.amountPaise !== input.expectedAmountPaise ||
          matched.currency !== expectedCurrency
        ) {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: input.providerPaymentId,
            failureReason: "Payment amount or currency mismatch",
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (matched.status === "SUCCESS" && matched.captured) {
          return {
            verified: true,
            status: "SUCCESS",
            providerPaymentId: input.providerPaymentId,
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (FAILED_STATUSES.has(matched.status)) {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: input.providerPaymentId,
            failureReason: extractReasonFromPayload(
              matched.raw,
              PAYMENT_STATUS_REASON[matched.status] ??
                "Payment failed at gateway"
            ),
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: input.providerPaymentId,
          failureReason:
            matched.status === "SUCCESS" && !matched.captured
              ? "Payment is not captured yet"
              : extractReasonFromPayload(
                  matched.raw,
                  PAYMENT_STATUS_REASON[matched.status] ??
                    `Payment is currently ${matched.status || "pending"}`
                ),
          gatewayResponse: { order: orderData, payment: matched.raw },
        };
      }

      const successPayment = evaluatedPayments.find(
        (payment) =>
          Boolean(payment.id) &&
          payment.orderId === orderId &&
          payment.status === "SUCCESS" &&
          payment.captured &&
          payment.amountPaise === input.expectedAmountPaise &&
          payment.currency === expectedCurrency
      );

      if (successPayment) {
        return {
          verified: true,
          status: "SUCCESS",
          providerPaymentId: successPayment.id ?? undefined,
          gatewayResponse: { order: orderData, payment: successPayment.raw },
        };
      }

      const mismatchedSuccess = evaluatedPayments.find(
        (payment) =>
          payment.orderId === orderId &&
          payment.status === "SUCCESS" &&
          (payment.amountPaise !== input.expectedAmountPaise ||
            payment.currency !== expectedCurrency)
      );
      if (mismatchedSuccess) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: mismatchedSuccess.id ?? undefined,
          failureReason: "Payment amount or currency mismatch",
          gatewayResponse: { order: orderData, payment: mismatchedSuccess.raw },
        };
      }

      const pendingPayment = evaluatedPayments.find(
        (payment) =>
          payment.orderId === orderId &&
          (payment.status === "PENDING" ||
            payment.status === "NOT_ATTEMPTED") &&
          payment.amountPaise === input.expectedAmountPaise &&
          payment.currency === expectedCurrency
      );
      if (pendingPayment) {
        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: pendingPayment.id ?? undefined,
          failureReason: extractReasonFromPayload(
            pendingPayment.raw,
            PAYMENT_STATUS_REASON[pendingPayment.status] ??
              "Payment is currently pending"
          ),
          gatewayResponse: { order: orderData, payment: pendingPayment.raw },
        };
      }

      const failedPayment = [...evaluatedPayments]
        .reverse()
        .find(
          (payment) =>
            payment.orderId === orderId &&
            FAILED_STATUSES.has(payment.status) &&
            payment.amountPaise === input.expectedAmountPaise &&
            payment.currency === expectedCurrency
        );
      if (failedPayment) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: failedPayment.id ?? undefined,
          failureReason: extractReasonFromPayload(
            failedPayment.raw,
            PAYMENT_STATUS_REASON[failedPayment.status] ??
              "Payment failed at gateway"
          ),
          gatewayResponse: { order: orderData, payment: failedPayment.raw },
        };
      }

      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: input.providerPaymentId,
        failureReason: "No successful payment found for this order",
        gatewayResponse: { order: orderData, payments: paymentsData },
      };
    } catch {
      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: input.providerPaymentId,
        failureReason: "Unable to reach payment gateway for verification",
      };
    }
  }

  verifyWebhookSignature(
    rawBody: string,
    signature: string,
    timestamp = ""
  ): boolean {
    const normalizedSignature = signature.trim();
    const normalizedTimestamp = timestamp.trim();
    if (
      !this.webhookSecret ||
      !rawBody ||
      !normalizedSignature ||
      !normalizedTimestamp ||
      normalizedTimestamp.length > 128
    ) {
      return false;
    }

    /// Cashfree signature = Base64(HMAC-SHA256(timestamp + rawBody, clientSecret))
    const expected = createHmac("sha256", this.webhookSecret)
      .update(`${normalizedTimestamp}${rawBody}`)
      .digest("base64");
    if (!timingSafeCompare(expected, normalizedSignature)) {
      return false;
    }

    /// Replay protection: reject stale/far-future signed timestamps.
    const timestampMs = parseCashfreeWebhookTimestampMs(normalizedTimestamp);
    if (timestampMs === null) {
      return false;
    }
    return (
      Math.abs(Date.now() - timestampMs) <= resolveCashfreeWebhookToleranceMs()
    );
  }

  parseWebhook(root: Record<string, unknown>): PaymentWebhookEvent {
    const event =
      typeof root.type === "string" ? root.type.trim().toUpperCase() : "";
    const data = asRecord(root.data);
    const orderData = asRecord(data.order);
    const payment = asRecord(data.payment);

    const orderDataOrderId = idToString(orderData.order_id);
    const paymentOrderId = idToString(payment.order_id);
    if (
      orderDataOrderId &&
      paymentOrderId &&
      orderDataOrderId !== paymentOrderId
    ) {
      return {
        kind: "IGNORED",
        reason: "Payment order mismatch",
        payload: root,
      };
    }
    const providerOrderId = orderDataOrderId ?? paymentOrderId ?? "";
    if (!providerOrderId) {
      return {
        kind: "IGNORED",
        reason: "No provider order_id in webhook payload",
        payload: root,
      };
    }

    const orderTags = asRecord(orderData.order_tags);
    const orderNumber = optionalString(orderTags.order_number);
    const courseId = optionalString(orderTags.course_id);
    const userId = optionalString(orderTags.user_id);

    const orderAmountPaise = amountToPaise(orderData.order_amount);
    const orderCurrency = optionalString(orderData.order_currency)?.toUpperCase();

    if (WEBHOOK_SUCCESS_EVENTS.has(event)) {
      const paymentStatus =
        typeof payment.payment_status === "string"
          ? payment.payment_status.trim().toUpperCase()
          : "";
      const paymentAmountPaise = amountToPaise(payment.payment_amount);
      const paymentCurrency = optionalString(payment.payment_currency)?.toUpperCase();
      const paymentId = idToString(payment.cf_payment_id);
      const isCaptured = payment.is_captured !== false;

      if (
        paymentStatus !== "SUCCESS" ||
        paymentAmountPaise === null ||
        orderAmountPaise === null ||
        paymentAmountPaise !== orderAmountPaise ||
        !paymentCurrency ||
        !orderCurrency ||
        paymentCurrency !== orderCurrency ||
        !paymentId ||
        !isCaptured
      ) {
        return {
          kind: "IGNORED",
          providerOrderId,
          reason: "Payment amount, currency or status mismatch",
          payload: root,
        };
      }

      return {
        kind: "SUCCESS",
        providerOrderId,
        providerPaymentId: paymentId,
        amountPaise: orderAmountPaise,
        currency: orderCurrency,
        orderNumber,
        courseId,
        userId,
        payload: root,
      };
    }

    if (WEBHOOK_FAILED_EVENTS.has(event)) {
      const paymentStatus =
        typeof payment.payment_status === "string"
          ? payment.payment_status.trim().toUpperCase()
          : "";
      if (paymentStatus === "SUCCESS") {
        return {
          kind: "IGNORED",
          providerOrderId,
          reason: "Payment status mismatch",
          payload: root,
        };
      }

      const paymentId = idToString(payment.cf_payment_id) ?? undefined;
      const errorDetails = asRecord(payment.error_details);
      const rawReason =
        (typeof payment.payment_message === "string" &&
          payment.payment_message.trim()) ||
        (typeof errorDetails.error_description === "string" &&
          errorDetails.error_description.trim()) ||
        "Payment failed via webhook";

      return {
        kind: "FAILED",
        providerOrderId,
        providerPaymentId: paymentId,
        amountPaise: orderAmountPaise,
        currency: orderCurrency,
        orderNumber,
        courseId,
        userId,
        failureReason: safeReason(rawReason),
        payload: root,
      };
    }

    return {
      kind: "IGNORED",
      providerOrderId,
      reason: `Ignored event ${event || "unknown"}`,
      payload: root,
    };
  }
}

const RAZORPAY_SUCCESS_EVENTS = new Set(["payment.captured", "order.paid"]);
const RAZORPAY_FAILED_EVENTS = new Set(["payment.failed"]);

const extractRazorpayPaymentReason = (
  payment: Record<string, unknown>,
  fallback: string
): string => {
  const reason =
    optionalString(payment.error_description) ??
    optionalString(payment.error_reason) ??
    optionalString(payment.error_code) ??
    fallback;
  return safeReason(reason);
};

export class RazorpayPaymentGateway implements IPaymentGatewayProvider {
  readonly name = "razorpay";

  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly apiBaseUrl: string;

  constructor(
    keyId = process.env.RAZORPAY_KEY_ID ||
      process.env.RAZORPAY_API_KEY ||
      "",
    keySecret = process.env.RAZORPAY_KEY_SECRET ||
      process.env.RAZORPAY_API_SECRET ||
      "",
    webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || "",
    apiBaseUrl = resolveRazorpayApiBaseUrl()
  ) {
    this.keyId = keyId.trim();
    this.keySecret = keySecret.trim();
    this.webhookSecret = webhookSecret.trim();
    this.apiBaseUrl = apiBaseUrl.trim().replace(/\/+$/, "");
  }

  isConfigured(): boolean {
    /// Require the webhook secret as well: without it a Razorpay order could
    /// take payment but its webhook could never activate enrollment.
    return Boolean(this.keyId && this.keySecret && this.webhookSecret);
  }

  private getApiHeaders(includeContentType = false): Record<string, string> {
    const credentials = Buffer.from(
      `${this.keyId}:${this.keySecret}`,
      "utf8"
    ).toString("base64");
    return {
      Authorization: `Basic ${credentials}`,
      Accept: "application/json",
      ...(includeContentType ? { "Content-Type": "application/json" } : {}),
    };
  }

  private extractFailureReason(
    data: Record<string, unknown>,
    fallback: string
  ): string {
    const errorObject = asRecord(data.error);
    const reason =
      optionalString(errorObject.description) ??
      optionalString(data.message) ??
      optionalString(errorObject.reason) ??
      fallback;
    return safeReason(reason);
  }

  private verifyCheckoutSignature(
    providerOrderId: string,
    providerPaymentId: string,
    signature: string
  ): boolean {
    const expected = createHmac("sha256", this.keySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest("hex");
    return timingSafeCompare(expected, signature.trim().toLowerCase());
  }

  private evaluatePayment(payment: Record<string, unknown>) {
    const status = optionalString(payment.status)?.toLowerCase() ?? "";
    return {
      raw: payment,
      id: idToString(payment.id),
      orderId: idToString(payment.order_id),
      status,
      amountPaise: directPaise(payment.amount),
      currency: optionalString(payment.currency)?.toUpperCase() ?? "",
      captured: status === "captured" && payment.captured !== false,
    };
  }

  async createOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderResult> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: "Razorpay credentials are not configured",
      };
    }

    if (
      !Number.isSafeInteger(input.amountPaise) ||
      input.amountPaise <= 0
    ) {
      return {
        configured: true,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: "Invalid payment amount",
      };
    }

    const currency = input.currency.trim().toUpperCase();
    const notes: Record<string, string> = {
      order_number: input.orderNumber,
      course_id: input.courseId,
      user_id: input.userId,
      payment_method: input.paymentMethod,
    };

    for (const [key, value] of Object.entries(input.notes ?? {})) {
      if (Object.keys(notes).length >= MAX_RAZORPAY_TAGS) break;
      const cleanKey = key.trim().slice(0, 255);
      const cleanValue = String(value ?? "").trim().slice(0, 255);
      if (cleanKey && cleanValue && !(cleanKey in notes)) {
        notes[cleanKey] = cleanValue;
      }
    }

    const customerEmail = normalizeCustomerEmail(input.customerEmail);
    const customerPhone = normalizeCustomerPhone(input.customerPhone);
    const customerName = normalizeCustomerName(input.customerName);

    try {
      const response = await fetch(`${this.apiBaseUrl}/orders`, {
        method: "POST",
        headers: this.getApiHeaders(true),
        body: JSON.stringify({
          amount: input.amountPaise,
          currency,
          receipt: input.orderNumber.slice(0, 40),
          payment_capture: 1,
          notes,
        }),
        signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      });

      const data = await safeJsonObject(response);
      const returnedOrderId = optionalString(data.id);
      const returnedAmount = directPaise(data.amount);
      const returnedCurrency = optionalString(data.currency)?.toUpperCase();

      if (
        !response.ok ||
        !returnedOrderId ||
        (returnedAmount !== null && returnedAmount !== input.amountPaise) ||
        (returnedCurrency && returnedCurrency !== currency)
      ) {
        return {
          configured: true,
          provider: this.name,
          status: "FAILED",
          providerOrderId: null,
          checkoutPayload: null,
          failureReason: this.extractFailureReason(
            data,
            "Failed to initialize payment order with gateway"
          ),
          gatewayResponse: data,
        };
      }

      return {
        configured: true,
        provider: this.name,
        status: "PENDING",
        providerOrderId: returnedOrderId,
        checkoutPayload: {
          provider: this.name,
          orderId: returnedOrderId,
          orderNumber: input.orderNumber,
          providerOrderId: returnedOrderId,
          razorpayOrderId: returnedOrderId,
          razorpayKeyId: this.keyId,
          key: this.keyId,
          amountPaise: input.amountPaise,
          amount: paiseToAmount(input.amountPaise),
          currency,
          preferredMethod: input.paymentMethod,
          orderStatus: optionalString(data.status) ?? "created",
          notes,
          prefill: {
            ...(customerName ? { name: customerName } : {}),
            ...(customerEmail ? { email: customerEmail } : {}),
            ...(customerPhone ? { contact: customerPhone } : {}),
          },
        },
        gatewayResponse: data,
      };
    } catch {
      return {
        configured: true,
        provider: this.name,
        status: "FAILED",
        providerOrderId: null,
        checkoutPayload: null,
        failureReason: "Unable to reach payment gateway",
      };
    }
  }

  async verifyPayment(
    input: VerifyGatewayPaymentInput
  ): Promise<VerifyGatewayPaymentResult> {
    if (!this.isConfigured()) {
      return {
        verified: false,
        status: "PENDING",
        failureReason: "Razorpay credentials are not configured",
      };
    }

    const providerOrderId = input.providerOrderId?.trim() ?? "";
    const requestedPaymentId = input.providerPaymentId?.trim();
    const normalizedSignature = optionalString(input.providerSignature);

    if (!input.orderNumber) {
      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: requestedPaymentId,
        failureReason: "Missing order number for payment verification",
      };
    }

    if (!providerOrderId) {
      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: requestedPaymentId,
        failureReason: "Missing Razorpay order id for payment verification",
      };
    }

    if (
      requestedPaymentId &&
      normalizedSignature &&
      !this.verifyCheckoutSignature(
        providerOrderId,
        requestedPaymentId,
        normalizedSignature
      )
    ) {
      return {
        verified: false,
        status: "FAILED",
        providerPaymentId: requestedPaymentId,
        providerSignature: normalizedSignature,
        failureReason: "Invalid payment signature",
      };
    }

    const expectedCurrency = input.expectedCurrency.trim().toUpperCase();
    const timeoutSignal = () => AbortSignal.timeout(GATEWAY_TIMEOUT_MS);

    try {
      const orderResponse = await fetch(
        `${this.apiBaseUrl}/orders/${encodeURIComponent(providerOrderId)}`,
        {
          method: "GET",
          headers: this.getApiHeaders(),
          signal: timeoutSignal(),
        }
      );
      const orderData = await safeJsonObject(orderResponse);

      if (!orderResponse.ok) {
        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: requestedPaymentId,
          failureReason: "Unable to verify payment status with gateway",
          gatewayResponse: { order: orderData },
        };
      }

      const returnedOrderId = idToString(orderData.id);
      const orderAmountPaise = directPaise(orderData.amount);
      const orderCurrency = optionalString(orderData.currency)?.toUpperCase() ?? "";
      const orderNotes = asRecord(orderData.notes);
      const orderReceipt = optionalString(orderData.receipt);

      const orderReferenceMatches =
        orderReceipt === input.orderNumber ||
        orderNotes.order_number === input.orderNumber;

      const orderMatchesPurchase =
        returnedOrderId === providerOrderId &&
        orderReferenceMatches &&
        orderAmountPaise === input.expectedAmountPaise &&
        orderCurrency === expectedCurrency &&
        (!input.expectedCourseId ||
          orderNotes.course_id === input.expectedCourseId) &&
        (!input.expectedUserId || orderNotes.user_id === input.expectedUserId);

      if (!orderMatchesPurchase) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: requestedPaymentId,
          providerSignature: normalizedSignature,
          failureReason: "Payment order does not match this purchase",
          gatewayResponse: { order: orderData },
        };
      }

      const buildSuccessResult = (
        paymentId: string,
        paymentRaw: Record<string, unknown>
      ): VerifyGatewayPaymentResult => ({
        verified: true,
        status: "SUCCESS",
        providerPaymentId: paymentId,
        ...(normalizedSignature
          ? { providerSignature: normalizedSignature }
          : {}),
        gatewayResponse: { order: orderData, payment: paymentRaw },
      });

      if (requestedPaymentId) {
        const paymentResponse = await fetch(
          `${this.apiBaseUrl}/payments/${encodeURIComponent(requestedPaymentId)}`,
          {
            method: "GET",
            headers: this.getApiHeaders(),
            signal: timeoutSignal(),
          }
        );
        const paymentData = await safeJsonObject(paymentResponse);

        if (!paymentResponse.ok) {
          return {
            verified: false,
            status: "PENDING",
            providerPaymentId: requestedPaymentId,
            failureReason: "Unable to verify payment status with gateway",
            gatewayResponse: { order: orderData, payment: paymentData },
          };
        }

        const matched = this.evaluatePayment(paymentData);
        if (!matched.id || matched.id !== requestedPaymentId) {
          return {
            verified: false,
            status: "PENDING",
            providerPaymentId: requestedPaymentId,
            failureReason: "Payment not found for this order",
            gatewayResponse: { order: orderData, payment: paymentData },
          };
        }

        if (matched.orderId !== providerOrderId) {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: requestedPaymentId,
            failureReason: "Payment does not belong to this order",
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (
          matched.amountPaise !== input.expectedAmountPaise ||
          matched.currency !== expectedCurrency
        ) {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: requestedPaymentId,
            failureReason: "Payment amount or currency mismatch",
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (matched.status === "captured" && matched.captured) {
          return buildSuccessResult(requestedPaymentId, matched.raw);
        }

        if (matched.status === "failed") {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: requestedPaymentId,
            failureReason: extractRazorpayPaymentReason(
              matched.raw,
              "Payment failed at gateway"
            ),
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        if (matched.status === "refunded") {
          return {
            verified: false,
            status: "FAILED",
            providerPaymentId: requestedPaymentId,
            failureReason: "Payment was refunded",
            gatewayResponse: { order: orderData, payment: matched.raw },
          };
        }

        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: requestedPaymentId,
          failureReason:
            matched.status === "authorized"
              ? "Payment is authorized but not captured yet"
              : `Payment is currently ${matched.status || "pending"}`,
          gatewayResponse: { order: orderData, payment: matched.raw },
        };
      }

      const paymentsResponse = await fetch(
        `${this.apiBaseUrl}/orders/${encodeURIComponent(providerOrderId)}/payments`,
        {
          method: "GET",
          headers: this.getApiHeaders(),
          signal: timeoutSignal(),
        }
      );
      const listData = await safeJsonObject(paymentsResponse);

      if (!paymentsResponse.ok) {
        return {
          verified: false,
          status: "PENDING",
          failureReason: "Unable to verify payment status with gateway",
          gatewayResponse: { order: orderData, payments: listData },
        };
      }

      const rawItems = Array.isArray(listData.items) ? listData.items : [];
      const evaluatedPayments = rawItems
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object" && !Array.isArray(item)
        )
        .map((payment) => this.evaluatePayment(payment));

      const successPayment = evaluatedPayments.find(
        (payment) =>
          Boolean(payment.id) &&
          payment.orderId === providerOrderId &&
          payment.status === "captured" &&
          payment.captured &&
          payment.amountPaise === input.expectedAmountPaise &&
          payment.currency === expectedCurrency
      );
      if (successPayment?.id) {
        return buildSuccessResult(successPayment.id, successPayment.raw);
      }

      const mismatchedSuccess = evaluatedPayments.find(
        (payment) =>
          payment.orderId === providerOrderId &&
          payment.status === "captured" &&
          (payment.amountPaise !== input.expectedAmountPaise ||
            payment.currency !== expectedCurrency)
      );
      if (mismatchedSuccess) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: mismatchedSuccess.id ?? undefined,
          failureReason: "Payment amount or currency mismatch",
          gatewayResponse: { order: orderData, payment: mismatchedSuccess.raw },
        };
      }

      const pendingPayment = evaluatedPayments.find(
        (payment) =>
          payment.orderId === providerOrderId &&
          (payment.status === "authorized" || payment.status === "created") &&
          payment.amountPaise === input.expectedAmountPaise &&
          payment.currency === expectedCurrency
      );
      if (pendingPayment) {
        return {
          verified: false,
          status: "PENDING",
          providerPaymentId: pendingPayment.id ?? undefined,
          failureReason:
            pendingPayment.status === "authorized"
              ? "Payment is authorized but not captured yet"
              : "Payment is currently pending",
          gatewayResponse: { order: orderData, payment: pendingPayment.raw },
        };
      }

      const failedPayment = [...evaluatedPayments]
        .reverse()
        .find(
          (payment) =>
            payment.orderId === providerOrderId &&
            (payment.status === "failed" || payment.status === "refunded") &&
            payment.amountPaise === input.expectedAmountPaise &&
            payment.currency === expectedCurrency
        );
      if (failedPayment) {
        return {
          verified: false,
          status: "FAILED",
          providerPaymentId: failedPayment.id ?? undefined,
          failureReason:
            failedPayment.status === "refunded"
              ? "Payment was refunded"
              : extractRazorpayPaymentReason(
                  failedPayment.raw,
                  "Payment failed at gateway"
                ),
          gatewayResponse: { order: orderData, payment: failedPayment.raw },
        };
      }

      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: requestedPaymentId,
        failureReason: "No successful payment found for this order",
        gatewayResponse: { order: orderData, payments: listData },
      };
    } catch {
      return {
        verified: false,
        status: "PENDING",
        providerPaymentId: requestedPaymentId,
        failureReason: "Unable to reach payment gateway for verification",
      };
    }
  }

  verifyWebhookSignature(
    rawBody: string,
    signature: string,
    _timestamp = ""
  ): boolean {
    const normalizedSignature = signature.trim().toLowerCase();
    if (!this.webhookSecret || !rawBody || !normalizedSignature) {
      return false;
    }

    /// Razorpay signature = hex(HMAC-SHA256(rawBody, webhookSecret))
    const expected = createHmac("sha256", this.webhookSecret)
      .update(rawBody)
      .digest("hex");
    return timingSafeCompare(expected, normalizedSignature);
  }

  parseWebhook(root: Record<string, unknown>): PaymentWebhookEvent {
    const event = optionalString(root.event)?.toLowerCase() ?? "";
    const payload = asRecord(root.payload);
    const paymentEntity = asRecord(asRecord(payload.payment).entity);
    const orderEntity = asRecord(asRecord(payload.order).entity);

    const paymentOrderId = idToString(paymentEntity.order_id);
    const orderEntityId = idToString(orderEntity.id);
    if (paymentOrderId && orderEntityId && paymentOrderId !== orderEntityId) {
      return {
        kind: "IGNORED",
        reason: "Payment order mismatch",
        payload: root,
      };
    }
    const providerOrderId = paymentOrderId ?? orderEntityId ?? "";
    if (!providerOrderId) {
      return {
        kind: "IGNORED",
        reason: "No provider order_id in webhook payload",
        payload: root,
      };
    }

    const paymentId = idToString(paymentEntity.id) ?? undefined;
    const orderNotes = asRecord(orderEntity.notes);
    const paymentNotes = asRecord(paymentEntity.notes);
    const notes: Record<string, unknown> = {
      ...orderNotes,
      ...paymentNotes,
    };
    const orderNumber =
      optionalString(notes.order_number) ??
      optionalString(orderEntity.receipt);
    const courseId = optionalString(notes.course_id);
    const userId = optionalString(notes.user_id);
    const amountPaise = directPaise(paymentEntity.amount);
    const currency = optionalString(paymentEntity.currency)?.toUpperCase();
    const paymentStatus = optionalString(paymentEntity.status)?.toLowerCase() ?? "";

    if (RAZORPAY_SUCCESS_EVENTS.has(event)) {
      const orderAmountPaise = directPaise(orderEntity.amount);
      const orderCurrency =
        optionalString(orderEntity.currency)?.toUpperCase();

      if (
        !paymentId ||
        paymentStatus !== "captured" ||
        paymentEntity.captured === false ||
        amountPaise === null ||
        !currency ||
        (orderAmountPaise !== null && orderAmountPaise !== amountPaise) ||
        (orderCurrency && orderCurrency !== currency)
      ) {
        return {
          kind: "IGNORED",
          providerOrderId,
          providerPaymentId: paymentId,
          reason: "Payment amount, currency or status mismatch",
          payload: root,
        };
      }

      return {
        kind: "SUCCESS",
        providerOrderId,
        providerPaymentId: paymentId,
        amountPaise,
        currency,
        orderNumber,
        courseId,
        userId,
        payload: root,
      };
    }

    if (RAZORPAY_FAILED_EVENTS.has(event)) {
      if (paymentStatus === "captured") {
        return {
          kind: "IGNORED",
          providerOrderId,
          providerPaymentId: paymentId,
          reason: "Payment status mismatch",
          payload: root,
        };
      }

      return {
        kind: "FAILED",
        providerOrderId,
        providerPaymentId: paymentId,
        amountPaise,
        currency,
        orderNumber,
        courseId,
        userId,
        failureReason: extractRazorpayPaymentReason(
          paymentEntity,
          "Payment failed via webhook"
        ),
        payload: root,
      };
    }

    return {
      kind: "IGNORED",
      providerOrderId,
      reason: `Ignored event ${event || "unknown"}`,
      payload: root,
    };
  }
}

export class UnconfiguredPaymentGateway implements IPaymentGatewayProvider {
  readonly name = "unconfigured";

  isConfigured(): boolean {
    return false;
  }

  async createOrder(
    input: CreateGatewayOrderInput
  ): Promise<CreateGatewayOrderResult> {
    return {
      configured: false,
      provider: this.name,
      status: "PENDING",
      providerOrderId: null,
      checkoutPayload: {
        requiresGatewayConfiguration: true,
        orderNumber: input.orderNumber,
        amountPaise: input.amountPaise,
        currency: input.currency,
        paymentMethod: input.paymentMethod,
      },
      failureReason:
        "Payment gateway credentials are not configured; order created in PENDING state until payment is verified.",
    };
  }

  async verifyPayment(): Promise<VerifyGatewayPaymentResult> {
    return {
      verified: false,
      status: "PENDING",
      failureReason:
        "Payment gateway credentials are not configured; payment cannot be verified.",
    };
  }

  verifyWebhookSignature(): boolean {
    return false;
  }

  parseWebhook(root: Record<string, unknown>): PaymentWebhookEvent {
    return {
      kind: "IGNORED",
      reason: "Payment gateway credentials are not configured",
      payload: root,
    };
  }
}

export const PAYMENT_PROVIDERS = ["cashfree", "razorpay"] as const;

export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const isSupportedPaymentProvider = (
  value: unknown
): value is PaymentProvider =>
  typeof value === "string" &&
  (PAYMENT_PROVIDERS as readonly string[]).includes(value.trim().toLowerCase());

const createPaymentGateway = (
  provider: PaymentProvider
): IPaymentGatewayProvider =>
  provider === "razorpay"
    ? new RazorpayPaymentGateway()
    : new CashfreePaymentGateway();

/**
 * Resolve a provider dynamically from environment credentials.
 *
 * - When `requestedProvider` is supplied (for an existing order or webhook URL),
 *   that exact provider is used and never substituted.
 * - Otherwise `PAYMENT_PROVIDER` is treated as a preference when it names a
 *   configured provider.
 * - If no explicit configured provider is available, whichever provider has
 *   credentials configured is selected automatically (Cashfree preferred when
 *   both are configured).
 */
export const getPaymentGatewayProvider = (
  requestedProvider?: string
): IPaymentGatewayProvider => {
  const normalizedRequested = (requestedProvider ?? "").trim().toLowerCase();
  if (
    normalizedRequested &&
    normalizedRequested !== "auto"
  ) {
    if (isSupportedPaymentProvider(normalizedRequested)) {
      const gateway = createPaymentGateway(normalizedRequested);
      if (gateway.isConfigured()) return gateway;
    }
    return new UnconfiguredPaymentGateway();
  }

  const configuredProvider = (process.env.PAYMENT_PROVIDER || "")
    .trim()
    .toLowerCase();
  if (isSupportedPaymentProvider(configuredProvider)) {
    const preferred = createPaymentGateway(configuredProvider);
    if (preferred.isConfigured()) return preferred;
  }

  const cashfree = new CashfreePaymentGateway();
  const razorpay = new RazorpayPaymentGateway();

  if (cashfree.isConfigured() && razorpay.isConfigured()) {
    return cashfree;
  }
  if (razorpay.isConfigured()) {
    return razorpay;
  }
  if (cashfree.isConfigured()) {
    return cashfree;
  }

  return new UnconfiguredPaymentGateway();
};
