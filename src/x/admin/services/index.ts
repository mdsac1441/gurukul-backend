import AdminRepository from "../repositories";
import PaymentRepository from "../../payment/repositories";
import {
  generateOrderNumber,
  generateReceiptNumber,
} from "../../payment/helpers";
import {
  AppHttpError,
  assertAdminPermission,
  assertDateRange,
  calculateDiscountPercent,
  ensurePatchNotEmpty,
  formatCoupon,
  formatCourse,
  formatPaymentOrder,
  normalizeCode,
  normalizeCurrency,
  normalizeSlug,
  normalizeStringArray,
  normalizeSyllabus,
  optionalText,
  parseOptionalDate,
  requiredText,
  runDb,
  slugify,
  toPaise,
  type AdminContext,
} from "../helpers";
import type {
  BatchCourseCreateBody,
  BatchCoursePatchBody,
  BatchCreateBody,
  BatchPatchBody,
  ChapterCreateBody,
  ChapterPatchBody,
  CouponCreateBody,
  CouponPatchBody,
  CourseCreateBody,
  CourseFacultyCreateBody,
  CourseFacultyPatchBody,
  CoursePatchBody,
  EnrollmentCreateBody,
  EnrollmentPatchBody,
  FacultyCreateBody,
  FacultyPatchBody,
  LectureCreateBody,
  LecturePatchBody,
  MaterialCreateBody,
  MaterialPatchBody,
  PaymentOrderCreateBody,
  PaymentOrderPatchBody,
  PaymentOrderVerifyBody,
  SubjectCreateBody,
  SubjectPatchBody,
  TimetableCreateBody,
  TimetablePatchBody,
} from "../types";

const now = () => new Date();

const ensureCourse = async (courseId: string) => {
  const course = await AdminRepository.findCourseById(courseId);
  if (!course) throw new AppHttpError(404, "Course not found");
  return course;
};

const ensureFaculty = async (facultyId: string) => {
  const faculty = await AdminRepository.findFacultyById(facultyId);
  if (!faculty) throw new AppHttpError(404, "Faculty not found");
  return faculty;
};

const ensureSubject = async (subjectId: string) => {
  const subject = await AdminRepository.findSubjectById(subjectId);
  if (!subject) throw new AppHttpError(404, "Subject not found");
  return subject;
};

const ensureChapter = async (chapterId: string) => {
  const chapter = await AdminRepository.findChapterById(chapterId);
  if (!chapter) throw new AppHttpError(404, "Chapter not found");
  return chapter;
};

const ensureLecture = async (lectureId: string) => {
  const lecture = await AdminRepository.findLectureById(lectureId);
  if (!lecture) throw new AppHttpError(404, "Lecture not found");
  return lecture;
};

const ensureBatch = async (batchId: string) => {
  const batch = await AdminRepository.findBatchById(batchId);
  if (!batch) throw new AppHttpError(404, "Batch not found");
  return batch;
};

const normalizeMediumForCourse = (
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

const buildCourseCreateValues = (input: CourseCreateBody) => {
  const slug = normalizeSlug(input.slug);
  const title = requiredText(input.title, "title", 255);
  const category = requiredText(input.category, "category", 100);
  const classLevel = requiredText(input.classLevel, "classLevel", 80);
  const originalPricePaise = toPaise(input.originalPrice, "originalPrice");
  const isFree = input.isFree ?? false;
  const pricePaise = isFree ? 0 : toPaise(input.price, "price");
  if (pricePaise > originalPricePaise) {
    throw new AppHttpError(400, "price cannot exceed originalPrice");
  }
  const language = optionalText(input.language, "language", 80, "Hinglish");
  const mediums = input.mediums
    ? normalizeStringArray(input.mediums, "mediums", {
        maxItems: 20,
        maxLength: 50,
      })
    : [language];
  const startDate = parseOptionalDate(input.startDate, "startDate") ?? null;
  const endDate = parseOptionalDate(input.endDate, "endDate") ?? null;
  assertDateRange(startDate, endDate, "startDate", "endDate");
  const validUntil = parseOptionalDate(input.validUntil, "validUntil") ?? null;

  return {
    slug,
    title,
    subtitle: optionalText(input.subtitle, "subtitle", 500),
    description: optionalText(input.overview, "overview", 20_000),
    thumbnailUrl: optionalText(input.thumbnailUrl, "thumbnailUrl", 500),
    bannerUrl: optionalText(input.bannerUrl, "bannerUrl", 500),
    category,
    classLevel,
    board: optionalText(input.board, "board", 100, "All Boards"),
    language,
    mediums,
    inclusions: input.inclusions
      ? normalizeStringArray(input.inclusions, "inclusions", {
          maxItems: 50,
          maxLength: 255,
        })
      : [],
    syllabus: input.syllabus ? normalizeSyllabus(input.syllabus) : [],
    originalPricePaise,
    pricePaise,
    currency: normalizeCurrency(input.currency),
    isFree,
    validityDays: input.validityDays ?? 365,
    validUntil,
    startDate,
    endDate,
    isPopular: input.isPopular ?? false,
    status: input.status ?? "PUBLISHED",
    rating: input.rating ?? 0,
    enrolledCount: input.enrolledCount ?? 0,
  };
};

const buildCoursePatchValues = (
  input: CoursePatchBody,
  existing: NonNullable<Awaited<ReturnType<typeof AdminRepository.findCourseById>>>
) => {
  const values: Record<string, unknown> = {};

  if (input.slug !== undefined) values.slug = normalizeSlug(input.slug);
  if (input.title !== undefined) values.title = requiredText(input.title, "title", 255);
  if (input.subtitle !== undefined) {
    values.subtitle = optionalText(input.subtitle, "subtitle", 500);
  }
  if (input.overview !== undefined) {
    values.description = optionalText(input.overview, "overview", 20_000);
  }
  if (input.thumbnailUrl !== undefined) {
    values.thumbnailUrl = optionalText(input.thumbnailUrl, "thumbnailUrl", 500);
  }
  if (input.bannerUrl !== undefined) {
    values.bannerUrl = optionalText(input.bannerUrl, "bannerUrl", 500);
  }
  if (input.category !== undefined) {
    values.category = requiredText(input.category, "category", 100);
  }
  if (input.classLevel !== undefined) {
    values.classLevel = requiredText(input.classLevel, "classLevel", 80);
  }
  if (input.board !== undefined) {
    values.board = optionalText(input.board, "board", 100, "All Boards");
  }
  if (input.language !== undefined) {
    values.language = optionalText(input.language, "language", 80, "Hinglish");
  }
  if (input.mediums !== undefined) {
    values.mediums = normalizeStringArray(input.mediums, "mediums", {
      maxItems: 20,
      maxLength: 50,
    });
  }
  if (input.inclusions !== undefined) {
    values.inclusions = normalizeStringArray(input.inclusions, "inclusions", {
      maxItems: 50,
      maxLength: 255,
    });
  }
  if (input.syllabus !== undefined) {
    values.syllabus = normalizeSyllabus(input.syllabus);
  }

  if (
    input.originalPrice !== undefined ||
    input.price !== undefined ||
    input.isFree !== undefined
  ) {
    const isFree = input.isFree ?? existing.isFree;
    const originalPricePaise =
      input.originalPrice !== undefined
        ? toPaise(input.originalPrice, "originalPrice")
        : existing.originalPricePaise;
    const pricePaise = isFree
      ? 0
      : input.price !== undefined
        ? toPaise(input.price, "price")
        : existing.pricePaise;
    if (pricePaise > originalPricePaise) {
      throw new AppHttpError(400, "price cannot exceed originalPrice");
    }
    values.originalPricePaise = originalPricePaise;
    values.pricePaise = pricePaise;
    values.isFree = isFree;
  }

  if (input.currency !== undefined) {
    values.currency = normalizeCurrency(input.currency);
  }
  if (input.validityDays !== undefined) values.validityDays = input.validityDays;

  if (input.validUntil !== undefined) {
    values.validUntil = parseOptionalDate(input.validUntil, "validUntil");
  }
  if (input.startDate !== undefined) {
    values.startDate = parseOptionalDate(input.startDate, "startDate");
  }
  if (input.endDate !== undefined) {
    values.endDate = parseOptionalDate(input.endDate, "endDate");
  }
  if (input.startDate !== undefined || input.endDate !== undefined) {
    assertDateRange(
      (values.startDate as Date | null | undefined) ?? existing.startDate,
      (values.endDate as Date | null | undefined) ?? existing.endDate,
      "startDate",
      "endDate"
    );
  }

  if (input.isPopular !== undefined) values.isPopular = input.isPopular;
  if (input.status !== undefined) values.status = input.status;
  if (input.rating !== undefined) values.rating = input.rating;
  if (input.enrolledCount !== undefined) {
    values.enrolledCount = input.enrolledCount;
  }

  return values;
};

export const listAdminCoursesService = async (
  admin: AdminContext,
  query: { search?: string; status?: "DRAFT" | "PUBLISHED" | "ARCHIVED"; page?: number; limit?: number }
) => {
  assertAdminPermission(admin, "course:manage");
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  if (!Number.isInteger(page) || page < 1 || page > 10_000) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppHttpError(400, "Invalid limit");
  }
  const { rows, total } = await AdminRepository.listAdminCourses({
    search: query.search?.trim() || undefined,
    status: query.status,
    page,
    limit,
  });
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    courses: rows.map(formatCourse),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
};

export const getAdminCourseBundleService = async (
  admin: AdminContext,
  courseId: string
) => {
  assertAdminPermission(admin, "course:manage");
  const course = await AdminRepository.findCourseById(courseId);
  if (!course) throw new AppHttpError(404, "Course not found");
  const bundle = await AdminRepository.findAdminCourseBundle(courseId);
  return {
    course: formatCourse(course),
    subjects: bundle.subjects,
    chapters: bundle.sections,
    lectures: bundle.lessons,
    materials: bundle.materials,
    timetable: bundle.timetable,
    facultyAssignments: bundle.facultyAssignments.map((row) => ({
      ...row.assignment,
      faculty: row.faculty,
    })),
    coupons: bundle.coupons.map(formatCoupon),
    batchLinks: bundle.batchLinks.map((row) => ({
      ...row.link,
      batch: row.batch,
    })),
  };
};

export const createCourseService = async (
  admin: AdminContext,
  input: CourseCreateBody
) => {
  assertAdminPermission(admin, "course:manage");
  const values = buildCourseCreateValues(input);
  const existing = await AdminRepository.findCourseBySlug(values.slug, true);
  if (existing) throw new AppHttpError(409, "Course slug already exists");
  const course = await runDb(
    () => AdminRepository.createCourse(values),
    "Course"
  );
  return formatCourse(course);
};

export const updateCourseService = async (
  admin: AdminContext,
  courseId: string,
  input: CoursePatchBody | CourseCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "course:manage");
  const existing = await AdminRepository.findCourseById(courseId);
  if (!existing) throw new AppHttpError(404, "Course not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = buildCourseCreateValues(input as CourseCreateBody) as Record<
      string,
      unknown
    >;
    values.enrolledCount =
      (input as CourseCreateBody).enrolledCount ?? existing.enrolledCount;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    values = buildCoursePatchValues(input as CoursePatchBody, existing);
  }

  if (typeof values.slug === "string" && values.slug !== existing.slug) {
    const duplicate = await AdminRepository.findCourseBySlug(values.slug, true);
    if (duplicate && duplicate.id !== existing.id) {
      throw new AppHttpError(409, "Course slug already exists");
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateCourse(courseId, values),
    "Course"
  );
  if (!updated) throw new AppHttpError(404, "Course not found");
  await AdminRepository.refreshCourseStats(courseId);
  const refreshed = await AdminRepository.findCourseById(courseId);
  return formatCourse(refreshed ?? updated);
};

export const deleteCourseService = async (
  admin: AdminContext,
  courseId: string
) => {
  assertAdminPermission(admin, "course:manage");
  const course = await AdminRepository.findCourseById(courseId);
  if (!course) throw new AppHttpError(404, "Course not found");

  await AdminRepository.softDeleteCourse(courseId);
  await Promise.all([
    AdminRepository.softDeleteSubjectsByCourse(courseId),
    AdminRepository.softDeleteSectionsByCourse(courseId),
    AdminRepository.softDeleteLessonsByCourse(courseId),
    AdminRepository.softDeleteMaterialsByCourse(courseId),
    AdminRepository.softDeleteTimetableByCourse(courseId),
    AdminRepository.softDeleteCouponsByCourse(courseId),
    AdminRepository.hardDeleteCourseFacultiesByCourse(courseId),
    AdminRepository.hardDeleteBatchCoursesByCourse(courseId),
  ]);

  return { id: courseId, deleted: true };
};

/// Subjects

const buildSubjectCreateValues = async (
  courseId: string,
  input: SubjectCreateBody,
  excludeId?: string
) => {
  await ensureCourse(courseId);
  const title = requiredText(input.title, "title", 180);
  const slug = input.slug ? normalizeSlug(input.slug) : slugify(title, 180);
  const duplicate = await AdminRepository.findSubjectByCourseAndSlug(
    courseId,
    slug,
    true
  );
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppHttpError(409, "Subject slug already exists in this course");
  }
  const facultyId = input.facultyId ?? null;
  if (facultyId) await ensureFaculty(facultyId);
  return {
    courseId,
    facultyId,
    title,
    slug,
    description: optionalText(input.description, "description", 10_000),
    iconUrl: optionalText(input.iconUrl, "iconUrl", 500),
    colorHex: optionalText(input.colorHex, "colorHex", 20, "#2563EB"),
    displayOrder: input.displayOrder ?? 0,
  };
};

export const createSubjectService = async (
  admin: AdminContext,
  courseId: string,
  input: SubjectCreateBody
) => {
  assertAdminPermission(admin, "course:manage");
  const values = await buildSubjectCreateValues(courseId, input);
  return runDb(() => AdminRepository.createSubject(values), "Subject");
};

export const updateSubjectService = async (
  admin: AdminContext,
  subjectId: string,
  input: SubjectPatchBody | SubjectCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "course:manage");
  const existing = await AdminRepository.findSubjectById(subjectId);
  if (!existing) throw new AppHttpError(404, "Subject not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildSubjectCreateValues(
      existing.courseId,
      input as SubjectCreateBody,
      existing.id
    )) as Record<string, unknown>;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as SubjectPatchBody;
    values = {};
    if (patch.title !== undefined) {
      values.title = requiredText(patch.title, "title", 180);
    }
    if (patch.slug !== undefined) values.slug = normalizeSlug(patch.slug);
    if (patch.description !== undefined) {
      values.description = optionalText(patch.description, "description", 10_000);
    }
    if (patch.iconUrl !== undefined) {
      values.iconUrl = optionalText(patch.iconUrl, "iconUrl", 500);
    }
    if (patch.colorHex !== undefined) {
      values.colorHex = optionalText(patch.colorHex, "colorHex", 20, "#2563EB");
    }
    if (patch.displayOrder !== undefined) values.displayOrder = patch.displayOrder;
    if (patch.facultyId !== undefined) {
      if (patch.facultyId === null) {
        values.facultyId = null;
      } else {
        await ensureFaculty(patch.facultyId);
        values.facultyId = patch.facultyId;
      }
    }
  }

  if (typeof values.slug === "string" && values.slug !== existing.slug) {
    const duplicate = await AdminRepository.findSubjectByCourseAndSlug(
      existing.courseId,
      values.slug,
      true
    );
    if (duplicate && duplicate.id !== existing.id) {
      throw new AppHttpError(409, "Subject slug already exists in this course");
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateSubject(subjectId, values),
    "Subject"
  );
  if (!updated) throw new AppHttpError(404, "Subject not found");
  return updated;
};

export const deleteSubjectService = async (
  admin: AdminContext,
  subjectId: string
) => {
  assertAdminPermission(admin, "course:manage");
  const subject = await AdminRepository.findSubjectById(subjectId);
  if (!subject) throw new AppHttpError(404, "Subject not found");

  await AdminRepository.softDeleteSubject(subjectId);
  await Promise.all([
    AdminRepository.softDeleteSectionsBySubject(subjectId),
    AdminRepository.softDeleteLessonsBySubject(subjectId),
    AdminRepository.softDeleteMaterialsBySubject(subjectId),
    AdminRepository.setTimetableSubjectNull(subjectId),
  ]);
  await AdminRepository.refreshCourseStats(subject.courseId);
  return { id: subjectId, deleted: true };
};

/// Chapters

const buildChapterCreateValues = async (
  subjectId: string,
  input: ChapterCreateBody,
  excludeId?: string
) => {
  const subject = await ensureSubject(subjectId);
  const chapterNumber = input.chapterNumber;
  const duplicate = await AdminRepository.findChapterBySubjectAndNumber(
    subjectId,
    chapterNumber,
    true
  );
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppHttpError(
      409,
      "Chapter number already exists in this subject"
    );
  }
  return {
    courseId: subject.courseId,
    subjectId,
    chapterNumber,
    title: requiredText(input.title, "title", 255),
    description: optionalText(input.description, "description", 10_000),
    category: optionalText(input.category, "category", 100, "Core"),
    isLocked: input.isLocked ?? false,
    isFreePreview: input.isFreePreview ?? false,
    displayOrder: input.displayOrder ?? 0,
  };
};

export const createChapterService = async (
  admin: AdminContext,
  subjectId: string,
  input: ChapterCreateBody
) => {
  assertAdminPermission(admin, "course:manage");
  const values = await buildChapterCreateValues(subjectId, input);
  return runDb(() => AdminRepository.createChapter(values), "Chapter");
};

export const updateChapterService = async (
  admin: AdminContext,
  chapterId: string,
  input: ChapterPatchBody | ChapterCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "course:manage");
  const existing = await AdminRepository.findChapterById(chapterId);
  if (!existing) throw new AppHttpError(404, "Chapter not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildChapterCreateValues(
      existing.subjectId,
      input as ChapterCreateBody,
      existing.id
    )) as Record<string, unknown>;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as ChapterPatchBody;
    values = {};
    if (patch.chapterNumber !== undefined) {
      values.chapterNumber = patch.chapterNumber;
    }
    if (patch.title !== undefined) {
      values.title = requiredText(patch.title, "title", 255);
    }
    if (patch.description !== undefined) {
      values.description = optionalText(patch.description, "description", 10_000);
    }
    if (patch.category !== undefined) {
      values.category = optionalText(patch.category, "category", 100, "Core");
    }
    if (patch.isLocked !== undefined) values.isLocked = patch.isLocked;
    if (patch.isFreePreview !== undefined) {
      values.isFreePreview = patch.isFreePreview;
    }
    if (patch.displayOrder !== undefined) values.displayOrder = patch.displayOrder;
  }

  if (
    typeof values.chapterNumber === "number" &&
    values.chapterNumber !== existing.chapterNumber
  ) {
    const duplicate = await AdminRepository.findChapterBySubjectAndNumber(
      existing.subjectId,
      values.chapterNumber,
      true
    );
    if (duplicate && duplicate.id !== existing.id) {
      throw new AppHttpError(
        409,
        "Chapter number already exists in this subject"
      );
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateChapter(chapterId, values),
    "Chapter"
  );
  if (!updated) throw new AppHttpError(404, "Chapter not found");
  return updated;
};

export const deleteChapterService = async (
  admin: AdminContext,
  chapterId: string
) => {
  assertAdminPermission(admin, "course:manage");
  const chapter = await AdminRepository.findChapterById(chapterId);
  if (!chapter) throw new AppHttpError(404, "Chapter not found");

  await AdminRepository.softDeleteChapter(chapterId);
  await Promise.all([
    AdminRepository.softDeleteLessonsBySection(chapterId),
    AdminRepository.softDeleteMaterialsBySection(chapterId),
  ]);
  await AdminRepository.refreshCourseStats(chapter.courseId);
  return { id: chapterId, deleted: true };
};

/// Lectures

const buildLectureCreateValues = async (
  chapterId: string,
  input: LectureCreateBody,
  excludeId?: string
) => {
  const chapter = await ensureChapter(chapterId);
  const subject = await ensureSubject(chapter.subjectId);
  const duplicate = await AdminRepository.findLectureBySectionAndNumber(
    chapterId,
    input.lectureNumber,
    false
  );
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppHttpError(
      409,
      "Lecture number already exists in this chapter"
    );
  }

  let facultyId: string | null;
  if (input.facultyId !== undefined) {
    facultyId = input.facultyId;
    if (facultyId) await ensureFaculty(facultyId);
  } else {
    facultyId = subject.facultyId ?? null;
  }

  const publishedAt =
    parseOptionalDate(input.publishedAt, "publishedAt") ?? now();

  return {
    courseId: chapter.courseId,
    subjectId: chapter.subjectId,
    sectionId: chapter.id,
    facultyId,
    lectureNumber: input.lectureNumber,
    title: requiredText(input.title, "title", 255),
    description: optionalText(input.description, "description", 10_000),
    lessonType: input.lessonType ?? "VIDEO",
    videoUrl: requiredText(input.videoUrl, "videoUrl", 1000),
    thumbnailUrl: optionalText(input.thumbnailUrl, "thumbnailUrl", 500),
    durationSec: input.durationSec ?? 0,
    slidePdfUrl: input.slidePdfUrl ?? null,
    slidePdfTitle: input.slidePdfTitle ?? null,
    slidePdfPages: input.slidePdfPages ?? null,
    slidePdfSizeBytes: input.slidePdfSizeBytes ?? null,
    isFreePreview: input.isFreePreview ?? false,
    publishedAt,
    displayOrder: input.displayOrder ?? 0,
  };
};

export const createLectureService = async (
  admin: AdminContext,
  chapterId: string,
  input: LectureCreateBody
) => {
  assertAdminPermission(admin, "course:manage");
  const values = await buildLectureCreateValues(chapterId, input);
  const lecture = await runDb(
    () => AdminRepository.createLecture(values),
    "Lecture"
  );
  await AdminRepository.refreshCourseStats(lecture.courseId);
  return lecture;
};

export const updateLectureService = async (
  admin: AdminContext,
  lectureId: string,
  input: LecturePatchBody | LectureCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "course:manage");
  const existing = await AdminRepository.findLectureById(lectureId);
  if (!existing) throw new AppHttpError(404, "Lecture not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildLectureCreateValues(
      existing.sectionId,
      input as LectureCreateBody,
      existing.id
    )) as Record<string, unknown>;
    values.courseId = existing.courseId;
    values.subjectId = existing.subjectId;
    values.sectionId = existing.sectionId;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as LecturePatchBody;
    values = {};
    if (patch.lectureNumber !== undefined) {
      values.lectureNumber = patch.lectureNumber;
    }
    if (patch.title !== undefined) {
      values.title = requiredText(patch.title, "title", 255);
    }
    if (patch.description !== undefined) {
      values.description = optionalText(patch.description, "description", 10_000);
    }
    if (patch.lessonType !== undefined) values.lessonType = patch.lessonType;
    if (patch.videoUrl !== undefined) {
      values.videoUrl = requiredText(patch.videoUrl, "videoUrl", 1000);
    }
    if (patch.thumbnailUrl !== undefined) {
      values.thumbnailUrl = optionalText(patch.thumbnailUrl, "thumbnailUrl", 500);
    }
    if (patch.durationSec !== undefined) values.durationSec = patch.durationSec;
    if (patch.facultyId !== undefined) {
      if (patch.facultyId === null) {
        values.facultyId = null;
      } else {
        await ensureFaculty(patch.facultyId);
        values.facultyId = patch.facultyId;
      }
    }
    if (patch.slidePdfUrl !== undefined) values.slidePdfUrl = patch.slidePdfUrl;
    if (patch.slidePdfTitle !== undefined) {
      values.slidePdfTitle = patch.slidePdfTitle;
    }
    if (patch.slidePdfPages !== undefined) {
      values.slidePdfPages = patch.slidePdfPages;
    }
    if (patch.slidePdfSizeBytes !== undefined) {
      values.slidePdfSizeBytes = patch.slidePdfSizeBytes;
    }
    if (patch.isFreePreview !== undefined) {
      values.isFreePreview = patch.isFreePreview;
    }
    if (patch.publishedAt !== undefined) {
      values.publishedAt =
        parseOptionalDate(patch.publishedAt, "publishedAt") ?? now();
    }
    if (patch.displayOrder !== undefined) values.displayOrder = patch.displayOrder;
  }

  if (
    typeof values.lectureNumber === "number" &&
    values.lectureNumber !== existing.lectureNumber
  ) {
    const duplicate = await AdminRepository.findLectureBySectionAndNumber(
      existing.sectionId,
      values.lectureNumber,
      false
    );
    if (duplicate && duplicate.id !== existing.id) {
      throw new AppHttpError(
        409,
        "Lecture number already exists in this chapter"
      );
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateLecture(lectureId, values),
    "Lecture"
  );
  if (!updated) throw new AppHttpError(404, "Lecture not found");
  await AdminRepository.refreshCourseStats(existing.courseId);
  return updated;
};

export const deleteLectureService = async (
  admin: AdminContext,
  lectureId: string
) => {
  assertAdminPermission(admin, "course:manage");
  const lecture = await AdminRepository.findLectureById(lectureId);
  if (!lecture) throw new AppHttpError(404, "Lecture not found");

  await AdminRepository.softDeleteLecture(lectureId);
  await AdminRepository.softDeleteMaterialsByLesson(lectureId);
  await AdminRepository.refreshCourseStats(lecture.courseId);
  return { id: lectureId, deleted: true };
};

/// Materials

const resolveMaterialHierarchy = async (
  courseId: string,
  input: MaterialCreateBody | MaterialPatchBody,
  existing?: {
    subjectId: string | null;
    sectionId: string | null;
    lessonId: string | null;
    scope: "BATCH" | "SUBJECT" | "CHAPTER" | "LESSON";
  }
) => {
  let subjectId =
    input.subjectId !== undefined ? input.subjectId : existing?.subjectId ?? null;
  let sectionId =
    input.sectionId !== undefined ? input.sectionId : existing?.sectionId ?? null;
  let lessonId =
    input.lessonId !== undefined ? input.lessonId : existing?.lessonId ?? null;

  if (lessonId) {
    const lecture = await AdminRepository.findLectureById(lessonId);
    if (!lecture || lecture.courseId !== courseId) {
      throw new AppHttpError(400, "lessonId does not belong to this course");
    }
    if (sectionId && sectionId !== lecture.sectionId) {
      throw new AppHttpError(400, "sectionId does not match the lecture chapter");
    }
    if (subjectId && subjectId !== lecture.subjectId) {
      throw new AppHttpError(400, "subjectId does not match the lecture subject");
    }
    sectionId = lecture.sectionId;
    subjectId = lecture.subjectId;
  } else if (sectionId) {
    const chapter = await AdminRepository.findChapterById(sectionId);
    if (!chapter || chapter.courseId !== courseId) {
      throw new AppHttpError(400, "sectionId does not belong to this course");
    }
    if (subjectId && subjectId !== chapter.subjectId) {
      throw new AppHttpError(400, "subjectId does not match the chapter subject");
    }
    subjectId = chapter.subjectId;
  } else if (subjectId) {
    const subject = await AdminRepository.findSubjectById(subjectId);
    if (!subject || subject.courseId !== courseId) {
      throw new AppHttpError(400, "subjectId does not belong to this course");
    }
  }

  const category = input.category?.trim().toUpperCase();
  const scope =
    input.scope ??
    (category === "DPP" ? "CHAPTER" : existing?.scope ?? "CHAPTER");

  if (scope === "BATCH") {
    subjectId = null;
    sectionId = null;
    lessonId = null;
  }
  if (scope === "SUBJECT" && !subjectId) {
    throw new AppHttpError(400, "subjectId is required for SUBJECT materials");
  }
  if (scope === "CHAPTER" && !sectionId) {
    throw new AppHttpError(400, "sectionId is required for CHAPTER materials");
  }
  if (scope === "LESSON" && !lessonId) {
    throw new AppHttpError(400, "lessonId is required for LESSON materials");
  }

  return { subjectId, sectionId, lessonId, scope };
};

const buildMaterialCreateValues = async (
  courseId: string,
  input: MaterialCreateBody
) => {
  await ensureCourse(courseId);
  const hierarchy = await resolveMaterialHierarchy(courseId, input);
  return {
    courseId,
    subjectId: hierarchy.subjectId,
    sectionId: hierarchy.sectionId,
    lessonId: hierarchy.lessonId,
    title: requiredText(input.title, "title", 255),
    category: requiredText(input.category, "category", 100),
    scope: hierarchy.scope,
    fileUrl: requiredText(input.fileUrl, "fileUrl", 1000),
    pageCount: input.pageCount ?? 0,
    fileSizeBytes: input.fileSizeBytes ?? 0,
    isFreePreview: input.isFreePreview ?? false,
    displayOrder: input.displayOrder ?? 0,
  };
};

export const createMaterialService = async (
  admin: AdminContext,
  courseId: string,
  input: MaterialCreateBody
) => {
  assertAdminPermission(admin, "material:manage");
  const values = await buildMaterialCreateValues(courseId, input);
  return runDb(() => AdminRepository.createMaterial(values), "Material");
};

export const updateMaterialService = async (
  admin: AdminContext,
  materialId: string,
  input: MaterialPatchBody | MaterialCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "material:manage");
  const existing = await AdminRepository.findMaterialById(materialId);
  if (!existing) throw new AppHttpError(404, "Material not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildMaterialCreateValues(
      existing.courseId,
      input as MaterialCreateBody
    )) as Record<string, unknown>;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as MaterialPatchBody;
    const hierarchy = await resolveMaterialHierarchy(
      existing.courseId,
      patch,
      existing
    );
    values = {
      subjectId: hierarchy.subjectId,
      sectionId: hierarchy.sectionId,
      lessonId: hierarchy.lessonId,
      scope: hierarchy.scope,
    };
    if (patch.title !== undefined) {
      values.title = requiredText(patch.title, "title", 255);
    }
    if (patch.category !== undefined) {
      values.category = requiredText(patch.category, "category", 100);
    }
    if (patch.fileUrl !== undefined) {
      values.fileUrl = requiredText(patch.fileUrl, "fileUrl", 1000);
    }
    if (patch.pageCount !== undefined) values.pageCount = patch.pageCount;
    if (patch.fileSizeBytes !== undefined) {
      values.fileSizeBytes = patch.fileSizeBytes;
    }
    if (patch.isFreePreview !== undefined) {
      values.isFreePreview = patch.isFreePreview;
    }
    if (patch.displayOrder !== undefined) values.displayOrder = patch.displayOrder;
  }

  const updated = await runDb(
    () => AdminRepository.updateMaterial(materialId, values),
    "Material"
  );
  if (!updated) throw new AppHttpError(404, "Material not found");
  return updated;
};

export const deleteMaterialService = async (
  admin: AdminContext,
  materialId: string
) => {
  assertAdminPermission(admin, "material:manage");
  const material = await AdminRepository.findMaterialById(materialId);
  if (!material) throw new AppHttpError(404, "Material not found");
  await AdminRepository.softDeleteMaterial(materialId);
  return { id: materialId, deleted: true };
};

/// Faculties

const buildFacultyCreateValues = (input: FacultyCreateBody) => ({
  name: requiredText(input.name, "name", 150),
  title: optionalText(input.title, "title", 150),
  bio: optionalText(input.bio, "bio", 20_000),
  avatarUrl: optionalText(input.avatarUrl, "avatarUrl", 500),
  qualification: optionalText(input.qualification, "qualification", 255),
  experienceYears: input.experienceYears ?? 0,
  subjects: input.subjects
    ? normalizeStringArray(input.subjects, "subjects", {
        maxItems: 50,
        maxLength: 120,
      })
    : [],
});

export const createFacultyService = async (
  admin: AdminContext,
  input: FacultyCreateBody
) => {
  assertAdminPermission(admin, "faculty:manage");
  return runDb(
    () => AdminRepository.createFaculty(buildFacultyCreateValues(input)),
    "Faculty"
  );
};

export const updateFacultyService = async (
  admin: AdminContext,
  facultyId: string,
  input: FacultyPatchBody | FacultyCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "faculty:manage");
  const existing = await AdminRepository.findFacultyById(facultyId);
  if (!existing) throw new AppHttpError(404, "Faculty not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = buildFacultyCreateValues(input as FacultyCreateBody);
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as FacultyPatchBody;
    values = {};
    if (patch.name !== undefined) values.name = requiredText(patch.name, "name", 150);
    if (patch.title !== undefined) {
      values.title = optionalText(patch.title, "title", 150);
    }
    if (patch.bio !== undefined) values.bio = optionalText(patch.bio, "bio", 20_000);
    if (patch.avatarUrl !== undefined) {
      values.avatarUrl = optionalText(patch.avatarUrl, "avatarUrl", 500);
    }
    if (patch.qualification !== undefined) {
      values.qualification = optionalText(
        patch.qualification,
        "qualification",
        255
      );
    }
    if (patch.experienceYears !== undefined) {
      values.experienceYears = patch.experienceYears;
    }
    if (patch.subjects !== undefined) {
      values.subjects = normalizeStringArray(patch.subjects, "subjects", {
        maxItems: 50,
        maxLength: 120,
      });
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateFaculty(facultyId, values),
    "Faculty"
  );
  if (!updated) throw new AppHttpError(404, "Faculty not found");
  return updated;
};

export const deleteFacultyService = async (
  admin: AdminContext,
  facultyId: string
) => {
  assertAdminPermission(admin, "faculty:manage");
  const faculty = await AdminRepository.findFacultyById(facultyId);
  if (!faculty) throw new AppHttpError(404, "Faculty not found");

  await AdminRepository.softDeleteFaculty(facultyId);
  await Promise.all([
    AdminRepository.setSubjectFacultyNull(facultyId),
    AdminRepository.setLessonFacultyNull(facultyId),
    AdminRepository.setTimetableFacultyNull(facultyId),
    AdminRepository.hardDeleteCourseFacultiesByFaculty(facultyId),
  ]);
  return { id: facultyId, deleted: true };
};

export const listFacultiesService = async (admin: AdminContext) => {
  assertAdminPermission(admin, "faculty:manage");
  return AdminRepository.listFaculties();
};

/// Course faculty assignments

export const createCourseFacultyService = async (
  admin: AdminContext,
  courseId: string,
  input: CourseFacultyCreateBody
) => {
  assertAdminPermission(admin, "faculty:manage");
  await ensureCourse(courseId);
  await ensureFaculty(input.facultyId);
  const existing = await AdminRepository.findCourseFacultyByCourseAndFaculty(
    courseId,
    input.facultyId,
    true
  );
  if (existing && !existing.deletedAt) {
    throw new AppHttpError(409, "Faculty is already assigned to this course");
  }
  if (existing?.deletedAt) {
    return AdminRepository.updateCourseFaculty(existing.id, {
      deletedAt: null,
      role: optionalText(input.role, "role", 100, "Faculty"),
      displayOrder: input.displayOrder ?? 0,
    });
  }
  return runDb(
    () =>
      AdminRepository.createCourseFaculty({
        courseId,
        facultyId: input.facultyId,
        role: optionalText(input.role, "role", 100, "Faculty"),
        displayOrder: input.displayOrder ?? 0,
      }),
    "Course faculty assignment"
  );
};

export const updateCourseFacultyService = async (
  admin: AdminContext,
  assignmentId: string,
  input: CourseFacultyPatchBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "faculty:manage");
  const existing = await AdminRepository.findCourseFacultyById(assignmentId);
  if (!existing) {
    throw new AppHttpError(404, "Course faculty assignment not found");
  }
  ensurePatchNotEmpty(input as Record<string, unknown>);
  const values: Record<string, unknown> = {};
  if (replace || input.role !== undefined) {
    values.role = optionalText(input.role, "role", 100, "Faculty");
  }
  if (replace || input.displayOrder !== undefined) {
    values.displayOrder = input.displayOrder ?? 0;
  }
  const updated = await AdminRepository.updateCourseFaculty(
    assignmentId,
    values
  );
  if (!updated) {
    throw new AppHttpError(404, "Course faculty assignment not found");
  }
  return updated;
};

export const deleteCourseFacultyService = async (
  admin: AdminContext,
  assignmentId: string
) => {
  assertAdminPermission(admin, "faculty:manage");
  const existing = await AdminRepository.findCourseFacultyById(assignmentId);
  if (!existing) {
    throw new AppHttpError(404, "Course faculty assignment not found");
  }
  await AdminRepository.hardDeleteCourseFaculty(assignmentId);
  return { id: assignmentId, deleted: true };
};

/// Timetable

const buildTimetableCreateValues = async (
  courseId: string,
  input: TimetableCreateBody
) => {
  await ensureCourse(courseId);
  if (input.subjectId) {
    const subject = await ensureSubject(input.subjectId);
    if (subject.courseId !== courseId) {
      throw new AppHttpError(400, "subjectId does not belong to this course");
    }
  }
  if (input.facultyId) await ensureFaculty(input.facultyId);
  return {
    courseId,
    subjectId: input.subjectId ?? null,
    facultyId: input.facultyId ?? null,
    title: requiredText(input.title, "title", 255),
    dayOfWeek: input.dayOfWeek ? optionalText(input.dayOfWeek, "dayOfWeek", 20) : null,
    sessionDate: parseOptionalDate(input.sessionDate, "sessionDate") ?? null,
    startTime: requiredText(input.startTime, "startTime", 20),
    endTime: requiredText(input.endTime, "endTime", 20),
    sessionType: optionalText(input.sessionType, "sessionType", 50, "LIVE"),
    meetingUrl: input.meetingUrl ?? null,
    displayOrder: input.displayOrder ?? 0,
  };
};

export const createTimetableService = async (
  admin: AdminContext,
  courseId: string,
  input: TimetableCreateBody
) => {
  assertAdminPermission(admin, "timetable:manage");
  const values = await buildTimetableCreateValues(courseId, input);
  return runDb(() => AdminRepository.createTimetable(values), "Timetable session");
};

export const updateTimetableService = async (
  admin: AdminContext,
  sessionId: string,
  input: TimetablePatchBody | TimetableCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "timetable:manage");
  const existing = await AdminRepository.findTimetableById(sessionId);
  if (!existing) throw new AppHttpError(404, "Timetable session not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildTimetableCreateValues(
      existing.courseId,
      input as TimetableCreateBody
    )) as Record<string, unknown>;
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as TimetablePatchBody;
    values = {};
    if (patch.title !== undefined) {
      values.title = requiredText(patch.title, "title", 255);
    }
    if (patch.dayOfWeek !== undefined) {
      values.dayOfWeek = patch.dayOfWeek
        ? optionalText(patch.dayOfWeek, "dayOfWeek", 20)
        : null;
    }
    if (patch.sessionDate !== undefined) {
      values.sessionDate = parseOptionalDate(patch.sessionDate, "sessionDate");
    }
    if (patch.startTime !== undefined) {
      values.startTime = requiredText(patch.startTime, "startTime", 20);
    }
    if (patch.endTime !== undefined) {
      values.endTime = requiredText(patch.endTime, "endTime", 20);
    }
    if (patch.sessionType !== undefined) {
      values.sessionType = optionalText(
        patch.sessionType,
        "sessionType",
        50,
        "LIVE"
      );
    }
    if (patch.meetingUrl !== undefined) values.meetingUrl = patch.meetingUrl;
    if (patch.subjectId !== undefined) {
      if (patch.subjectId === null) {
        values.subjectId = null;
      } else {
        const subject = await ensureSubject(patch.subjectId);
        if (subject.courseId !== existing.courseId) {
          throw new AppHttpError(400, "subjectId does not belong to this course");
        }
        values.subjectId = patch.subjectId;
      }
    }
    if (patch.facultyId !== undefined) {
      if (patch.facultyId === null) {
        values.facultyId = null;
      } else {
        await ensureFaculty(patch.facultyId);
        values.facultyId = patch.facultyId;
      }
    }
    if (patch.displayOrder !== undefined) values.displayOrder = patch.displayOrder;
  }

  const updated = await runDb(
    () => AdminRepository.updateTimetable(sessionId, values),
    "Timetable session"
  );
  if (!updated) throw new AppHttpError(404, "Timetable session not found");
  return updated;
};

export const deleteTimetableService = async (
  admin: AdminContext,
  sessionId: string
) => {
  assertAdminPermission(admin, "timetable:manage");
  const existing = await AdminRepository.findTimetableById(sessionId);
  if (!existing) throw new AppHttpError(404, "Timetable session not found");
  await AdminRepository.softDeleteTimetable(sessionId);
  return { id: sessionId, deleted: true };
};

/// Coupons

const buildCouponCreateValues = async (
  input: CouponCreateBody,
  excludeId?: string
) => {
  const code = requiredText(input.code, "code", 50).toUpperCase();
  const duplicate = await AdminRepository.findCouponByCode(code, true);
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppHttpError(409, "Coupon code already exists");
  }

  if (input.courseId) await ensureCourse(input.courseId);
  const discountType = input.discountType;
  let discountValue: number;
  if (discountType === "PERCENTAGE") {
    if (
      !Number.isInteger(input.discountValue) ||
      input.discountValue < 1 ||
      input.discountValue > 100
    ) {
      throw new AppHttpError(
        400,
        "discountValue must be an integer between 1 and 100 for PERCENTAGE"
      );
    }
    discountValue = input.discountValue;
  } else {
    discountValue = toPaise(input.discountValue, "discountValue");
    if (discountValue <= 0) {
      throw new AppHttpError(400, "discountValue must be greater than 0");
    }
  }

  const startsAt = parseOptionalDate(input.startsAt, "startsAt") ?? null;
  const expiresAt = parseOptionalDate(input.expiresAt, "expiresAt") ?? null;
  assertDateRange(startsAt, expiresAt, "startsAt", "expiresAt");

  return {
    code,
    courseId: input.courseId ?? null,
    description: optionalText(input.description, "description", 255),
    discountType,
    discountValue,
    maxDiscountPaise:
      input.maxDiscount === undefined || input.maxDiscount === null
        ? null
        : toPaise(input.maxDiscount, "maxDiscount"),
    minOrderAmountPaise:
      input.minOrderAmount === undefined
        ? 0
        : toPaise(input.minOrderAmount, "minOrderAmount"),
    maxUses: input.maxUses ?? null,
    usedCount: input.usedCount ?? 0,
    isPublic: input.isPublic ?? true,
    isActive: input.isActive ?? true,
    startsAt,
    expiresAt,
  };
};

export const createCouponService = async (
  admin: AdminContext,
  input: CouponCreateBody
) => {
  assertAdminPermission(admin, "pricing:manage");
  const values = await buildCouponCreateValues(input);
  const coupon = await runDb(
    () => AdminRepository.createCoupon(values),
    "Coupon"
  );
  return formatCoupon(coupon);
};

export const updateCouponService = async (
  admin: AdminContext,
  couponId: string,
  input: CouponPatchBody | CouponCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "pricing:manage");
  const existing = await AdminRepository.findCouponById(couponId);
  if (!existing) throw new AppHttpError(404, "Coupon not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildCouponCreateValues(
      input as CouponCreateBody,
      existing.id
    )) as Record<string, unknown>;
    // Duplicate code check already handled with self-exclusion above.
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as CouponPatchBody;
    values = {};
    if (patch.code !== undefined) {
      const code = requiredText(patch.code, "code", 50).toUpperCase();
      const duplicate = await AdminRepository.findCouponByCode(code, true);
      if (duplicate && duplicate.id !== existing.id) {
        throw new AppHttpError(409, "Coupon code already exists");
      }
      values.code = code;
    }
    if (patch.courseId !== undefined) {
      if (patch.courseId === null) {
        values.courseId = null;
      } else {
        await ensureCourse(patch.courseId);
        values.courseId = patch.courseId;
      }
    }
    if (patch.description !== undefined) {
      values.description = optionalText(patch.description, "description", 255);
    }
    if (patch.discountType !== undefined) {
      values.discountType = patch.discountType;
    }
    const discountType =
      patch.discountType ?? existing.discountType;
    if (patch.discountValue !== undefined) {
      if (discountType === "PERCENTAGE") {
        if (
          !Number.isInteger(patch.discountValue) ||
          patch.discountValue < 1 ||
          patch.discountValue > 100
        ) {
          throw new AppHttpError(
            400,
            "discountValue must be an integer between 1 and 100 for PERCENTAGE"
          );
        }
        values.discountValue = patch.discountValue;
      } else {
        const paise = toPaise(patch.discountValue, "discountValue");
        if (paise <= 0) {
          throw new AppHttpError(400, "discountValue must be greater than 0");
        }
        values.discountValue = paise;
      }
    } else if (
      patch.discountType !== undefined &&
      patch.discountType !== existing.discountType
    ) {
      throw new AppHttpError(
        400,
        "discountValue is required when changing discountType"
      );
    }
    if (patch.maxDiscount !== undefined) {
      values.maxDiscountPaise =
        patch.maxDiscount === null
          ? null
          : toPaise(patch.maxDiscount, "maxDiscount");
    }
    if (patch.minOrderAmount !== undefined) {
      values.minOrderAmountPaise = toPaise(
        patch.minOrderAmount,
        "minOrderAmount"
      );
    }
    if (patch.maxUses !== undefined) values.maxUses = patch.maxUses;
    if (patch.usedCount !== undefined) values.usedCount = patch.usedCount;
    if (patch.isPublic !== undefined) values.isPublic = patch.isPublic;
    if (patch.isActive !== undefined) values.isActive = patch.isActive;
    if (patch.startsAt !== undefined) {
      values.startsAt = parseOptionalDate(patch.startsAt, "startsAt");
    }
    if (patch.expiresAt !== undefined) {
      values.expiresAt = parseOptionalDate(patch.expiresAt, "expiresAt");
    }
    if (patch.startsAt !== undefined || patch.expiresAt !== undefined) {
      assertDateRange(
        (values.startsAt as Date | null | undefined) ?? existing.startsAt,
        (values.expiresAt as Date | null | undefined) ?? existing.expiresAt,
        "startsAt",
        "expiresAt"
      );
    }
  }

  const updated = await runDb(
    () => AdminRepository.updateCoupon(couponId, values),
    "Coupon"
  );
  if (!updated) throw new AppHttpError(404, "Coupon not found");
  return formatCoupon(updated);
};

export const deleteCouponService = async (
  admin: AdminContext,
  couponId: string
) => {
  assertAdminPermission(admin, "pricing:manage");
  const existing = await AdminRepository.findCouponById(couponId);
  if (!existing) throw new AppHttpError(404, "Coupon not found");
  await AdminRepository.softDeleteCoupon(couponId);
  return { id: couponId, deleted: true };
};

/// Batches

const buildBatchCreateValues = async (
  input: BatchCreateBody,
  excludeId?: string
) => {
  const name = requiredText(input.name, "name", 180);
  const code = input.code
    ? normalizeCode(input.code)
    : normalizeCode(slugify(name, 50).replace(/-/g, "_"));
  const duplicate = await AdminRepository.findBatchByCode(code, true);
  if (duplicate && duplicate.id !== excludeId) {
    throw new AppHttpError(409, "Batch code already exists");
  }

  const startDate = parseOptionalDate(input.startDate, "startDate") ?? null;
  const endDate = parseOptionalDate(input.endDate, "endDate") ?? null;
  assertDateRange(startDate, endDate, "startDate", "endDate");

  return {
    name,
    code,
    description: optionalText(input.description, "description", 10_000),
    startDate,
    endDate,
    status: input.status ?? "DRAFT",
    isActive: input.isActive ?? true,
  };
};

export const createBatchService = async (
  admin: AdminContext,
  input: BatchCreateBody
) => {
  assertAdminPermission(admin, "batch:manage");
  const values = await buildBatchCreateValues(input);
  return runDb(() => AdminRepository.createBatch(values), "Batch");
};

export const updateBatchService = async (
  admin: AdminContext,
  batchId: string,
  input: BatchPatchBody | BatchCreateBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "batch:manage");
  const existing = await AdminRepository.findBatchById(batchId);
  if (!existing) throw new AppHttpError(404, "Batch not found");

  let values: Record<string, unknown>;
  if (replace) {
    values = (await buildBatchCreateValues(
      input as BatchCreateBody,
      existing.id
    )) as Record<string, unknown>;
    // Duplicate code check already handled with self-exclusion above.
  } else {
    ensurePatchNotEmpty(input as Record<string, unknown>);
    const patch = input as BatchPatchBody;
    values = {};
    if (patch.name !== undefined) {
      values.name = requiredText(patch.name, "name", 180);
    }
    if (patch.code !== undefined) {
      const code = normalizeCode(patch.code);
      const duplicate = await AdminRepository.findBatchByCode(code, true);
      if (duplicate && duplicate.id !== existing.id) {
        throw new AppHttpError(409, "Batch code already exists");
      }
      values.code = code;
    }
    if (patch.description !== undefined) {
      values.description = optionalText(patch.description, "description", 10_000);
    }
    if (patch.startDate !== undefined) {
      values.startDate = parseOptionalDate(patch.startDate, "startDate");
    }
    if (patch.endDate !== undefined) {
      values.endDate = parseOptionalDate(patch.endDate, "endDate");
    }
    if (patch.startDate !== undefined || patch.endDate !== undefined) {
      assertDateRange(
        (values.startDate as Date | null | undefined) ?? existing.startDate,
        (values.endDate as Date | null | undefined) ?? existing.endDate,
        "startDate",
        "endDate"
      );
    }
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.isActive !== undefined) values.isActive = patch.isActive;
  }

  const updated = await runDb(
    () => AdminRepository.updateBatch(batchId, values),
    "Batch"
  );
  if (!updated) throw new AppHttpError(404, "Batch not found");
  return updated;
};

export const deleteBatchService = async (
  admin: AdminContext,
  batchId: string
) => {
  assertAdminPermission(admin, "batch:manage");
  const existing = await AdminRepository.findBatchById(batchId);
  if (!existing) throw new AppHttpError(404, "Batch not found");
  await AdminRepository.softDeleteBatch(batchId);
  await Promise.all([
    AdminRepository.hardDeleteBatchCoursesByBatch(batchId),
    AdminRepository.clearBatchFromEnrollments(batchId),
  ]);
  return { id: batchId, deleted: true };
};

export const createBatchCourseService = async (
  admin: AdminContext,
  batchId: string,
  input: BatchCourseCreateBody
) => {
  assertAdminPermission(admin, "batch:manage");
  await ensureBatch(batchId);
  await ensureCourse(input.courseId);
  const existing = await AdminRepository.findBatchCourse(
    batchId,
    input.courseId
  );
  if (existing) {
    throw new AppHttpError(409, "Course is already linked to this batch");
  }
  return runDb(
    () =>
      AdminRepository.createBatchCourse({
        batchId,
        courseId: input.courseId,
        displayOrder: input.displayOrder ?? 0,
      }),
    "Batch course link"
  );
};

export const updateBatchCourseService = async (
  admin: AdminContext,
  batchCourseId: string,
  input: BatchCoursePatchBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "batch:manage");
  const existing = await AdminRepository.findBatchCourseById(batchCourseId);
  if (!existing) throw new AppHttpError(404, "Batch course link not found");
  ensurePatchNotEmpty(input as Record<string, unknown>);
  const updated = await AdminRepository.updateBatchCourse(batchCourseId, {
    displayOrder: replace ? input.displayOrder ?? 0 : input.displayOrder,
  });
  if (!updated) throw new AppHttpError(404, "Batch course link not found");
  return updated;
};

export const deleteBatchCourseService = async (
  admin: AdminContext,
  batchCourseId: string
) => {
  assertAdminPermission(admin, "batch:manage");
  const existing = await AdminRepository.findBatchCourseById(batchCourseId);
  if (!existing) throw new AppHttpError(404, "Batch course link not found");
  await AdminRepository.hardDeleteBatchCourse(batchCourseId);
  return { id: batchCourseId, deleted: true };
};

export const listBatchesService = async (admin: AdminContext) => {
  assertAdminPermission(admin, "batch:manage");
  const rows = await AdminRepository.listBatches();
  const links = await Promise.all(
    rows.map(async (batch) => ({
      batchId: batch.id,
      courses: await AdminRepository.listBatchCourses(batch.id),
    }))
  );
  const linksByBatch = new Map(links.map((item) => [item.batchId, item.courses]));
  return rows.map((batch) => ({
    ...batch,
    courses: linksByBatch.get(batch.id) ?? [],
  }));
};

/// Enrollments

const resolveEnrollmentBatch = async (
  batchId: string | null | undefined,
  courseId: string
) => {
  if (batchId === undefined) return undefined;
  if (batchId === null) return null;
  await ensureBatch(batchId);
  const link = await AdminRepository.findBatchCourse(batchId, courseId);
  if (!link) {
    throw new AppHttpError(400, "Batch is not linked to this course");
  }
  return batchId;
};

const resolveEnrollmentPaymentOrder = async (
  paymentOrderId: string | null | undefined,
  userId: string,
  courseId: string
) => {
  if (paymentOrderId === undefined) return undefined;
  if (paymentOrderId === null) return null;
  const order = await AdminRepository.findPaymentOrderById(paymentOrderId);
  if (!order) throw new AppHttpError(404, "Payment order not found");
  if (order.userId !== userId || order.courseId !== courseId) {
    throw new AppHttpError(
      400,
      "paymentOrderId does not belong to this user and course"
    );
  }
  return paymentOrderId;
};

const resolveEnrollmentValidUntil = (
  course: { validUntil: Date | null; validityDays: number },
  value: Date | null | undefined
) => {
  if (value) return value;
  const current = now();
  if (course.validUntil && course.validUntil > current) {
    return course.validUntil;
  }
  const days =
    Number.isFinite(course.validityDays) && course.validityDays > 0
      ? Math.floor(course.validityDays)
      : 365;
  return new Date(current.getTime() + days * 24 * 60 * 60 * 1000);
};

export const createEnrollmentService = async (
  admin: AdminContext,
  input: EnrollmentCreateBody
) => {
  assertAdminPermission(admin, "enrollment:manage");
  const user = await AdminRepository.findUserById(input.userId);
  if (!user) throw new AppHttpError(404, "User not found");
  if (user.status && user.status !== "ACTIVE") {
    throw new AppHttpError(400, "User account is not active");
  }
  const course = await ensureCourse(input.courseId);
  const existing = await AdminRepository.findEnrollmentByUserAndCourse(
    input.userId,
    input.courseId,
    true
  );
  if (existing && !existing.deletedAt) {
    throw new AppHttpError(
      409,
      "Enrollment already exists for this user and course; update it instead"
    );
  }

  const paymentOrderId = await resolveEnrollmentPaymentOrder(
    input.paymentOrderId,
    input.userId,
    input.courseId
  );
  const batchId = await resolveEnrollmentBatch(input.batchId, input.courseId);
  const medium = normalizeMediumForCourse(course, input.medium);
  const status = input.status ?? "ACTIVE";
  const enrolledAt = parseOptionalDate(input.enrolledAt, "enrolledAt") ?? now();
  const validFrom = parseOptionalDate(input.validFrom, "validFrom") ?? now();
  const validUntil = resolveEnrollmentValidUntil(
    course,
    parseOptionalDate(input.validUntil, "validUntil")
  );
  assertDateRange(validFrom, validUntil, "validFrom", "validUntil");
  const totalLecturesCount =
    input.totalLecturesCount ??
    (await AdminRepository.countActiveLessons(course.id));
  const completedLecturesCount = Math.min(
    input.completedLecturesCount ?? 0,
    totalLecturesCount
  );
  const progressPercent =
    input.progressPercent ??
    (totalLecturesCount > 0
      ? Math.round((completedLecturesCount / totalLecturesCount) * 100)
      : 0);

  let lastWatchedLessonId: string | null = null;
  if (input.lastWatchedLessonId) {
    const lecture = await AdminRepository.findLectureById(
      input.lastWatchedLessonId
    );
    if (!lecture || lecture.courseId !== course.id) {
      throw new AppHttpError(400, "lastWatchedLessonId does not belong to this course");
    }
    lastWatchedLessonId = lecture.id;
  }

  const values = {
    userId: input.userId,
    courseId: input.courseId,
    paymentOrderId: paymentOrderId ?? null,
    batchId: batchId ?? null,
    medium,
    status,
    enrolledAt,
    validFrom,
    validUntil,
    completedLecturesCount,
    totalLecturesCount,
    progressPercent,
    lastWatchedLessonId,
    lastWatchedAt:
      parseOptionalDate(input.lastWatchedAt, "lastWatchedAt") ?? null,
  };

  if (existing?.deletedAt) {
    const restored = await AdminRepository.updateEnrollment(existing.id, {
      ...values,
      deletedAt: null,
    });
    if (status === "ACTIVE" && validUntil > now()) {
      await AdminRepository.incrementEnrolledCount(course.id);
    }
    return restored;
  }

  const enrollment = await runDb(
    () => AdminRepository.createEnrollment(values),
    "Enrollment"
  );
  if (status === "ACTIVE" && validUntil > now()) {
    await AdminRepository.incrementEnrolledCount(course.id);
  }
  return enrollment;
};

export const updateEnrollmentService = async (
  admin: AdminContext,
  enrollmentId: string,
  input: EnrollmentPatchBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "enrollment:manage");
  const existing = await AdminRepository.findEnrollmentById(enrollmentId);
  if (!existing) throw new AppHttpError(404, "Enrollment not found");
  const course = await ensureCourse(existing.courseId);

  ensurePatchNotEmpty(input as Record<string, unknown>);
  const values: Record<string, unknown> = {};

  const paymentOrderId = await resolveEnrollmentPaymentOrder(
    input.paymentOrderId,
    existing.userId,
    existing.courseId
  );
  if (paymentOrderId !== undefined) values.paymentOrderId = paymentOrderId;

  const batchId = await resolveEnrollmentBatch(
    input.batchId,
    existing.courseId
  );
  if (batchId !== undefined) values.batchId = batchId;

  if (replace || input.medium !== undefined) {
    values.medium = normalizeMediumForCourse(course, input.medium);
  }
  if (replace || input.status !== undefined) {
    values.status = input.status ?? "ACTIVE";
  }
  if (replace || input.enrolledAt !== undefined) {
    values.enrolledAt =
      parseOptionalDate(input.enrolledAt, "enrolledAt") ?? now();
  }
  if (replace || input.validFrom !== undefined) {
    values.validFrom = parseOptionalDate(input.validFrom, "validFrom") ?? now();
  }
  if (replace || input.validUntil !== undefined) {
    values.validUntil = resolveEnrollmentValidUntil(
      course,
      parseOptionalDate(input.validUntil, "validUntil")
    );
  }
  assertDateRange(
    (values.validFrom as Date | undefined) ?? existing.validFrom,
    (values.validUntil as Date | undefined) ?? existing.validUntil,
    "validFrom",
    "validUntil"
  );

  if (replace || input.totalLecturesCount !== undefined) {
    values.totalLecturesCount =
      input.totalLecturesCount ??
      (await AdminRepository.countActiveLessons(existing.courseId));
  }
  if (replace || input.completedLecturesCount !== undefined) {
    values.completedLecturesCount = input.completedLecturesCount ?? 0;
  }
  if (replace || input.progressPercent !== undefined) {
    values.progressPercent = input.progressPercent ?? 0;
  }
  if (replace || input.lastWatchedLessonId !== undefined) {
    if (input.lastWatchedLessonId === null || input.lastWatchedLessonId === undefined) {
      values.lastWatchedLessonId = null;
    } else {
      const lecture = await AdminRepository.findLectureById(
        input.lastWatchedLessonId
      );
      if (!lecture || lecture.courseId !== existing.courseId) {
        throw new AppHttpError(
          400,
          "lastWatchedLessonId does not belong to this course"
        );
      }
      values.lastWatchedLessonId = lecture.id;
    }
  }
  if (replace || input.lastWatchedAt !== undefined) {
    values.lastWatchedAt =
      parseOptionalDate(input.lastWatchedAt, "lastWatchedAt") ?? null;
  }

  const wasActive =
    existing.status === "ACTIVE" && existing.validUntil > now();
  const updatedStatus = (values.status as string | undefined) ?? existing.status;
  const updatedValidUntil =
    (values.validUntil as Date | undefined) ?? existing.validUntil;
  const willBeActive = updatedStatus === "ACTIVE" && updatedValidUntil > now();

  const updated = await AdminRepository.updateEnrollment(enrollmentId, values);
  if (!updated) throw new AppHttpError(404, "Enrollment not found");

  if (!wasActive && willBeActive) {
    await AdminRepository.incrementEnrolledCount(existing.courseId);
  } else if (wasActive && !willBeActive) {
    await AdminRepository.decrementEnrolledCount(existing.courseId);
  }

  return updated;
};

export const deleteEnrollmentService = async (
  admin: AdminContext,
  enrollmentId: string
) => {
  assertAdminPermission(admin, "enrollment:manage");
  const existing = await AdminRepository.findEnrollmentById(enrollmentId);
  if (!existing) throw new AppHttpError(404, "Enrollment not found");
  await AdminRepository.softDeleteEnrollment(enrollmentId);
  if (existing.status === "ACTIVE" && existing.validUntil > now()) {
    await AdminRepository.decrementEnrolledCount(existing.courseId);
  }
  return { id: enrollmentId, deleted: true };
};

export const listEnrollmentsService = async (
  admin: AdminContext,
  filters: { userId?: string; courseId?: string; batchId?: string }
) => {
  assertAdminPermission(admin, "enrollment:manage");
  return AdminRepository.listEnrollments(filters);
};

/// Payment orders

const buildPaymentOrderCreateValues = async (input: PaymentOrderCreateBody) => {
  const user = await AdminRepository.findUserById(input.userId);
  if (!user) throw new AppHttpError(404, "User not found");
  const course = await ensureCourse(input.courseId);

  const orderNumber = input.orderNumber
    ? requiredText(input.orderNumber, "orderNumber", 64)
    : generateOrderNumber();
  const duplicate = await AdminRepository.findPaymentOrderByNumber(
    orderNumber,
    true
  );
  if (duplicate) throw new AppHttpError(409, "Order number already exists");

  const medium = normalizeMediumForCourse(course, input.medium);
  let couponId: string | null = input.couponId ?? null;
  let couponCode: string | null = input.couponCode
    ? requiredText(input.couponCode, "couponCode", 50).toUpperCase()
    : null;
  if (couponId) {
    const coupon = await AdminRepository.findCouponById(couponId);
    if (!coupon) throw new AppHttpError(404, "Coupon not found");
    if (coupon.courseId && coupon.courseId !== course.id) {
      throw new AppHttpError(400, "Coupon is not valid for this course");
    }
    couponCode = coupon.code;
  } else if (couponCode) {
    const coupon = await AdminRepository.findCouponByCode(couponCode, true);
    if (coupon) couponId = coupon.id;
  }

  const baseAmountPaise =
    input.baseAmount !== undefined
      ? toPaise(input.baseAmount, "baseAmount")
      : Math.max(course.originalPricePaise, course.pricePaise);
  const courseDiscountPaise =
    input.courseDiscount !== undefined
      ? toPaise(input.courseDiscount, "courseDiscount")
      : Math.max(
          0,
          baseAmountPaise - (course.isFree ? 0 : course.pricePaise)
        );
  const couponDiscountPaise =
    input.couponDiscount !== undefined
      ? toPaise(input.couponDiscount, "couponDiscount")
      : 0;
  const computedFinal = Math.max(
    0,
    baseAmountPaise - courseDiscountPaise - couponDiscountPaise
  );
  const finalAmountPaise =
    input.finalAmount !== undefined
      ? toPaise(input.finalAmount, "finalAmount")
      : computedFinal;
  if (finalAmountPaise !== computedFinal) {
    throw new AppHttpError(
      400,
      "finalAmount must equal baseAmount - courseDiscount - couponDiscount"
    );
  }

  const status = input.status ?? "PENDING";
  const paidAt =
    parseOptionalDate(input.paidAt, "paidAt") ??
    (status === "SUCCESS" ? now() : null);
  const receiptNumber =
    input.receiptNumber ?? (status === "SUCCESS" ? generateReceiptNumber() : null);

  return {
    orderNumber,
    userId: user.id,
    courseId: course.id,
    couponId,
    couponCode,
    medium,
    paymentMethod: input.paymentMethod,
    provider: optionalText(input.provider, "provider", 50, "manual"),
    providerOrderId: input.providerOrderId ?? null,
    providerPaymentId: input.providerPaymentId ?? null,
    providerSignature: input.providerSignature ?? null,
    currency: normalizeCurrency(input.currency, course.currency),
    baseAmountPaise,
    courseDiscountPaise,
    couponDiscountPaise,
    finalAmountPaise,
    expectedTotalAmountPaise:
      input.expectedTotalAmount === undefined ||
      input.expectedTotalAmount === null
        ? null
        : toPaise(input.expectedTotalAmount, "expectedTotalAmount"),
    status,
    receiptNumber,
    failureReason: input.failureReason ?? null,
    paidAt,
    gatewayResponse: input.gatewayResponse ?? null,
    metadata: input.metadata ?? null,
  };
};

export const createPaymentOrderService = async (
  admin: AdminContext,
  input: PaymentOrderCreateBody
) => {
  assertAdminPermission(admin, "payment:manage");
  const values = await buildPaymentOrderCreateValues(input);
  const order = await runDb(
    () => AdminRepository.createPaymentOrder(values),
    "Payment order"
  );

  if (order.status === "SUCCESS") {
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: order.id,
      receiptNumber: order.receiptNumber ?? generateReceiptNumber(),
      provider: order.provider,
      providerOrderId: order.providerOrderId,
      providerPaymentId: order.providerPaymentId,
      providerSignature: order.providerSignature,
      gatewayResponse: order.gatewayResponse ?? undefined,
    });
    return {
      order: formatPaymentOrder(finalized.order),
      enrollment: finalized.enrollment,
    };
  }

  return { order: formatPaymentOrder(order), enrollment: null };
};

export const updatePaymentOrderService = async (
  admin: AdminContext,
  orderId: string,
  input: PaymentOrderPatchBody,
  replace: boolean
) => {
  assertAdminPermission(admin, "payment:manage");
  const existing = await AdminRepository.findPaymentOrderById(orderId);
  if (!existing) throw new AppHttpError(404, "Payment order not found");
  ensurePatchNotEmpty(input as Record<string, unknown>);

  if (existing.status === "SUCCESS") {
    if (input.status !== undefined && input.status !== "SUCCESS") {
      throw new AppHttpError(
        409,
        "A successful payment order cannot be moved to another status"
      );
    }
    if (
      input.baseAmount !== undefined ||
      input.courseDiscount !== undefined ||
      input.couponDiscount !== undefined ||
      input.finalAmount !== undefined
    ) {
      throw new AppHttpError(
        409,
        "Amounts of a successful payment order cannot be changed"
      );
    }
  }

  const course = await ensureCourse(existing.courseId);
  const values: Record<string, unknown> = {};
  if (replace || input.paymentMethod !== undefined) {
    values.paymentMethod = input.paymentMethod ?? existing.paymentMethod;
  }
  if (replace || input.medium !== undefined) {
    values.medium = normalizeMediumForCourse(course, input.medium);
  }
  if (replace || input.provider !== undefined) {
    values.provider = optionalText(
      input.provider,
      "provider",
      50,
      "manual"
    );
  }
  if (replace || input.providerOrderId !== undefined) {
    values.providerOrderId = input.providerOrderId ?? null;
  }
  if (replace || input.providerPaymentId !== undefined) {
    values.providerPaymentId = input.providerPaymentId ?? null;
  }
  if (replace || input.providerSignature !== undefined) {
    values.providerSignature = input.providerSignature ?? null;
  }
  if (replace || input.currency !== undefined) {
    values.currency = normalizeCurrency(input.currency, existing.currency);
  }

  const baseAmountPaise =
    input.baseAmount !== undefined
      ? toPaise(input.baseAmount, "baseAmount")
      : existing.baseAmountPaise;
  const courseDiscountPaise =
    input.courseDiscount !== undefined
      ? toPaise(input.courseDiscount, "courseDiscount")
      : existing.courseDiscountPaise;
  const couponDiscountPaise =
    input.couponDiscount !== undefined
      ? toPaise(input.couponDiscount, "couponDiscount")
      : existing.couponDiscountPaise;
  const computedFinal = Math.max(
    0,
    baseAmountPaise - courseDiscountPaise - couponDiscountPaise
  );
  const finalAmountPaise =
    input.finalAmount !== undefined
      ? toPaise(input.finalAmount, "finalAmount")
      : existing.finalAmountPaise;
  if (finalAmountPaise !== computedFinal) {
    throw new AppHttpError(
      400,
      "finalAmount must equal baseAmount - courseDiscount - couponDiscount"
    );
  }
  if (
    replace ||
    input.baseAmount !== undefined ||
    input.courseDiscount !== undefined ||
    input.couponDiscount !== undefined ||
    input.finalAmount !== undefined
  ) {
    values.baseAmountPaise = baseAmountPaise;
    values.courseDiscountPaise = courseDiscountPaise;
    values.couponDiscountPaise = couponDiscountPaise;
    values.finalAmountPaise = finalAmountPaise;
  }
  if (replace || input.expectedTotalAmount !== undefined) {
    values.expectedTotalAmountPaise =
      input.expectedTotalAmount === undefined ||
      input.expectedTotalAmount === null
        ? null
        : toPaise(input.expectedTotalAmount, "expectedTotalAmount");
  }
  if (replace || input.receiptNumber !== undefined) {
    values.receiptNumber = input.receiptNumber ?? null;
  }
  if (replace || input.failureReason !== undefined) {
    values.failureReason = input.failureReason ?? null;
  }
  if (replace || input.paidAt !== undefined) {
    values.paidAt = parseOptionalDate(input.paidAt, "paidAt") ?? null;
  }
  if (replace || input.gatewayResponse !== undefined) {
    values.gatewayResponse = input.gatewayResponse ?? null;
  }
  if (replace || input.metadata !== undefined) {
    values.metadata = input.metadata ?? null;
  }

  if (input.status === "SUCCESS" && existing.status !== "SUCCESS") {
    const receiptNumber =
      input.receiptNumber ?? generateReceiptNumber();
    const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
      orderId: existing.id,
      receiptNumber,
      provider:
        optionalText(input.provider, "provider", 50, existing.provider) ||
        existing.provider,
      providerOrderId: input.providerOrderId ?? existing.providerOrderId,
      providerPaymentId: input.providerPaymentId ?? existing.providerPaymentId,
      providerSignature:
        input.providerSignature ?? existing.providerSignature,
      gatewayResponse: input.gatewayResponse ?? existing.gatewayResponse ?? undefined,
    });
    return {
      order: formatPaymentOrder(finalized.order),
      enrollment: finalized.enrollment,
    };
  }

  if (input.status !== undefined && input.status !== "SUCCESS") {
    values.status = input.status;
    if (input.status === "FAILED" || input.status === "CANCELLED") {
      values.paidAt = null;
    }
  }

  const updated = await runDb(
    () => AdminRepository.updatePaymentOrder(orderId, values),
    "Payment order"
  );
  if (!updated) throw new AppHttpError(404, "Payment order not found");
  return { order: formatPaymentOrder(updated), enrollment: null };
};

export const verifyPaymentOrderService = async (
  admin: AdminContext,
  orderId: string,
  input: PaymentOrderVerifyBody
) => {
  assertAdminPermission(admin, "payment:manage");
  const order = await AdminRepository.findPaymentOrderById(orderId);
  if (!order) throw new AppHttpError(404, "Payment order not found");

  if (order.status === "SUCCESS") {
    const enrollment = await AdminRepository.findEnrollmentByUserAndCourse(
      order.userId,
      order.courseId,
      false
    );
    return { order: formatPaymentOrder(order), enrollment };
  }

  if (!["CREATED", "PENDING", "FAILED"].includes(order.status)) {
    throw new AppHttpError(
      409,
      `Cannot verify a payment order in ${order.status} status`
    );
  }

  const receiptNumber = input.receiptNumber ?? generateReceiptNumber();
  const finalized = await PaymentRepository.finalizeOrderSuccessAndEnrollTx({
    orderId: order.id,
    receiptNumber,
    provider: order.provider || "manual",
    providerOrderId: input.providerOrderId ?? order.providerOrderId,
    providerPaymentId: input.providerPaymentId ?? order.providerPaymentId,
    providerSignature: input.providerSignature ?? order.providerSignature,
    gatewayResponse: input.gatewayResponse ?? order.gatewayResponse ?? undefined,
  });

  if (input.metadata) {
    await AdminRepository.updatePaymentOrder(order.id, {
      metadata: input.metadata,
    });
  }

  return {
    order: formatPaymentOrder(finalized.order),
    enrollment: finalized.enrollment,
  };
};

export const deletePaymentOrderService = async (
  admin: AdminContext,
  orderId: string
) => {
  assertAdminPermission(admin, "payment:manage");
  const existing = await AdminRepository.findPaymentOrderById(orderId);
  if (!existing) throw new AppHttpError(404, "Payment order not found");
  await AdminRepository.softDeletePaymentOrder(orderId);
  return { id: orderId, deleted: true };
};

export const listPaymentOrdersService = async (
  admin: AdminContext,
  filters: { userId?: string; courseId?: string; status?: string }
) => {
  assertAdminPermission(admin, "payment:manage");
  const rows = await AdminRepository.listPaymentOrders(filters);
  return rows.map(formatPaymentOrder);
};
