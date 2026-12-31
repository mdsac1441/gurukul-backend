import { and, eq, isNull, or } from "drizzle-orm";
import { auths, DBClient, users } from "../../../databases/postgres/schema";

export class AppHttpError extends Error {
  public readonly statusCode: number;
  public readonly code: number;

  constructor(statusCode: number, message: string, code?: number) {
    super(message);
    this.name = "AppHttpError";
    this.statusCode = statusCode;
    this.code = code ?? statusCode;
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isUuid = (value: string): boolean => UUID_REGEX.test(value);

export const paiseToInr = (paise: number): number =>
  Math.round((paise / 100) * 100) / 100;

export const inrToPaise = (inr: number): number => Math.round(inr * 100);

export const calculateDiscountPercent = (
  originalPaise: number,
  pricePaise: number
): number => {
  if (originalPaise <= 0 || pricePaise >= originalPaise) return 0;
  return Math.round(((originalPaise - pricePaise) / originalPaise) * 100);
};

export const computeValidityState = (
  status: string,
  validUntil: Date,
  now: Date = new Date()
) => {
  const msRemaining = validUntil.getTime() - now.getTime();
  const isExpired = status === "EXPIRED" || msRemaining <= 0;
  const effectiveStatus =
    status === "ACTIVE" && isExpired ? "EXPIRED" : status;
  const daysRemaining = isExpired
    ? 0
    : Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)));

  return {
    effectiveStatus,
    isExpired,
    daysRemaining,
  };
};

export const resolveUserRecord = async (authOrUserId: string) => {
  if (!authOrUserId || !isUuid(authOrUserId)) {
    throw new AppHttpError(401, "Invalid authenticated user identifier");
  }

  const [userRecord] = await DBClient.select({
    id: users.id,
    authId: users.authId,
    nickName: users.nickName,
    referralCode: users.referralCode,
    status: users.status,
    email: auths.email,
    phone: auths.phone,
  })
    .from(users)
    .leftJoin(auths, eq(users.authId, auths.id))
    .where(
      and(
        or(eq(users.authId, authOrUserId), eq(users.id, authOrUserId)),
        isNull(users.deletedAt)
      )
    )
    .limit(1);

  if (!userRecord) {
    throw new AppHttpError(404, "User profile not found");
  }

  if (userRecord.status && userRecord.status !== "ACTIVE") {
    throw new AppHttpError(403, "User account is not active");
  }

  return userRecord;
};

export const formatErrorResponse = (
  set: { status?: number | string },
  error: unknown,
  fallbackMessage: string
) => {
  if (error instanceof AppHttpError) {
    set.status = error.statusCode;
    return {
      success: false,
      code: error.code,
      msg: error.message,
    };
  }

  set.status = 500;
  return {
    success: false,
    code: 500,
    msg: fallbackMessage,
  };
};

export const formatRouteError = (
  set: { status?: number | string },
  code: unknown,
  error: unknown,
  fallbackMessage = "Request failed"
) => {
  if (code === "VALIDATION") {
    const validation = error as {
      all?: Array<{ path?: string; message?: string }>;
      message?: string;
    };
    const details = Array.isArray(validation.all)
      ? validation.all
          .map((item) => {
            const path = item.path ? item.path.replace(/^\//, "") : "";
            return path ? `${path}: ${item.message ?? "invalid"}` : item.message;
          })
          .filter((item): item is string => Boolean(item))
      : [];
    const msg =
      details.length > 0
        ? `Validation failed: ${details.join("; ")}`
        : validation.message || "Validation failed";

    console.error("[API VALIDATION]", msg);
    set.status = 422;
    return {
      success: false,
      code: 422,
      msg,
    };
  }

  if (code === "PARSE") {
    set.status = 400;
    return {
      success: false,
      code: 400,
      msg: "Invalid request body",
    };
  }

  if (code === "INVALID_FILE_TYPE") {
    const fileError = error as { message?: string };
    set.status = 422;
    return {
      success: false,
      code: 422,
      msg: fileError?.message || "Invalid file type",
    };
  }

  if (error instanceof AppHttpError) {
    return formatErrorResponse(set, error, fallbackMessage);
  }

  const rawStatus = Number(set.status);
  const status =
    Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 500
      ? rawStatus
      : 500;
  set.status = status;

  if (status === 401) {
    return {
      success: false,
      code: 401,
      msg: "Authentication required",
    };
  }
  if (status === 403) {
    return {
      success: false,
      code: 403,
      msg: "Access denied",
    };
  }
  if (status === 404) {
    return {
      success: false,
      code: 404,
      msg: "Resource not found",
    };
  }
  if (status === 413) {
    return {
      success: false,
      code: 413,
      msg: "Request payload too large",
    };
  }
  if (status === 400) {
    return {
      success: false,
      code: 400,
      msg: "Bad request",
    };
  }
  if (status === 409) {
    return {
      success: false,
      code: 409,
      msg: "Conflict",
    };
  }
  if (status === 429) {
    return {
      success: false,
      code: 429,
      msg: "Too many requests",
    };
  }

  console.error("[API ERROR]", { code, error });
  set.status = 500;
  return {
    success: false,
    code: 500,
    msg: fallbackMessage,
  };
};
