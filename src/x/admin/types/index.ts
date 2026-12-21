import { Elysia, t } from "elysia";
import { Type } from "@sinclair/typebox";
import { MAX_INR, nullableIsoDate, nullableUuid, uuidParam } from "../helpers";

const MAX_INT4 = 2_147_483_647;

/// Raw TypeBox integer avoids Elysia's numeric-string union in OpenAPI,
/// which makes Scalar UI generate invalid `""` samples for integer fields.
const integer = (options: { minimum?: number; maximum?: number } = {}) =>
  Type.Integer(options);

const optionalString = (maxLength: number) =>
  t.Optional(t.String({ maxLength }));

const requiredString = (maxLength: number, minLength = 1) =>
  t.String({ minLength, maxLength });

const optionalInt = (max = MAX_INT4) =>
  t.Optional(integer({ minimum: 0, maximum: max }));

const optionalInr = t.Optional(t.Number({ minimum: 0, maximum: MAX_INR }));

const nullableInr = t.Optional(
  t.Union([t.Number({ minimum: 0, maximum: MAX_INR }), t.Null()])
);

const optionalBoolean = t.Optional(t.Boolean());

export const courseStatusSchema = t.Union([
  t.Literal("DRAFT"),
  t.Literal("PUBLISHED"),
  t.Literal("ARCHIVED"),
]);

export const lessonTypeSchema = t.Union([
  t.Literal("VIDEO"),
  t.Literal("LIVE"),
  t.Literal("RECORDED"),
]);

export const materialScopeSchema = t.Union([
  t.Literal("BATCH"),
  t.Literal("SUBJECT"),
  t.Literal("CHAPTER"),
  t.Literal("LESSON"),
]);

export const discountTypeSchema = t.Union([
  t.Literal("PERCENTAGE"),
  t.Literal("FIXED"),
]);

export const batchStatusSchema = t.Union([
  t.Literal("DRAFT"),
  t.Literal("UPCOMING"),
  t.Literal("ACTIVE"),
  t.Literal("COMPLETED"),
  t.Literal("ARCHIVED"),
]);

export const enrollmentStatusSchema = t.Union([
  t.Literal("ACTIVE"),
  t.Literal("EXPIRED"),
  t.Literal("CANCELLED"),
  t.Literal("PENDING"),
]);

export const paymentMethodSchema = t.Union([
  t.Literal("upi_gpay"),
  t.Literal("upi_phonepe"),
  t.Literal("card"),
  t.Literal("netbanking"),
  t.Literal("wallet"),
]);

export const paymentStatusSchema = t.Union([
  t.Literal("CREATED"),
  t.Literal("PENDING"),
  t.Literal("SUCCESS"),
  t.Literal("FAILED"),
  t.Literal("REFUNDED"),
  t.Literal("CANCELLED"),
]);

export const courseCreateBodySchema = t.Object({
  slug: requiredString(160),
  title: requiredString(255),
  subtitle: optionalString(500),
  overview: optionalString(20_000),
  thumbnailUrl: optionalString(500),
  bannerUrl: optionalString(500),
  category: requiredString(100),
  classLevel: requiredString(80),
  board: optionalString(100),
  language: optionalString(80),
  mediums: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 50 }), {
      minItems: 1,
      maxItems: 20,
    })
  ),
  inclusions: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 255 }), { maxItems: 50 })
  ),
  syllabus: t.Optional(
    t.Array(
      t.Object({
        title: requiredString(255),
        description: optionalString(2000),
        topics: t.Array(t.String({ minLength: 1, maxLength: 500 }), {
          maxItems: 100,
        }),
      }),
      { maxItems: 100 }
    )
  ),
  originalPrice: t.Number({ minimum: 0, maximum: MAX_INR }),
  price: t.Number({ minimum: 0, maximum: MAX_INR }),
  currency: optionalString(10),
  isFree: optionalBoolean,
  validityDays: t.Optional(integer({ minimum: 1, maximum: 36_500 })),
  validUntil: nullableIsoDate("Course enrollment validity end"),
  startDate: nullableIsoDate("Enrollment window start"),
  endDate: nullableIsoDate("Enrollment window end"),
  isPopular: optionalBoolean,
  status: t.Optional(courseStatusSchema),
  rating: t.Optional(t.Number({ minimum: 0, maximum: 5 })),
  enrolledCount: optionalInt(),
});

export const coursePatchBodySchema = t.Partial(courseCreateBodySchema);

export const subjectCreateBodySchema = t.Object({
  title: requiredString(180),
  slug: t.Optional(t.String({ minLength: 1, maxLength: 180 })),
  description: optionalString(10_000),
  iconUrl: optionalString(500),
  colorHex: optionalString(20),
  facultyId: nullableUuid("Subject faculty"),
  displayOrder: optionalInt(),
});

export const subjectPatchBodySchema = t.Partial(subjectCreateBodySchema);

export const chapterCreateBodySchema = t.Object({
  chapterNumber: integer({ minimum: 1, maximum: MAX_INT4 }),
  title: requiredString(255),
  description: optionalString(10_000),
  category: optionalString(100),
  isLocked: optionalBoolean,
  isFreePreview: optionalBoolean,
  displayOrder: optionalInt(),
});

export const chapterPatchBodySchema = t.Partial(chapterCreateBodySchema);

export const lectureCreateBodySchema = t.Object({
  lectureNumber: integer({ minimum: 1, maximum: MAX_INT4 }),
  title: requiredString(255),
  description: optionalString(10_000),
  lessonType: t.Optional(lessonTypeSchema),
  videoUrl: requiredString(1000),
  thumbnailUrl: optionalString(500),
  durationSec: optionalInt(),
  facultyId: nullableUuid("Lecture faculty"),
  slidePdfUrl: t.Optional(t.Union([t.String({ maxLength: 1000 }), t.Null()])),
  slidePdfTitle: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  slidePdfPages: t.Optional(
    t.Union([integer({ minimum: 0, maximum: MAX_INT4 }), t.Null()])
  ),
  slidePdfSizeBytes: t.Optional(
    t.Union([integer({ minimum: 0, maximum: MAX_INT4 }), t.Null()])
  ),
  isFreePreview: optionalBoolean,
  publishedAt: nullableIsoDate("Lecture publish time"),
  displayOrder: optionalInt(),
});

export const lecturePatchBodySchema = t.Partial(lectureCreateBodySchema);

export const materialCreateBodySchema = t.Object({
  title: requiredString(255),
  category: requiredString(100),
  scope: t.Optional(materialScopeSchema),
  fileUrl: requiredString(1000),
  subjectId: nullableUuid("Material subject"),
  sectionId: nullableUuid("Material chapter"),
  lessonId: nullableUuid("Material lecture"),
  pageCount: optionalInt(),
  fileSizeBytes: optionalInt(),
  isFreePreview: optionalBoolean,
  displayOrder: optionalInt(),
});

export const materialPatchBodySchema = t.Partial(materialCreateBodySchema);

export const facultyCreateBodySchema = t.Object({
  name: requiredString(150),
  title: optionalString(150),
  bio: optionalString(20_000),
  avatarUrl: optionalString(500),
  qualification: optionalString(255),
  experienceYears: optionalInt(),
  subjects: t.Optional(
    t.Array(t.String({ minLength: 1, maxLength: 120 }), { maxItems: 50 })
  ),
});

export const facultyPatchBodySchema = t.Partial(facultyCreateBodySchema);

export const courseFacultyCreateBodySchema = t.Object({
  facultyId: uuidParam("Faculty id"),
  role: optionalString(100),
  displayOrder: optionalInt(),
});

export const courseFacultyPatchBodySchema = t.Object({
  role: optionalString(100),
  displayOrder: optionalInt(),
});

export const timetableCreateBodySchema = t.Object({
  title: requiredString(255),
  dayOfWeek: optionalString(20),
  sessionDate: nullableIsoDate("Session date"),
  startTime: requiredString(20),
  endTime: requiredString(20),
  sessionType: optionalString(50),
  meetingUrl: t.Optional(t.Union([t.String({ maxLength: 1000 }), t.Null()])),
  subjectId: nullableUuid("Session subject"),
  facultyId: nullableUuid("Session faculty"),
  displayOrder: optionalInt(),
});

export const timetablePatchBodySchema = t.Partial(timetableCreateBodySchema);

export const couponCreateBodySchema = t.Object({
  code: requiredString(50),
  courseId: nullableUuid("Coupon course"),
  description: optionalString(255),
  discountType: discountTypeSchema,
  discountValue: t.Number({ minimum: 0, maximum: MAX_INR }),
  maxDiscount: nullableInr,
  minOrderAmount: optionalInr,
  maxUses: t.Optional(t.Union([integer({ minimum: 0, maximum: MAX_INT4 }), t.Null()])),
  usedCount: optionalInt(),
  isPublic: optionalBoolean,
  isActive: optionalBoolean,
  startsAt: nullableIsoDate("Coupon start time"),
  expiresAt: nullableIsoDate("Coupon expiry time"),
});

export const couponPatchBodySchema = t.Partial(couponCreateBodySchema);

export const batchCreateBodySchema = t.Object({
  name: requiredString(180),
  code: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  description: optionalString(10_000),
  startDate: nullableIsoDate("Batch start date"),
  endDate: nullableIsoDate("Batch end date"),
  status: t.Optional(batchStatusSchema),
  isActive: optionalBoolean,
});

export const batchPatchBodySchema = t.Partial(batchCreateBodySchema);

export const batchCourseCreateBodySchema = t.Object({
  courseId: uuidParam("Course id"),
  displayOrder: optionalInt(),
});

export const batchCoursePatchBodySchema = t.Object({
  displayOrder: optionalInt(),
});

export const enrollmentCreateBodySchema = t.Object({
  userId: uuidParam("User id"),
  courseId: uuidParam("Course id"),
  paymentOrderId: nullableUuid("Payment order id"),
  batchId: nullableUuid("Batch id"),
  medium: optionalString(50),
  status: t.Optional(enrollmentStatusSchema),
  enrolledAt: nullableIsoDate("Enrollment date"),
  validFrom: nullableIsoDate("Validity start"),
  validUntil: nullableIsoDate("Validity end"),
  completedLecturesCount: optionalInt(),
  totalLecturesCount: optionalInt(),
  progressPercent: t.Optional(integer({ minimum: 0, maximum: 100 })),
  lastWatchedLessonId: nullableUuid("Last watched lecture"),
  lastWatchedAt: nullableIsoDate("Last watched time"),
});

export const enrollmentPatchBodySchema = t.Object({
  paymentOrderId: nullableUuid("Payment order id"),
  batchId: nullableUuid("Batch id"),
  medium: optionalString(50),
  status: t.Optional(enrollmentStatusSchema),
  enrolledAt: nullableIsoDate("Enrollment date"),
  validFrom: nullableIsoDate("Validity start"),
  validUntil: nullableIsoDate("Validity end"),
  completedLecturesCount: optionalInt(),
  totalLecturesCount: optionalInt(),
  progressPercent: t.Optional(integer({ minimum: 0, maximum: 100 })),
  lastWatchedLessonId: nullableUuid("Last watched lecture"),
  lastWatchedAt: nullableIsoDate("Last watched time"),
});

export const paymentOrderCreateBodySchema = t.Object({
  orderNumber: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  userId: uuidParam("User id"),
  courseId: uuidParam("Course id"),
  couponId: nullableUuid("Coupon id"),
  couponCode: t.Optional(t.String({ maxLength: 50 })),
  medium: optionalString(50),
  paymentMethod: paymentMethodSchema,
  provider: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  currency: t.Optional(t.String({ minLength: 3, maxLength: 10 })),
  baseAmount: optionalInr,
  courseDiscount: optionalInr,
  couponDiscount: optionalInr,
  finalAmount: optionalInr,
  expectedTotalAmount: nullableInr,
  status: t.Optional(paymentStatusSchema),
  receiptNumber: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])),
  failureReason: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
  paidAt: nullableIsoDate("Payment time"),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const paymentOrderPatchBodySchema = t.Object({
  paymentMethod: t.Optional(paymentMethodSchema),
  medium: optionalString(50),
  provider: t.Optional(t.String({ minLength: 1, maxLength: 50 })),
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  currency: t.Optional(t.String({ minLength: 3, maxLength: 10 })),
  baseAmount: optionalInr,
  courseDiscount: optionalInr,
  couponDiscount: optionalInr,
  finalAmount: optionalInr,
  expectedTotalAmount: nullableInr,
  status: t.Optional(paymentStatusSchema),
  receiptNumber: t.Optional(t.Union([t.String({ maxLength: 64 }), t.Null()])),
  failureReason: t.Optional(t.Union([t.String({ maxLength: 500 }), t.Null()])),
  paidAt: nullableIsoDate("Payment time"),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const paymentOrderVerifyBodySchema = t.Object({
  providerOrderId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerPaymentId: t.Optional(t.Union([t.String({ maxLength: 128 }), t.Null()])),
  providerSignature: t.Optional(t.Union([t.String({ maxLength: 255 }), t.Null()])),
  receiptNumber: t.Optional(t.String({ minLength: 1, maxLength: 64 })),
  gatewayResponse: t.Optional(t.Record(t.String(), t.Unknown())),
  metadata: t.Optional(t.Record(t.String(), t.Unknown())),
});

export const idParamsSchema = t.Object({ id: uuidParam("Resource id") });
export const courseParamsSchema = t.Object({ courseId: uuidParam("Course id") });
export const subjectParamsSchema = t.Object({ subjectId: uuidParam("Subject id") });
export const chapterParamsSchema = t.Object({ chapterId: uuidParam("Chapter id") });
export const lectureParamsSchema = t.Object({ lectureId: uuidParam("Lecture id") });
export const materialParamsSchema = t.Object({ materialId: uuidParam("Material id") });
export const facultyParamsSchema = t.Object({ facultyId: uuidParam("Faculty id") });
export const courseFacultyParamsSchema = t.Object({
  assignmentId: uuidParam("Course faculty assignment id"),
});
export const timetableParamsSchema = t.Object({ sessionId: uuidParam("Timetable session id") });
export const couponParamsSchema = t.Object({ couponId: uuidParam("Coupon id") });
export const batchParamsSchema = t.Object({ batchId: uuidParam("Batch id") });
export const batchCourseParamsSchema = t.Object({
  batchCourseId: uuidParam("Batch course link id"),
});
export const enrollmentParamsSchema = t.Object({
  enrollmentId: uuidParam("Enrollment id"),
});
export const paymentOrderParamsSchema = t.Object({
  orderId: uuidParam("Payment order id"),
});

export const adminListCoursesQuerySchema = t.Object({
  search: t.Optional(t.String({ maxLength: 100 })),
  status: t.Optional(courseStatusSchema),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 100 })),
});

export type CourseCreateBody = typeof courseCreateBodySchema.static;
export type CoursePatchBody = typeof coursePatchBodySchema.static;
export type SubjectCreateBody = typeof subjectCreateBodySchema.static;
export type SubjectPatchBody = typeof subjectPatchBodySchema.static;
export type ChapterCreateBody = typeof chapterCreateBodySchema.static;
export type ChapterPatchBody = typeof chapterPatchBodySchema.static;
export type LectureCreateBody = typeof lectureCreateBodySchema.static;
export type LecturePatchBody = typeof lecturePatchBodySchema.static;
export type MaterialCreateBody = typeof materialCreateBodySchema.static;
export type MaterialPatchBody = typeof materialPatchBodySchema.static;
export type FacultyCreateBody = typeof facultyCreateBodySchema.static;
export type FacultyPatchBody = typeof facultyPatchBodySchema.static;
export type CourseFacultyCreateBody =
  typeof courseFacultyCreateBodySchema.static;
export type CourseFacultyPatchBody =
  typeof courseFacultyPatchBodySchema.static;
export type TimetableCreateBody = typeof timetableCreateBodySchema.static;
export type TimetablePatchBody = typeof timetablePatchBodySchema.static;
export type CouponCreateBody = typeof couponCreateBodySchema.static;
export type CouponPatchBody = typeof couponPatchBodySchema.static;
export type BatchCreateBody = typeof batchCreateBodySchema.static;
export type BatchPatchBody = typeof batchPatchBodySchema.static;
export type BatchCourseCreateBody =
  typeof batchCourseCreateBodySchema.static;
export type BatchCoursePatchBody = typeof batchCoursePatchBodySchema.static;
export type EnrollmentCreateBody = typeof enrollmentCreateBodySchema.static;
export type EnrollmentPatchBody = typeof enrollmentPatchBodySchema.static;
export type PaymentOrderCreateBody =
  typeof paymentOrderCreateBodySchema.static;
export type PaymentOrderPatchBody =
  typeof paymentOrderPatchBodySchema.static;
export type PaymentOrderVerifyBody =
  typeof paymentOrderVerifyBodySchema.static;
export type AdminListCoursesQuery =
  typeof adminListCoursesQuerySchema.static;

export const adminModelType = new Elysia().model({
  "admin.course.create": courseCreateBodySchema,
  "admin.course.patch": coursePatchBodySchema,
  "admin.course.params": courseParamsSchema,
  "admin.subject.create": subjectCreateBodySchema,
  "admin.subject.patch": subjectPatchBodySchema,
  "admin.subject.params": subjectParamsSchema,
  "admin.chapter.create": chapterCreateBodySchema,
  "admin.chapter.patch": chapterPatchBodySchema,
  "admin.chapter.params": chapterParamsSchema,
  "admin.lecture.create": lectureCreateBodySchema,
  "admin.lecture.patch": lecturePatchBodySchema,
  "admin.lecture.params": lectureParamsSchema,
  "admin.material.create": materialCreateBodySchema,
  "admin.material.patch": materialPatchBodySchema,
  "admin.material.params": materialParamsSchema,
  "admin.faculty.create": facultyCreateBodySchema,
  "admin.faculty.patch": facultyPatchBodySchema,
  "admin.faculty.params": facultyParamsSchema,
  "admin.courseFaculty.create": courseFacultyCreateBodySchema,
  "admin.courseFaculty.patch": courseFacultyPatchBodySchema,
  "admin.courseFaculty.params": courseFacultyParamsSchema,
  "admin.timetable.create": timetableCreateBodySchema,
  "admin.timetable.patch": timetablePatchBodySchema,
  "admin.timetable.params": timetableParamsSchema,
  "admin.coupon.create": couponCreateBodySchema,
  "admin.coupon.patch": couponPatchBodySchema,
  "admin.coupon.params": couponParamsSchema,
  "admin.batch.create": batchCreateBodySchema,
  "admin.batch.patch": batchPatchBodySchema,
  "admin.batch.params": batchParamsSchema,
  "admin.batchCourse.create": batchCourseCreateBodySchema,
  "admin.batchCourse.patch": batchCoursePatchBodySchema,
  "admin.batchCourse.params": batchCourseParamsSchema,
  "admin.enrollment.create": enrollmentCreateBodySchema,
  "admin.enrollment.patch": enrollmentPatchBodySchema,
  "admin.enrollment.params": enrollmentParamsSchema,
  "admin.paymentOrder.create": paymentOrderCreateBodySchema,
  "admin.paymentOrder.patch": paymentOrderPatchBodySchema,
  "admin.paymentOrder.verify": paymentOrderVerifyBodySchema,
  "admin.paymentOrder.params": paymentOrderParamsSchema,
  "admin.courses.list.query": adminListCoursesQuerySchema,
});
