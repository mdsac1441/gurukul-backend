import { AppHttpError, isUuid } from "../../course/helpers";
import {
  assertDateRange,
  ensurePatchNotEmpty,
  formatRouteError,
  nullableText,
  optionalText,
  parseOptionalDate,
  parseRequiredDate,
  requiredText,
  runDb,
  uuidParam,
} from "../../admin/helpers";
export { computeValidityState, resolveUserRecord } from "../../course/helpers";
export {
  AppHttpError,
  assertAdminPermission,
  assertDateRange,
  ensurePatchNotEmpty,
  formatRouteError,
  isUuid,
  nullableText,
  optionalText,
  parseOptionalDate,
  parseRequiredDate,
  requiredText,
  runDb,
  uuidParam,
  type AdminContext,
  type AdminPermission,
} from "../../admin/helpers";
export * from "./access";
export * from "./encryption";
export * from "./formatters";
export * from "./playbackToken";
export * from "./quiz";
export * from "./rateLimit";
export * from "./request";
export * from "./youtube";
export * from "./formatting";

export const LIVE_MAX_INT4 = 2_147_483_647;
export const LIVE_ACTIVITY_ATTENDED_MIN_SECONDS = 30;
export const LIVE_ACTIVITY_ATTENDED_RATIO = 0.6;

export const readLiveEnv = (name: string): string => {
  const bunEnv = (Bun.env as Record<string, string | undefined>)[name];
  const processEnv = process.env[name];
  return (bunEnv ?? processEnv ?? "").trim();
};

export interface PaginationInput {
  page?: number;
  limit?: number;
}

export const parsePagination = (
  input: PaginationInput,
  maxLimit = 50
): { page: number; limit: number; offset: number } => {
  const page = input.page ?? 1;
  const limit = input.limit ?? 20;
  if (!Number.isInteger(page) || page < 1 || page > 10_000) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new AppHttpError(400, "Invalid limit");
  }
  return { page, limit, offset: (page - 1) * limit };
};

export const buildPagination = (page: number, limit: number, total: number) => {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
};

export const stripUnsafeCharacters = (
  value: string,
  allowNewlines: boolean
): string => {
  const withoutNulls = value.replace(/\u0000/g, "");
  if (allowNewlines) {
    return withoutNulls
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  }
  return withoutNulls
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ");
};

export const requiredCleanText = (
  value: unknown,
  field: string,
  maxLength: number,
  options: { allowNewlines?: boolean } = {}
): string => {
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} is required`);
  }
  const cleaned = stripUnsafeCharacters(value, options.allowNewlines ?? true).trim();
  if (!cleaned) throw new AppHttpError(400, `${field} is required`);
  if (cleaned.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return cleaned;
};

export const optionalCleanText = (
  value: unknown,
  field: string,
  maxLength: number,
  options: { allowNewlines?: boolean; fallback?: string } = {}
): string => {
  if (value === undefined || value === null) return options.fallback ?? "";
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be a string`);
  }
  const cleaned = stripUnsafeCharacters(value, options.allowNewlines ?? true).trim();
  if (cleaned.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return cleaned || (options.fallback ?? "");
};

export const nullableCleanText = (
  value: unknown,
  field: string,
  maxLength: number,
  options: { allowNewlines?: boolean } = {}
): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be a string or null`);
  }
  const cleaned = stripUnsafeCharacters(value, options.allowNewlines ?? true).trim();
  if (!cleaned) return null;
  if (cleaned.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return cleaned;
};

export const normalizePrivacyStatus = (
  value: unknown,
  field = "privacyStatus"
): "PUBLIC" | "UNLISTED" | "PRIVATE" | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be PUBLIC, UNLISTED or PRIVATE`);
  }
  const upper = value.trim().toUpperCase();
  if (upper === "PUBLIC" || upper === "UNLISTED" || upper === "PRIVATE") {
    return upper;
  }
  throw new AppHttpError(400, `${field} must be PUBLIC, UNLISTED or PRIVATE`);
};

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;

export const normalizeYouTubeVideoId = (
  value: unknown,
  field = "youtubeVideoId"
): string => {
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} is required`);
  }
  const trimmed = value.trim();
  if (!YOUTUBE_VIDEO_ID_PATTERN.test(trimmed)) {
    throw new AppHttpError(400, `${field} is not a valid YouTube video id`);
  }
  return trimmed;
};

export const optionalYouTubeVideoId = (
  value: unknown,
  field = "youtubeVideoId"
): string | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  return normalizeYouTubeVideoId(value, field);
};

export const ensureUuid = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !isUuid(value)) {
    throw new AppHttpError(400, `Invalid ${field}`);
  }
  return value;
};

export const parseOptionalIntegerField = (
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {}
): number | undefined => {
  if (value === undefined || value === null) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    (options.min !== undefined && value < options.min) ||
    (options.max !== undefined && value > options.max)
  ) {
    throw new AppHttpError(400, `Invalid ${field}`);
  }
  return value;
};

export const parseRequiredIntegerField = (
  value: unknown,
  field: string,
  options: { min?: number; max?: number } = {}
): number => {
  const parsed = parseOptionalIntegerField(value, field, options);
  if (parsed === undefined) {
    throw new AppHttpError(400, `${field} is required`);
  }
  return parsed;
};

export const parseOptionalBooleanField = (
  value: unknown,
  field: string
): boolean | undefined => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") {
    throw new AppHttpError(400, `${field} must be a boolean`);
  }
  return value;
};

export const parseOptionalDateField = (
  value: unknown,
  field: string
): Date | null | undefined => {
  try {
    return parseOptionalDate(value, field);
  } catch (error) {
    if (error instanceof AppHttpError) throw error;
    throw new AppHttpError(400, `Invalid ${field}`);
  }
};

export const adminActorUserId = (admin: {
  source: "db" | "env";
  userId: string;
}): string | null => (admin.source === "db" ? admin.userId : null);

export const isUniqueViolation = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { code?: unknown; cause?: unknown };
  if (candidate.code === "23505") return true;
  if (candidate.cause) return isUniqueViolation(candidate.cause);
  return false;
};

export const classifyAttendanceStatus = (
  watchSeconds: number,
  expectedDurationSeconds: number
): "JOINED" | "PARTIAL" | "ATTENDED" => {
  if (watchSeconds <= 0) return "JOINED";
  const expected = Math.max(
    LIVE_ACTIVITY_ATTENDED_MIN_SECONDS,
    expectedDurationSeconds > 0 ? expectedDurationSeconds : 0
  );
  if (
    watchSeconds >= LIVE_ACTIVITY_ATTENDED_MIN_SECONDS &&
    watchSeconds >= expected * LIVE_ACTIVITY_ATTENDED_RATIO
  ) {
    return "ATTENDED";
  }
  return "PARTIAL";
};

export const computeSessionExpectedDurationSeconds = (
  session: {
    status: string;
    startsAt: Date;
    endsAt: Date | null;
    actualStartedAt: Date | null;
    actualEndedAt: Date | null;
  },
  now: Date = new Date()
): number => {
  const start = session.actualStartedAt ?? session.startsAt;
  const end = session.actualEndedAt ?? session.endsAt ?? now;
  let duration = Math.floor((end.getTime() - start.getTime()) / 1000);
  if (session.status === "LIVE") {
    const actualStart = session.actualStartedAt ?? session.startsAt;
    duration = Math.floor((now.getTime() - actualStart.getTime()) / 1000);
  }
  if (session.endsAt && session.actualStartedAt) {
    const scheduled = Math.floor(
      (session.endsAt.getTime() - session.actualStartedAt.getTime()) / 1000
    );
    if (scheduled > 0 && session.status !== "LIVE") {
      duration = Math.min(duration, scheduled);
    }
  }
  return Math.max(0, duration);
};

export const parseCursorDate = (value: unknown): Date | null => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new AppHttpError(400, "Invalid cursor date");
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppHttpError(400, "Invalid cursor date");
  }
  return date;
};
