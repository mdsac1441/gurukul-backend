import { createHmac } from "node:crypto";
import { timingSafeCompare } from "../../../libs/timingSafeCompare";

const GATEWAY_TIMEOUT_MS = 10_000;
const CASHFREE_PROD_API_BASE = "https://api.cashfree.com/pg";
const CASHFREE_SANDBOX_API_BASE = "https://sandbox.cashfree.com/pg";
const DEFAULT_CASHFREE_API_VERSION = "2023-08-01";
const MAX_REASON_LENGTH = 500;
const MAX_CASHFREE_TAGS = 10;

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

const FAILED_STATUSES = new Set([
  "FAILED",
  "USER_DROPPED",
  "CANCELLED",
  "VOID",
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
    const orderMeta = paymentMethods
      ? { payment_methods: paymentMethods }
      : undefined;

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
          ...(orderMeta ? { order_meta: orderMeta } : {}),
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
    return timingSafeCompare(expected, normalizedSignature);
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
}

export const getPaymentGatewayProvider = (): IPaymentGatewayProvider => {
  const configuredProvider = (process.env.PAYMENT_PROVIDER || "")
    .trim()
    .toLowerCase();

  if (configuredProvider === "cashfree") {
    const cashfree = new CashfreePaymentGateway();
    if (cashfree.isConfigured()) {
      return cashfree;
    }
  }

  /// Fallback auto-detection if Cashfree credentials are present without PAYMENT_PROVIDER set
  if (!configuredProvider) {
    const cashfree = new CashfreePaymentGateway();
    if (cashfree.isConfigured()) {
      return cashfree;
    }
  }

  return new UnconfiguredPaymentGateway();
};
