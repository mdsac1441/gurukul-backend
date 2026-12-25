import { Elysia, t } from "elysia";

export const UUID_PATTERN =
  "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$";

const COURSE_LOOKUP_PATTERN = "^[A-Za-z0-9][A-Za-z0-9_-]{0,159}$";

const uuidString = (maxLength = 36) =>
  t.String({
    minLength: 36,
    maxLength,
    pattern: UUID_PATTERN,
  });

const courseLookupParam = (name: string) =>
  t.String({
    minLength: 1,
    maxLength: 160,
    pattern: COURSE_LOOKUP_PATTERN,
    description: `${name} can be a UUID or course slug`,
  });

export const listCoursesQuerySchema = t.Object({
  search: t.Optional(t.String({ maxLength: 100 })),
  category: t.Optional(t.String({ maxLength: 100 })),
  classLevel: t.Optional(t.String({ maxLength: 80 })),
  board: t.Optional(t.String({ maxLength: 100 })),
  language: t.Optional(t.String({ maxLength: 80 })),
  popular: t.Optional(t.BooleanString()),
  isFree: t.Optional(t.BooleanString()),
  sortBy: t.Optional(
    t.Union([
      t.Literal("popular"),
      t.Literal("price_asc"),
      t.Literal("price_desc"),
      t.Literal("newest"),
    ])
  ),
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
});

export const courseDetailParamsSchema = t.Object({
  courseIdOrSlug: courseLookupParam("courseIdOrSlug"),
});

export const myEnrollmentParamsSchema = t.Object({
  courseOrEnrollmentId: courseLookupParam("courseOrEnrollmentId"),
});

export const subjectChaptersParamsSchema = t.Object({
  courseOrEnrollmentId: courseLookupParam("courseOrEnrollmentId"),
  subjectId: uuidString(),
});

export const subjectChaptersQuerySchema = t.Object({
  category: t.Optional(t.String({ maxLength: 100 })),
  search: t.Optional(t.String({ maxLength: 100 })),
});

export const chapterParamsSchema = t.Object({
  chapterId: uuidString(),
});

export const lectureParamsSchema = t.Object({
  lectureId: uuidString(),
});

export const studyMaterialsQuerySchema = t.Object({
  subjectId: t.Optional(uuidString()),
  chapterId: t.Optional(uuidString()),
  category: t.Optional(t.String({ maxLength: 100 })),
  scope: t.Optional(
    t.Union([
      t.Literal("BATCH"),
      t.Literal("SUBJECT"),
      t.Literal("CHAPTER"),
      t.Literal("LESSON"),
    ])
  ),
  search: t.Optional(t.String({ maxLength: 100 })),
});

export const materialParamsSchema = t.Object({
  materialId: uuidString(),
});

export const materialCompletionBodySchema = t.Object({
  isCompleted: t.Boolean(),
});

export const lectureProgressBodySchema = t.Object({
  enrollmentId: t.Optional(uuidString()),
  batchId: t.Optional(uuidString()),
  currentTimeSec: t.Optional(
    t.Integer({ minimum: 0, maximum: 2_147_483_647 })
  ),
  durationSec: t.Optional(t.Integer({ minimum: 0, maximum: 2_147_483_647 })),
  watchedPercent: t.Optional(t.Integer({ minimum: 0, maximum: 100 })),
  isCompleted: t.Optional(t.Boolean()),
});

export type ListCoursesQuery = typeof listCoursesQuerySchema.static;
export type SubjectChaptersQuery = typeof subjectChaptersQuerySchema.static;
export type StudyMaterialsQuery = typeof studyMaterialsQuerySchema.static;
export type MaterialCompletionBody =
  typeof materialCompletionBodySchema.static;
export type LectureProgressBody = typeof lectureProgressBodySchema.static;

export const courseModelType = new Elysia().model({
  "course.list.query": listCoursesQuerySchema,
  "course.detail.params": courseDetailParamsSchema,
  "course.enrollment.params": myEnrollmentParamsSchema,
  "course.subjectChapters.params": subjectChaptersParamsSchema,
  "course.subjectChapters.query": subjectChaptersQuerySchema,
  "course.chapter.params": chapterParamsSchema,
  "course.lecture.params": lectureParamsSchema,
  "course.material.params": materialParamsSchema,
  "course.materialCompletion.body": materialCompletionBodySchema,
  "course.materials.query": studyMaterialsQuerySchema,
  "course.progress.body": lectureProgressBodySchema,
});
