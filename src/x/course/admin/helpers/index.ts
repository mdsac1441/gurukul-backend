import { calculateDiscountPercent, paiseToInr } from "../../helpers";
import {
  AppHttpError,
  normalizeStringArray,
  optionalText,
  requiredText,
} from "../../../admin/helpers";
import type {
  CourseSyllabusUnit,
  coupons,
  courses,
} from "../../../../databases/postgres/schema";
import CourseAdminRepository from "../repositories";

type CourseRow = typeof courses.$inferSelect;
type CouponRow = typeof coupons.$inferSelect;

export const ensureCourse = async (courseId: string) => {
  const course = await CourseAdminRepository.findCourseById(courseId);
  if (!course) throw new AppHttpError(404, "Course not found");
  return course;
};

export const normalizeMediumForCourse = (
  course: { mediums: string[]; language: string },
  value: unknown
): string => {
  const allowed = (course.mediums.length > 0 ? course.mediums : [course.language])
    .filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    .map((item) => item.trim());
  const requested = requiredText(value ?? course.language, "medium", 50);
  const matched = allowed.find(
    (item) => item.toLowerCase() === requested.toLowerCase()
  );
  if (!matched) {
    throw new AppHttpError(
      400,
      `Unsupported medium '${requested}'. Allowed mediums: ${allowed.join(", ")}`
    );
  }
  return matched;
};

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
