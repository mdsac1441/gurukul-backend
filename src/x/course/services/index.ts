import CourseRepository, { ListCoursesFilter } from "../repositories";
import {
  AppHttpError,
  calculateDiscountPercent,
  computeValidityState,
  isUuid,
  paiseToInr,
  resolveUserRecord,
} from "../helpers";

const MAX_INT4 = 2_147_483_647;
const MAX_MATERIAL_SEARCH_LENGTH = 100;

const assertOptionalIntegerRange = (
  value: number | undefined,
  fieldName: string,
  min: number,
  max: number
): number | undefined => {
  if (value === undefined) return undefined;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new AppHttpError(400, `Invalid ${fieldName}`);
  }
  return value;
};

const ensureActiveEnrollment = async (
  userId: string,
  courseOrEnrollmentId: string
) => {
  const enrollment =
    await CourseRepository.findUserEnrollmentByCourseOrEnrollmentId(
      userId,
      courseOrEnrollmentId
    );
  if (!enrollment) {
    throw new AppHttpError(403, "You are not enrolled in this course");
  }

  const validity = computeValidityState(
    enrollment.status,
    enrollment.validUntil
  );
  if (validity.effectiveStatus !== "ACTIVE" || validity.isExpired) {
    throw new AppHttpError(
      403,
      "Your course enrollment has expired or is not active"
    );
  }

  return { enrollment, validity };
};

export const listCoursesService = async (
  query: ListCoursesFilter,
  optionalAuthId: string | null
) => {
  if (
    !Number.isInteger(query.page) ||
    query.page < 1 ||
    query.page > 10_000
  ) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (
    !Number.isInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > 50
  ) {
    throw new AppHttpError(400, "Invalid limit");
  }

  const { rows, total } = await CourseRepository.listPublishedCourses(query);
  const courseIds = rows.map((c) => c.id);

  let resolvedUserId: string | null = null;
  if (optionalAuthId) {
    try {
      const userRecord = await resolveUserRecord(optionalAuthId);
      resolvedUserId = userRecord.id;
    } catch {
      resolvedUserId = null;
    }
  }

  const [subjectRows, lectureCountRows, enrollmentRows] = await Promise.all([
    CourseRepository.findSubjectsByCourseIds(courseIds),
    CourseRepository.findLectureCountsByCourseIds(courseIds),
    resolvedUserId
      ? CourseRepository.findUserEnrollmentsByCourseIds(
          resolvedUserId,
          courseIds
        )
      : Promise.resolve([]),
  ]);

  const subjectsByCourse = new Map<string, typeof subjectRows>();
  for (const subject of subjectRows) {
    const list = subjectsByCourse.get(subject.courseId) ?? [];
    list.push(subject);
    subjectsByCourse.set(subject.courseId, list);
  }

  const lectureStatsByCourse = new Map(
    lectureCountRows.map((row) => [row.courseId, row])
  );
  const enrollmentsByCourse = new Map(
    enrollmentRows.map((row) => [row.courseId, row])
  );

  const items = rows.map((course) => {
    const courseSubjectList = subjectsByCourse.get(course.id) ?? [];
    const lectureStats = lectureStatsByCourse.get(course.id);
    const enrollment = enrollmentsByCourse.get(course.id);
    const validity = enrollment
      ? computeValidityState(enrollment.status, enrollment.validUntil)
      : null;

    const totalLecturesCount = Math.max(
      lectureStats?.totalLectures ?? 0,
      course.totalLecturesCount
    );
    const totalDurationSec = Math.max(
      lectureStats?.totalDurationSec ?? 0,
      course.totalDurationSec
    );

    return {
      id: course.id,
      slug: course.slug,
      title: course.title,
      subtitle: course.subtitle,
      thumbnailUrl: course.thumbnailUrl,
      bannerUrl: course.bannerUrl,
      category: course.category,
      classLevel: course.classLevel,
      board: course.board,
      language: course.language,
      mediums: course.mediums,
      originalPrice: paiseToInr(course.originalPricePaise),
      price: paiseToInr(course.pricePaise),
      discountPercent: calculateDiscountPercent(
        course.originalPricePaise,
        course.pricePaise
      ),
      currency: course.currency,
      isFree: course.isFree,
      isPopular: course.isPopular,
      validityDays: course.validityDays,
      startDate: course.startDate,
      endDate: course.endDate,
      rating: course.rating,
      enrolledCount: course.enrolledCount,
      totalLecturesCount,
      totalDurationSec,
      subjects: courseSubjectList.map((s) => ({
        id: s.id,
        title: s.title,
        slug: s.slug,
        iconUrl: s.iconUrl,
        colorHex: s.colorHex,
      })),
      isEnrolled: Boolean(
        enrollment &&
          validity?.effectiveStatus === "ACTIVE" &&
          !validity.isExpired
      ),
      enrollmentStatus: validity?.effectiveStatus ?? null,
      enrollmentId: enrollment?.id ?? null,
    };
  });

  const totalPages = Math.max(1, Math.ceil(total / query.limit));

  return {
    courses: items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNext: query.page < totalPages,
      hasPrev: query.page > 1,
    },
  };
};

export const getCourseDetailsService = async (
  courseIdOrSlug: string,
  optionalAuthId: string | null
) => {
  const course = await CourseRepository.findCourseByIdOrSlug(courseIdOrSlug);
  if (!course) {
    throw new AppHttpError(404, "Course not found");
  }

  let resolvedUserId: string | null = null;
  if (optionalAuthId) {
    try {
      const userRecord = await resolveUserRecord(optionalAuthId);
      resolvedUserId = userRecord.id;
    } catch {
      resolvedUserId = null;
    }
  }

  const enrollment = resolvedUserId
    ? await CourseRepository.findUserEnrollmentForCourse(
        resolvedUserId,
        course.id
      )
    : null;

  if (course.status !== "PUBLISHED" && !enrollment) {
    throw new AppHttpError(404, "Course not found");
  }

  const bundle = await CourseRepository.findCourseDetailsBundle(course.id);

  const lessonsBySection = new Map<string, typeof bundle.lessons>();
  for (const lesson of bundle.lessons) {
    const list = lessonsBySection.get(lesson.sectionId) ?? [];
    list.push(lesson);
    lessonsBySection.set(lesson.sectionId, list);
  }

  const materialsBySection = new Map<string, typeof bundle.materials>();
  for (const mat of bundle.materials) {
    if (!mat.sectionId) continue;
    const list = materialsBySection.get(mat.sectionId) ?? [];
    list.push(mat);
    materialsBySection.set(mat.sectionId, list);
  }

  const sectionsBySubject = new Map<string, typeof bundle.sections>();
  for (const section of bundle.sections) {
    const list = sectionsBySubject.get(section.subjectId) ?? [];
    list.push(section);
    sectionsBySubject.set(section.subjectId, list);
  }

  const subjects = bundle.subjects.map((subject) => {
    const chapters = (sectionsBySubject.get(subject.id) ?? []).map((sec) => {
      const chapterLessons = lessonsBySection.get(sec.id) ?? [];
      const chapterMaterials = materialsBySection.get(sec.id) ?? [];
      return {
        id: sec.id,
        chapterNumber: sec.chapterNumber,
        title: sec.title,
        description: sec.description,
        category: sec.category,
        isFreePreview: sec.isFreePreview,
        lecturesCount: chapterLessons.length,
        pdfsCount: chapterMaterials.filter((m) => m.category !== "DPP").length,
        dppsCount: chapterMaterials.filter((m) => m.category === "DPP").length,
        lectures: chapterLessons.map((l) => ({
          id: l.id,
          lectureNumber: l.lectureNumber,
          title: l.title,
          lessonType: l.lessonType,
          durationSec: l.durationSec,
          isFreePreview: l.isFreePreview,
        })),
      };
    });

    return {
      id: subject.id,
      title: subject.title,
      slug: subject.slug,
      description: subject.description,
      iconUrl: subject.iconUrl,
      colorHex: subject.colorHex,
      chaptersCount: chapters.length,
      lecturesCount: chapters.reduce((sum, c) => sum + c.lecturesCount, 0),
      chapters,
    };
  });

  const totalLecturesCount = Math.max(
    bundle.lessons.length,
    course.totalLecturesCount
  );
  const totalDurationSec = Math.max(
    bundle.lessons.reduce((sum, l) => sum + l.durationSec, 0),
    course.totalDurationSec
  );

  const enrollmentValidity = enrollment
    ? computeValidityState(enrollment.status, enrollment.validUntil)
    : null;

  return {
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
    rating: course.rating,
    enrolledCount: course.enrolledCount,
    totalLecturesCount,
    totalDurationSec,
    inclusions: course.inclusions,
    syllabus: course.syllabus,
    subjects,
    timetable: bundle.timetableRows.map((t) => ({
      id: t.id,
      title: t.title,
      dayOfWeek: t.dayOfWeek,
      sessionDate: t.sessionDate,
      startTime: t.startTime,
      endTime: t.endTime,
      sessionType: t.sessionType,
      subject: t.subjectId ? { id: t.subjectId, title: t.subjectTitle } : null,
      faculty: t.facultyId
        ? {
            id: t.facultyId,
            name: t.facultyName,
            avatarUrl: t.facultyAvatarUrl,
          }
        : null,
    })),
    faculties: bundle.facultyRows.map((f) => ({
      id: f.id,
      name: f.name,
      title: f.title,
      bio: f.bio,
      avatarUrl: f.avatarUrl,
      qualification: f.qualification,
      experienceYears: f.experienceYears,
      subjects: f.subjects,
      role: f.role,
    })),
    pricing: {
      originalPrice: paiseToInr(course.originalPricePaise),
      price: paiseToInr(course.pricePaise),
      discountAmount: paiseToInr(
        Math.max(0, course.originalPricePaise - course.pricePaise)
      ),
      discountPercent: calculateDiscountPercent(
        course.originalPricePaise,
        course.pricePaise
      ),
      currency: course.currency,
      isFree: course.isFree,
    },
    coupons: bundle.couponRows.map((c) => ({
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      discountValue:
        c.discountType === "FIXED"
          ? paiseToInr(c.discountValue)
          : c.discountValue,
      maxDiscount: c.maxDiscountPaise ? paiseToInr(c.maxDiscountPaise) : null,
      minOrderAmount: paiseToInr(c.minOrderAmountPaise),
      expiresAt: c.expiresAt,
    })),
    validity: {
      validityDays: course.validityDays,
      validUntil: course.validUntil,
      startDate: course.startDate,
      endDate: course.endDate,
    },
    enrollment: {
      isEnrolled: Boolean(
        enrollment &&
          enrollmentValidity?.effectiveStatus === "ACTIVE" &&
          !enrollmentValidity.isExpired
      ),
      enrollmentId: enrollment?.id ?? null,
      status: enrollmentValidity?.effectiveStatus ?? null,
      enrolledAt: enrollment?.enrolledAt ?? null,
      validUntil: enrollment?.validUntil ?? null,
      daysRemaining: enrollmentValidity?.daysRemaining ?? 0,
      isExpired: enrollmentValidity?.isExpired ?? false,
      medium: enrollment?.medium ?? null,
      progressPercent: enrollment?.progressPercent ?? 0,
    },
  };
};

export const listMyEnrolledCoursesService = async (authId: string) => {
  const userRecord = await resolveUserRecord(authId);
  const rows = await CourseRepository.listUserEnrollments(userRecord.id);
  const courseIds = rows.map((r) => r.course.id);
  const lectureCounts =
    await CourseRepository.findLectureCountsByCourseIds(courseIds);
  const lectureCountMap = new Map(
    lectureCounts.map((row) => [row.courseId, row.totalLectures])
  );

  return rows.map((row) => {
    const validity = computeValidityState(
      row.enrollment.status,
      row.enrollment.validUntil
    );
    const totalLectures = Math.max(
      lectureCountMap.get(row.course.id) ?? 0,
      row.enrollment.totalLecturesCount,
      row.course.totalLecturesCount
    );
    const completedLectures = row.enrollment.completedLecturesCount;
    const progressPercent =
      totalLectures > 0
        ? Math.min(100, Math.round((completedLectures / totalLectures) * 100))
        : row.enrollment.progressPercent;

    return {
      enrollmentId: row.enrollment.id,
      courseId: row.course.id,
      slug: row.course.slug,
      title: row.course.title,
      subtitle: row.course.subtitle,
      thumbnailUrl: row.course.thumbnailUrl,
      category: row.course.category,
      classLevel: row.course.classLevel,
      board: row.course.board,
      language: row.course.language,
      medium: row.enrollment.medium,
      status: validity.effectiveStatus,
      progressPercent,
      completedLectures,
      totalLectures,
      lastWatchedLecture: row.lastLesson?.id
        ? {
            lectureId: row.lastLesson.id,
            lectureNumber: row.lastLesson.lectureNumber,
            title: row.lastLesson.title,
            subjectId: row.lastSubject?.id ?? null,
            subjectTitle: row.lastSubject?.title ?? null,
            chapterId: row.lastSection?.id ?? null,
            chapterNumber: row.lastSection?.chapterNumber ?? null,
            chapterTitle: row.lastSection?.title ?? null,
            currentTimeSec: row.lastProgress?.currentTimeSec ?? 0,
            durationSec:
              row.lastLesson.durationSec || row.lastProgress?.durationSec || 0,
            watchedPercent: row.lastProgress?.watchedPercent ?? 0,
            isCompleted: row.lastProgress?.isCompleted ?? false,
            lastWatchedAt:
              row.lastProgress?.lastWatchedAt ?? row.enrollment.lastWatchedAt,
          }
        : null,
      validity: {
        enrolledAt: row.enrollment.enrolledAt,
        validFrom: row.enrollment.validFrom,
        validUntil: row.enrollment.validUntil,
        daysRemaining: validity.daysRemaining,
        isExpired: validity.isExpired,
      },
    };
  });
};

export const getEnrolledBatchDetailsService = async (
  authId: string,
  courseOrEnrollmentId: string
) => {
  const userRecord = await resolveUserRecord(authId);
  const enrollment =
    await CourseRepository.findUserEnrollmentByCourseOrEnrollmentId(
      userRecord.id,
      courseOrEnrollmentId
    );
  if (!enrollment) {
    throw new AppHttpError(403, "You are not enrolled in this batch");
  }

  const validity = computeValidityState(
    enrollment.status,
    enrollment.validUntil
  );
  if (validity.effectiveStatus !== "ACTIVE" || validity.isExpired) {
    throw new AppHttpError(
      403,
      "Your course enrollment has expired or is inactive"
    );
  }
  const data = await CourseRepository.findEnrolledBatchData(
    userRecord.id,
    enrollment.courseId
  );
  if (!data.course) {
    throw new AppHttpError(404, "Course batch not found");
  }

  const completedLessonIds = new Set(
    data.progressRows.filter((p) => p.isCompleted).map((p) => p.lessonId)
  );

  const lessonsBySubject = new Map<string, typeof data.lessons>();
  for (const lesson of data.lessons) {
    const list = lessonsBySubject.get(lesson.subjectId) ?? [];
    list.push(lesson);
    lessonsBySubject.set(lesson.subjectId, list);
  }

  const materialsBySubject = new Map<string, typeof data.materials>();
  for (const mat of data.materials) {
    if (!mat.subjectId) continue;
    const list = materialsBySubject.get(mat.subjectId) ?? [];
    list.push(mat);
    materialsBySubject.set(mat.subjectId, list);
  }

  const subjects = data.subjects.map(({ subject, faculty }) => {
    const subjectLessons = lessonsBySubject.get(subject.id) ?? [];
    const subjectMaterials = materialsBySubject.get(subject.id) ?? [];
    const totalVideos = subjectLessons.length;
    const completedVideos = subjectLessons.filter((l) =>
      completedLessonIds.has(l.id)
    ).length;
    const slidePdfCount = subjectLessons.filter((l) =>
      Boolean(l.slidePdfUrl)
    ).length;
    const materialPdfCount = subjectMaterials.filter(
      (m) => m.category !== "DPP"
    ).length;
    const dppCount = subjectMaterials.filter(
      (m) => m.category === "DPP"
    ).length;
    const chaptersCount = new Set(subjectLessons.map((l) => l.sectionId)).size;
    const progressPercent =
      totalVideos > 0 ? Math.round((completedVideos / totalVideos) * 100) : 0;

    return {
      id: subject.id,
      title: subject.title,
      slug: subject.slug,
      description: subject.description,
      iconUrl: subject.iconUrl,
      colorHex: subject.colorHex,
      faculty: faculty?.id ? faculty : null,
      chaptersCount,
      videoCount: totalVideos,
      pdfCount: slidePdfCount + materialPdfCount,
      dppCount,
      completedLectures: completedVideos,
      totalLectures: totalVideos,
      progressPercent,
    };
  });

  const totalVideos = data.lessons.length;
  const completedLectures = data.lessons.filter((l) =>
    completedLessonIds.has(l.id)
  ).length;
  const totalDurationSec = data.lessons.reduce(
    (sum, l) => sum + l.durationSec,
    0
  );
  const totalSlidePdfs = data.lessons.filter((l) =>
    Boolean(l.slidePdfUrl)
  ).length;
  const totalMaterialPdfs = data.materials.filter(
    (m) => m.category !== "DPP"
  ).length;
  const totalDpps = data.materials.filter((m) => m.category === "DPP").length;

  const overallProgressPercent =
    totalVideos > 0
      ? Math.round((completedLectures / totalVideos) * 100)
      : enrollment.progressPercent;

  const batchLevelResources = data.materials
    .filter((m) => m.scope === "BATCH")
    .map((m) => ({
      id: m.id,
      title: m.title,
      category: m.category,
      fileUrl: m.fileUrl,
      pageCount: m.pageCount,
      fileSizeBytes: m.fileSizeBytes,
    }));

  return {
    batch: {
      enrollmentId: enrollment.id,
      courseId: data.course.id,
      slug: data.course.slug,
      title: data.course.title,
      subtitle: data.course.subtitle,
      thumbnailUrl: data.course.thumbnailUrl,
      bannerUrl: data.course.bannerUrl,
      category: data.course.category,
      classLevel: data.course.classLevel,
      board: data.course.board,
      language: data.course.language,
      medium: enrollment.medium,
      status: validity.effectiveStatus,
    },
    overallProgress: {
      progressPercent: overallProgressPercent,
      completedLectures,
      totalLectures: totalVideos,
      totalDurationSec,
    },
    resources: {
      totalVideos,
      totalPdfs: totalSlidePdfs + totalMaterialPdfs,
      totalDpps,
      batchResources: batchLevelResources,
    },
    subjects,
    validity: {
      enrolledAt: enrollment.enrolledAt,
      validFrom: enrollment.validFrom,
      validUntil: enrollment.validUntil,
      daysRemaining: validity.daysRemaining,
      isExpired: validity.isExpired,
    },
  };
};

export const listChaptersBySubjectService = async (
  authId: string,
  courseOrEnrollmentId: string,
  subjectId: string,
  query: { category?: string; search?: string }
) => {
  if (!isUuid(subjectId)) {
    throw new AppHttpError(400, "Invalid subjectId");
  }

  const userRecord = await resolveUserRecord(authId);
  const { enrollment } = await ensureActiveEnrollment(
    userRecord.id,
    courseOrEnrollmentId
  );

  const data = await CourseRepository.findSubjectChaptersWithProgress(
    userRecord.id,
    enrollment.courseId,
    subjectId,
    query.category,
    query.search
  );

  if (!data) {
    throw new AppHttpError(404, "Subject not found in this course");
  }

  const progressMap = new Map(
    data.progressRows.map((p) => [p.lessonId, p])
  );

  const chapters = data.sections.map((section) => {
    const sectionLessons = data.lessons.filter(
      (l) => l.sectionId === section.id
    );
    const sectionMaterials = data.materials.filter(
      (m) => m.sectionId === section.id
    );

    const videoCount = sectionLessons.length;
    const slidePdfCount = sectionLessons.filter((l) =>
      Boolean(l.slidePdfUrl)
    ).length;
    const materialPdfCount = sectionMaterials.filter(
      (m) => m.category !== "DPP"
    ).length;
    const dppCount = sectionMaterials.filter(
      (m) => m.category === "DPP"
    ).length;

    const completedLectures = sectionLessons.filter(
      (l) => progressMap.get(l.id)?.isCompleted
    ).length;
    const anyWatched = sectionLessons.some((l) => {
      const p = progressMap.get(l.id);
      return Boolean(p && (p.watchedPercent > 0 || p.isCompleted));
    });

    const progressPercent =
      videoCount > 0 ? Math.round((completedLectures / videoCount) * 100) : 0;

    let status: "LOCKED" | "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED" =
      "NOT_STARTED";
    if (section.isLocked) {
      status = "LOCKED";
    } else if (videoCount > 0 && completedLectures === videoCount) {
      status = "COMPLETED";
    } else if (anyWatched) {
      status = "IN_PROGRESS";
    }

    return {
      id: section.id,
      chapterNumber: section.chapterNumber,
      title: section.title,
      description: section.description,
      category: section.category,
      status,
      videoCount,
      pdfCount: slidePdfCount + materialPdfCount,
      dppCount,
      completedLectures,
      totalLectures: videoCount,
      progressPercent,
    };
  });

  return {
    subject: {
      id: data.subject.id,
      title: data.subject.title,
      slug: data.subject.slug,
      description: data.subject.description,
    },
    categories: data.categories,
    chapters,
  };
};

export const getChapterDetailsService = async (
  authId: string,
  chapterId: string
) => {
  if (!isUuid(chapterId)) {
    throw new AppHttpError(400, "Invalid chapterId");
  }

  const userRecord = await resolveUserRecord(authId);
  const chapter = await CourseRepository.findChapterById(chapterId);
  if (!chapter) {
    throw new AppHttpError(404, "Chapter not found");
  }

  const { enrollment } = await ensureActiveEnrollment(
    userRecord.id,
    chapter.courseId
  );

  const data = await CourseRepository.findChapterDetails(
    userRecord.id,
    enrollment.id,
    chapter.id
  );

  const progressMap = new Map(
    data.progressRows.map((p) => [p.lessonId, p])
  );
  const dppCompletionMap = new Map(
    data.completionRows.map((c) => [c.materialId, c])
  );

  const lectures = data.lessons.map(({ lesson, faculty }) => {
    const progress = progressMap.get(lesson.id);
    const watchedPercent = progress?.watchedPercent ?? 0;
    const isCompleted = progress?.isCompleted ?? false;
    const currentTimeSec = progress?.currentTimeSec ?? 0;

    let status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED" = "NOT_STARTED";
    if (isCompleted) {
      status = "COMPLETED";
    } else if (watchedPercent > 0 || currentTimeSec > 0) {
      status = "IN_PROGRESS";
    }

    return {
      id: lesson.id,
      lectureNumber: lesson.lectureNumber,
      title: lesson.title,
      description: lesson.description,
      lessonType: lesson.lessonType,
      durationSec: lesson.durationSec,
      videoUrl: lesson.videoUrl,
      thumbnailUrl: lesson.thumbnailUrl,
      currentTimeSec,
      watchedPercent,
      isCompleted,
      status,
      faculty: faculty?.id ? faculty : null,
      slidePdf: lesson.slidePdfUrl
        ? {
            title: lesson.slidePdfTitle ?? `${lesson.title} Slides`,
            url: lesson.slidePdfUrl,
            pageCount: lesson.slidePdfPages ?? 0,
            fileSizeBytes: lesson.slidePdfSizeBytes ?? 0,
          }
        : null,
    };
  });

  const dpps = data.materials
    .filter((m) => m.category === "DPP")
    .map((m) => {
      const completion = dppCompletionMap.get(m.id);
      return {
        id: m.id,
        title: m.title,
        category: m.category,
        fileUrl: m.fileUrl,
        pageCount: m.pageCount,
        fileSizeBytes: m.fileSizeBytes,
        isCompleted: Boolean(completion?.isCompleted),
        completedAt: completion?.completedAt ?? null,
      };
    });

  const pdfs = data.materials
    .filter((m) => m.category !== "DPP")
    .map((m) => ({
      id: m.id,
      title: m.title,
      category: m.category,
      fileUrl: m.fileUrl,
      pageCount: m.pageCount,
      fileSizeBytes: m.fileSizeBytes,
    }));

  const completedLectures = lectures.filter((l) => l.isCompleted).length;
  const progressPercent =
    lectures.length > 0
      ? Math.round((completedLectures / lectures.length) * 100)
      : 0;

  return {
    chapter: {
      id: chapter.id,
      courseId: chapter.courseId,
      subjectId: chapter.subjectId,
      chapterNumber: chapter.chapterNumber,
      title: chapter.title,
      description: chapter.description,
      category: chapter.category,
      enrollmentId: enrollment.id,
      completedLectures,
      totalLectures: lectures.length,
      progressPercent,
    },
    lectures,
    dpps,
    pdfs,
  };
};

export const getLecturePlaybackDetailsService = async (
  authId: string,
  lectureId: string
) => {
  if (!isUuid(lectureId)) {
    throw new AppHttpError(400, "Invalid lectureId");
  }

  const userRecord = await resolveUserRecord(authId);
  const found = await CourseRepository.findLectureById(lectureId);
  if (!found) {
    throw new AppHttpError(404, "Lecture not found");
  }

  const { enrollment } = await ensureActiveEnrollment(
    userRecord.id,
    found.lesson.courseId
  );

  const context = await CourseRepository.findLecturePlaybackContext(
    userRecord.id,
    found.lesson.courseId,
    found.lesson.subjectId,
    found.lesson.sectionId,
    found.lesson.id
  );

  const progressMap = new Map(
    context.subjectProgress.map((p) => [p.lessonId, p])
  );

  const currentIdx = context.subjectLectures.findIndex(
    (item) => item.lesson.id === found.lesson.id
  );
  const upcoming =
    currentIdx >= 0 ? context.subjectLectures.slice(currentIdx + 1) : [];

  const upNext = upcoming.map((item) => {
    const p = progressMap.get(item.lesson.id);
    return {
      id: item.lesson.id,
      lectureNumber: item.lesson.lectureNumber,
      title: item.lesson.title,
      durationSec: item.lesson.durationSec,
      thumbnailUrl: item.lesson.thumbnailUrl,
      chapterId: item.lesson.sectionId,
      chapterNumber: item.sectionNumber,
      chapterTitle: item.sectionTitle,
      facultyName: item.facultyName ?? null,
      watchedPercent: p?.watchedPercent ?? 0,
      isCompleted: p?.isCompleted ?? false,
    };
  });

  return {
    enrollmentId: enrollment.id,
    lecture: {
      id: found.lesson.id,
      courseId: found.lesson.courseId,
      subject: found.subject?.id ? found.subject : null,
      chapter: found.section?.id ? found.section : null,
      lectureNumber: found.lesson.lectureNumber,
      title: found.lesson.title,
      description: found.lesson.description,
      lessonType: found.lesson.lessonType,
      videoUrl: found.lesson.videoUrl,
      thumbnailUrl: found.lesson.thumbnailUrl,
      durationSec: found.lesson.durationSec,
    },
    faculty: found.faculty?.id ? found.faculty : null,
    progress: {
      currentTimeSec: context.currentProgress?.currentTimeSec ?? 0,
      durationSec:
        found.lesson.durationSec || context.currentProgress?.durationSec || 0,
      watchedPercent: context.currentProgress?.watchedPercent ?? 0,
      isCompleted: context.currentProgress?.isCompleted ?? false,
      lastWatchedAt: context.currentProgress?.lastWatchedAt ?? null,
    },
    slidePdf: found.lesson.slidePdfUrl
      ? {
          title: found.lesson.slidePdfTitle ?? `${found.lesson.title} Slides`,
          url: found.lesson.slidePdfUrl,
          pageCount: found.lesson.slidePdfPages ?? 0,
          fileSizeBytes: found.lesson.slidePdfSizeBytes ?? 0,
        }
      : null,
    upNext,
  };
};

export const listStudyMaterialPdfsService = async (
  authId: string,
  courseOrEnrollmentId: string,
  query: {
    subjectId?: string;
    chapterId?: string;
    category?: string;
    scope?: "BATCH" | "SUBJECT" | "CHAPTER" | "LESSON";
    search?: string;
  }
) => {
  if (query.subjectId !== undefined && !isUuid(query.subjectId)) {
    throw new AppHttpError(400, "Invalid subjectId");
  }
  if (query.chapterId !== undefined && !isUuid(query.chapterId)) {
    throw new AppHttpError(400, "Invalid chapterId");
  }
  if (
    query.scope !== undefined &&
    !["BATCH", "SUBJECT", "CHAPTER", "LESSON"].includes(query.scope)
  ) {
    throw new AppHttpError(400, "Invalid scope");
  }
  if (
    query.search !== undefined &&
    query.search.trim().length > MAX_MATERIAL_SEARCH_LENGTH
  ) {
    throw new AppHttpError(
      400,
      `search must be at most ${MAX_MATERIAL_SEARCH_LENGTH} characters`
    );
  }

  const userRecord = await resolveUserRecord(authId);
  const { enrollment } = await ensureActiveEnrollment(
    userRecord.id,
    courseOrEnrollmentId
  );

  const data = await CourseRepository.listMaterialsForCourse(
    enrollment.courseId,
    query
  );

  const materials = data.materials.map(({ material, subject, chapter }) => ({
    id: material.id,
    title: material.title,
    category: material.category,
    scope: material.scope,
    fileUrl: material.fileUrl,
    pageCount: material.pageCount,
    fileSizeBytes: material.fileSizeBytes,
    subject: subject?.id ? subject : null,
    chapter: chapter?.id ? chapter : null,
    lessonId: material.lessonId,
    createdAt: material.createdAt,
  }));

  const categories = Array.from(
    new Set(materials.map((m) => m.category))
  );

  return {
    courseId: enrollment.courseId,
    enrollmentId: enrollment.id,
    materials,
    filters: {
      subjects: data.subjects,
      categories,
    },
  };
};

export const getContinueLearningService = async (authId: string) => {
  const userRecord = await resolveUserRecord(authId);
  const row = await CourseRepository.findContinueLearning(userRecord.id);

  if (!row) {
    return null;
  }

  return {
    enrollmentId: row.enrollment.id,
    course: row.course,
    subject: row.subject,
    chapter: row.chapter,
    lecture: {
      id: row.lecture.id,
      lectureNumber: row.lecture.lectureNumber,
      title: row.lecture.title,
      thumbnailUrl: row.lecture.thumbnailUrl,
      videoUrl: row.lecture.videoUrl,
    },
    currentTimeSec: row.progress.currentTimeSec,
    durationSec: row.lecture.durationSec || row.progress.durationSec,
    watchedPercent: row.progress.watchedPercent,
    isCompleted: row.progress.isCompleted,
    lastWatchedAt: row.progress.lastWatchedAt,
  };
};

export const updateMaterialCompletionService = async (
  authId: string,
  materialId: string,
  isCompleted: boolean
) => {
  if (!isUuid(materialId)) {
    throw new AppHttpError(400, "Invalid materialId");
  }
  if (typeof isCompleted !== "boolean") {
    throw new AppHttpError(400, "isCompleted must be a boolean");
  }

  const userRecord = await resolveUserRecord(authId);
  const material = await CourseRepository.findMaterialById(materialId);
  if (!material) {
    throw new AppHttpError(404, "Study material not found");
  }

  const { enrollment } = await ensureActiveEnrollment(
    userRecord.id,
    material.courseId
  );

  const completion = await CourseRepository.setMaterialCompletion({
    userId: userRecord.id,
    enrollmentId: enrollment.id,
    materialId: material.id,
    isCompleted,
  });

  return {
    materialId: material.id,
    enrollmentId: enrollment.id,
    isCompleted,
    completedAt: isCompleted ? completion?.completedAt ?? null : null,
  };
};

export const updateLectureProgressService = async (
  authId: string,
  input: {
    lectureId: string;
    enrollmentId?: string;
    batchId?: string;
    currentTimeSec?: number;
    durationSec?: number;
    watchedPercent?: number;
    isCompleted?: boolean;
  }
) => {
  if (!isUuid(input.lectureId)) {
    throw new AppHttpError(400, "Invalid lectureId");
  }
  if (input.enrollmentId !== undefined && !isUuid(input.enrollmentId)) {
    throw new AppHttpError(400, "Invalid enrollmentId");
  }
  if (input.batchId !== undefined && !isUuid(input.batchId)) {
    throw new AppHttpError(400, "Invalid batchId");
  }

  const currentTimeSec = assertOptionalIntegerRange(
    input.currentTimeSec,
    "currentTimeSec",
    0,
    MAX_INT4
  );
  const durationSec = assertOptionalIntegerRange(
    input.durationSec,
    "durationSec",
    0,
    MAX_INT4
  );
  const watchedPercent = assertOptionalIntegerRange(
    input.watchedPercent,
    "watchedPercent",
    0,
    100
  );
  if (
    input.isCompleted !== undefined &&
    typeof input.isCompleted !== "boolean"
  ) {
    throw new AppHttpError(400, "Invalid isCompleted");
  }

  const hasProgressField =
    currentTimeSec !== undefined ||
    durationSec !== undefined ||
    watchedPercent !== undefined ||
    input.isCompleted !== undefined;

  if (!hasProgressField) {
    throw new AppHttpError(
      400,
      "At least one progress field (currentTimeSec, durationSec, watchedPercent, isCompleted) must be provided with lectureId"
    );
  }

  const userRecord = await resolveUserRecord(authId);

  return CourseRepository.updateLectureProgressTx({
    userId: userRecord.id,
    lectureId: input.lectureId,
    enrollmentId: input.enrollmentId,
    batchId: input.batchId,
    currentTimeSec,
    durationSec,
    watchedPercent,
    isCompleted: input.isCompleted,
  });
};
