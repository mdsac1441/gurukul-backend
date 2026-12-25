import { pgEnum } from "drizzle-orm/pg-core";

export const courseStatusEnum = pgEnum("course_status", [
  "DRAFT",
  "PUBLISHED",
  "ARCHIVED",
]);

export const enrollmentStatusEnum = pgEnum("enrollment_status", [
  "ACTIVE",
  "EXPIRED",
  "CANCELLED",
  "PENDING",
]);

export const lessonTypeEnum = pgEnum("lesson_type", [
  "VIDEO",
  "LIVE",
  "RECORDED",
]);

export const materialScopeEnum = pgEnum("material_scope", [
  "BATCH",
  "SUBJECT",
  "CHAPTER",
  "LESSON",
]);

export const discountTypeEnum = pgEnum("discount_type", [
  "PERCENTAGE",
  "FIXED",
]);

export const batchStatusEnum = pgEnum("batch_status", [
  "DRAFT",
  "UPCOMING",
  "ACTIVE",
  "COMPLETED",
  "ARCHIVED",
]);
