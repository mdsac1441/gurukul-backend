import { AppHttpError } from "../../course/helpers";

export const toTrimmedString = (
  value: unknown,
  field: string,
  maxLength: number
): string => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return trimmed;
};

export const requireTrimmedString = (
  value: unknown,
  field: string,
  maxLength: number
): string => {
  const text = toTrimmedString(value, field, maxLength);
  if (!text) {
    throw new AppHttpError(400, `${field} is required`);
  }
  return text;
};

export const parseBooleanQuery = (
  value: unknown,
  field: string
): boolean | undefined => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  throw new AppHttpError(400, `Invalid ${field}`);
};

export const parseOptionalNumber = (
  value: unknown,
  field: string
): number | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return undefined;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed)) {
    throw new AppHttpError(400, `Invalid ${field}`);
  }
  return parsed;
};

export const parsePaginationQuery = (
  page: unknown,
  limit: unknown,
  maxLimit = 100
): { page: number; limit: number; offset: number } => {
  const parsedPage =
    page === undefined || page === null || page === "" ? 1 : Number(page);
  const parsedLimit =
    limit === undefined || limit === null || limit === "" ? 20 : Number(limit);
  if (
    !Number.isInteger(parsedPage) ||
    parsedPage < 1 ||
    parsedPage > 10_000
  ) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (
    !Number.isInteger(parsedLimit) ||
    parsedLimit < 1 ||
    parsedLimit > maxLimit
  ) {
    throw new AppHttpError(400, "Invalid limit");
  }
  return {
    page: parsedPage,
    limit: parsedLimit,
    offset: (parsedPage - 1) * parsedLimit,
  };
};

export const formatPagination = (
  page: number,
  limit: number,
  total: number
) => {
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
