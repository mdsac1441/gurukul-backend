import type { TSchema } from "@sinclair/typebox";
import { t } from "elysia";
import {
  courses,
  coupons,
  paymentOrders,
  type CourseSyllabusUnit,
} from "../../../databases/postgres/schema";
import {
  AppHttpError,
  calculateDiscountPercent,
  formatRouteError,
  inrToPaise,
  isUuid,
  paiseToInr,
} from "../../course/helpers";

export {
  AppHttpError,
  calculateDiscountPercent,
  formatRouteError,
  inrToPaise,
  isUuid,
  paiseToInr,
};

export const MAX_INT4 = 2_147_483_647;
export const MAX_INR = 21_474_836.47;

export const ADMIN_PERMISSIONS = [
  "course:manage",
  "faculty:manage",
  "timetable:manage",
  "material:manage",
  "batch:manage",
  "pricing:manage",
  "enrollment:manage",
  "payment:manage",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export type AdminRole = "ADMIN" | "SUPER_ADMIN";

export interface AdminContext {
  userId: string;
  authId: string;
  role: AdminRole;
  permissions: ReadonlySet<AdminPermission>;
  source: "db" | "env";
}

const CONTENT_PERMISSIONS: AdminPermission[] = [
  "course:manage",
  "faculty:manage",
  "timetable:manage",
  "material:manage",
  "batch:manage",
  "pricing:manage",
];

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  ADMIN: new Set(CONTENT_PERMISSIONS),
  SUPER_ADMIN: new Set(ADMIN_PERMISSIONS),
};

export const permissionsForRole = (role: string): ReadonlySet<AdminPermission> => {
  if (role === "SUPER_ADMIN") return ROLE_PERMISSIONS.SUPER_ADMIN;
  if (role === "ADMIN") return ROLE_PERMISSIONS.ADMIN;
  return new Set<AdminPermission>();
};

export const assertAdminPermission = (
  admin: AdminContext | undefined,
  permission: AdminPermission
): void => {
  if (!admin) {
    throw new AppHttpError(403, "Admin access required");
  }
  if (!admin.permissions.has(permission)) {
    throw new AppHttpError(403, `Missing permission: ${permission}`);
  }
};

export const requiredText = (
  value: unknown,
  field: string,
  maxLength: number
): string => {
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} is required`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new AppHttpError(400, `${field} is required`);
  }
  if (trimmed.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return trimmed;
};

export const optionalText = (
  value: unknown,
  field: string,
  maxLength: number,
  fallback = ""
): string => {
  if (value === undefined || value === null) return fallback;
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

export const nullableText = (
  value: unknown,
  field: string,
  maxLength: number
): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be a string or null`);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new AppHttpError(
      400,
      `${field} must be at most ${maxLength} characters`
    );
  }
  return trimmed;
};

export const normalizeSlug = (value: unknown, field = "slug"): string => {
  const slug = requiredText(value, field, 160).toLowerCase();
  if (!/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(slug)) {
    throw new AppHttpError(
      400,
      `${field} may contain lowercase letters, numbers, hyphens and underscores`
    );
  }
  return slug;
};

export const slugify = (value: string, maxLength = 160): string => {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
  return slug || "item";
};

export const normalizeCode = (value: unknown, field = "code"): string => {
  const code = requiredText(value, field, 50).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) {
    throw new AppHttpError(
      400,
      `${field} may contain uppercase letters, numbers, hyphens and underscores`
    );
  }
  return code;
};

export const normalizeStringArray = (
  value: unknown,
  field: string,
  options: { maxItems?: number; maxLength?: number } = {}
): string[] => {
  const maxItems = options.maxItems ?? 50;
  const maxLength = options.maxLength ?? 255;
  if (!Array.isArray(value)) {
    throw new AppHttpError(400, `${field} must be an array of strings`);
  }
  if (value.length > maxItems) {
    throw new AppHttpError(400, `${field} must contain at most ${maxItems} items`);
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const text = requiredText(item, field, maxLength);
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(text);
  }
  return result;
};

export const normalizeSyllabus = (
  value: unknown
): CourseSyllabusUnit[] => {
  if (!Array.isArray(value)) {
    throw new AppHttpError(400, "syllabus must be an array");
  }
  if (value.length > 100) {
    throw new AppHttpError(400, "syllabus must contain at most 100 units");
  }
  return value.map((unit, index) => {
    if (!unit || typeof unit !== "object" || Array.isArray(unit)) {
      throw new AppHttpError(400, `syllabus[${index}] must be an object`);
    }
    const record = unit as Record<string, unknown>;
    return {
      title: requiredText(record.title, `syllabus[${index}].title`, 255),
      description: optionalText(
        record.description,
        `syllabus[${index}].description`,
        2000
      ),
      topics: normalizeStringArray(
        record.topics ?? [],
        `syllabus[${index}].topics`,
        { maxItems: 100, maxLength: 500 }
      ),
    };
  });
};

export const parseOptionalDate = (
  value: unknown,
  field: string
): Date | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new AppHttpError(400, `${field} must be an ISO date string or null`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppHttpError(400, `Invalid ${field}`);
  }
  return date;
};

export const parseRequiredDate = (value: unknown, field: string): Date => {
  const date = parseOptionalDate(value, field);
  if (!date) {
    throw new AppHttpError(400, `${field} is required`);
  }
  return date;
};

export const assertDateRange = (
  start: Date | null | undefined,
  end: Date | null | undefined,
  startField: string,
  endField: string
): void => {
  if (start && end && start.getTime() > end.getTime()) {
    throw new AppHttpError(400, `${startField} must be before ${endField}`);
  }
};

export const toPaise = (value: unknown, field: string): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new AppHttpError(400, `${field} must be a non-negative number`);
  }
  const paise = inrToPaise(value);
  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_INT4) {
    throw new AppHttpError(400, `${field} is out of range`);
  }
  return paise;
};

export const optionalToPaise = (
  value: unknown,
  field: string
): number | undefined => {
  if (value === undefined || value === null) return undefined;
  return toPaise(value, field);
};

export const normalizeCurrency = (value: unknown, fallback = "INR"): string => {
  const currency = optionalText(value, "currency", 10, fallback).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new AppHttpError(400, "currency must be a 3-letter code");
  }
  return currency;
};

export const ensurePatchNotEmpty = (input: Record<string, unknown>): void => {
  const hasValue = Object.values(input).some((value) => value !== undefined);
  if (!hasValue) {
    throw new AppHttpError(400, "At least one field must be provided");
  }
};

export const mapDatabaseError = (error: unknown, resource: string): never => {
  if (error instanceof AppHttpError) throw error;
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  if (code === "23505") {
    throw new AppHttpError(409, `${resource} already exists`);
  }
  if (code === "23503") {
    throw new AppHttpError(
      400,
      `${resource} references a record that does not exist`
    );
  }
  if (code === "23514") {
    throw new AppHttpError(400, `Invalid ${resource} data`);
  }
  throw error;
};

export const runDb = async <T>(
  operation: () => Promise<T>,
  resource: string
): Promise<T> => {
  try {
    return await operation();
  } catch (error) {
    return mapDatabaseError(error, resource);
  }
};

export const uuidParam = (description: string) =>
  t.String({
    minLength: 36,
    maxLength: 36,
    pattern:
      "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$",
    description,
  });

export const nullableUuid = (description: string) =>
  t.Optional(t.Union([uuidParam(description), t.Null()], { default: null }));

export const isoDate = (description: string) =>
  t.String({ minLength: 1, maxLength: 40, description });

export const nullableIsoDate = (description: string) =>
  t.Optional(t.Union([isoDate(description), t.Null()], { default: null }));

export type SchemaOf<T extends TSchema> = T;

type CourseRow = typeof courses.$inferSelect;
type CouponRow = typeof coupons.$inferSelect;
type PaymentOrderRow = typeof paymentOrders.$inferSelect;

export const formatCourse = (course: CourseRow) => ({
  id: course.id,
  slug: course.slug,
  title: course.title,
  subtitle: course.subtitle,
  overview: course.description,
  thumbnailUrl: course.thumbnailUrl,
  bannerUrl: course.bannerUrl,
  category: course.category,
  classLevel: course.classLevel,
  board: course.board,
  language: course.language,
  mediums: course.mediums,
  inclusions: course.inclusions,
  syllabus: course.syllabus,
  originalPrice: paiseToInr(course.originalPricePaise),
  price: paiseToInr(course.pricePaise),
  discountPercent: calculateDiscountPercent(
    course.originalPricePaise,
    course.pricePaise
  ),
  currency: course.currency,
  isFree: course.isFree,
  validityDays: course.validityDays,
  validUntil: course.validUntil,
  startDate: course.startDate,
  endDate: course.endDate,
  isPopular: course.isPopular,
  status: course.status,
  totalLecturesCount: course.totalLecturesCount,
  totalDurationSec: course.totalDurationSec,
  rating: course.rating,
  enrolledCount: course.enrolledCount,
  createdAt: course.createdAt,
  updatedAt: course.updatedAt,
});

export const formatCoupon = (coupon: CouponRow) => ({
  id: coupon.id,
  code: coupon.code,
  courseId: coupon.courseId,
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
  maxUses: coupon.maxUses,
  usedCount: coupon.usedCount,
  isPublic: coupon.isPublic,
  isActive: coupon.isActive,
  startsAt: coupon.startsAt,
  expiresAt: coupon.expiresAt,
  createdAt: coupon.createdAt,
  updatedAt: coupon.updatedAt,
});

export const formatPaymentOrder = (order: PaymentOrderRow) => ({
  orderId: order.id,
  orderNumber: order.orderNumber,
  userId: order.userId,
  courseId: order.courseId,
  couponId: order.couponId,
  couponCode: order.couponCode,
  receiptNumber: order.receiptNumber,
  medium: order.medium,
  paymentMethod: order.paymentMethod,
  provider: order.provider,
  providerOrderId: order.providerOrderId,
  providerPaymentId: order.providerPaymentId,
  currency: order.currency,
  originalAmount: paiseToInr(order.baseAmountPaise),
  courseDiscountAmount: paiseToInr(order.courseDiscountPaise),
  couponDiscountAmount: paiseToInr(order.couponDiscountPaise),
  totalPaidAmount: paiseToInr(order.finalAmountPaise),
  expectedTotalAmount:
    order.expectedTotalAmountPaise === null
      ? null
      : paiseToInr(order.expectedTotalAmountPaise),
  status: order.status,
  failureReason: order.failureReason,
  paidAt: order.paidAt,
  metadata: order.metadata,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});
