import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  coupons,
  courseEnrollments,
  courseFaculties,
  courseLessons,
  courseMaterials,
  courses,
  courseSections,
  courseSubjects,
  courseTimetables,
  DBClient,
  faculties,
  lessonProgress,
  materialCompletions,
} from "../../../databases/postgres/schema";
import { AppHttpError, isUuid } from "../helpers";

export interface ListCoursesFilter {
  search?: string;
  category?: string;
  classLevel?: string;
  board?: string;
  language?: string;
  popular?: boolean;
  isFree?: boolean;
  sortBy?: "popular" | "price_asc" | "price_desc" | "newest";
  page: number;
  limit: number;
}

export interface UpdateLectureProgressInput {
  userId: string;
  lectureId: string;
  enrollmentId?: string;
  batchId?: string;
  currentTimeSec?: number;
  durationSec?: number;
  watchedPercent?: number;
  isCompleted?: boolean;
}

export default class CourseRepository {
  static async listPublishedCourses(filter: ListCoursesFilter) {
    const conditions = [
      eq(courses.status, "PUBLISHED"),
      isNull(courses.deletedAt),
    ];

    if (filter.category) {
      conditions.push(ilike(courses.category, filter.category.trim()));
    }
    if (filter.classLevel) {
      conditions.push(ilike(courses.classLevel, filter.classLevel.trim()));
    }
    if (filter.board) {
      conditions.push(ilike(courses.board, filter.board.trim()));
    }
    if (filter.language) {
      conditions.push(ilike(courses.language, filter.language.trim()));
    }
    if (typeof filter.popular === "boolean") {
      conditions.push(eq(courses.isPopular, filter.popular));
    }
    if (typeof filter.isFree === "boolean") {
      conditions.push(eq(courses.isFree, filter.isFree));
    }
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      const matchingSubjectCourseIds = DBClient.select({
        courseId: courseSubjects.courseId,
      })
        .from(courseSubjects)
        .where(
          and(
            ilike(courseSubjects.title, pattern),
            isNull(courseSubjects.deletedAt)
          )
        );

      conditions.push(
        or(
          ilike(courses.title, pattern),
          ilike(courses.subtitle, pattern),
          ilike(courses.description, pattern),
          ilike(courses.category, pattern),
          inArray(courses.id, matchingSubjectCourseIds)
        )!
      );
    }

    const whereClause = and(...conditions);

    let orderByClause = [desc(courses.isPopular), desc(courses.createdAt)];
    if (filter.sortBy === "price_asc") {
      orderByClause = [asc(courses.pricePaise), desc(courses.createdAt)];
    } else if (filter.sortBy === "price_desc") {
      orderByClause = [desc(courses.pricePaise), desc(courses.createdAt)];
    } else if (filter.sortBy === "newest") {
      orderByClause = [desc(courses.createdAt)];
    }

    const offset = (filter.page - 1) * filter.limit;

    const [rows, [{ count }]] = await Promise.all([
      DBClient.select()
        .from(courses)
        .where(whereClause)
        .orderBy(...orderByClause)
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ count: sql<number>`count(*)::int` })
        .from(courses)
        .where(whereClause),
    ]);

    return { rows, total: count ?? 0 };
  }

  static async findSubjectsByCourseIds(courseIds: string[]) {
    if (courseIds.length === 0) return [];
    return DBClient.select()
      .from(courseSubjects)
      .where(
        and(
          inArray(courseSubjects.courseId, courseIds),
          isNull(courseSubjects.deletedAt)
        )
      )
      .orderBy(asc(courseSubjects.displayOrder), asc(courseSubjects.title));
  }

  static async findLectureCountsByCourseIds(courseIds: string[]) {
    if (courseIds.length === 0) return [];
    return DBClient.select({
      courseId: courseLessons.courseId,
      totalLectures: sql<number>`count(*)::int`,
      totalDurationSec: sql<number>`coalesce(sum(${courseLessons.durationSec}), 0)::int`,
    })
      .from(courseLessons)
      .where(
        and(
          inArray(courseLessons.courseId, courseIds),
          isNull(courseLessons.deletedAt)
        )
      )
      .groupBy(courseLessons.courseId);
  }

  static async findUserEnrollmentsByCourseIds(
    userId: string,
    courseIds: string[]
  ) {
    if (courseIds.length === 0) return [];
    return DBClient.select()
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.userId, userId),
          inArray(courseEnrollments.courseId, courseIds),
          isNull(courseEnrollments.deletedAt)
        )
      );
  }

  static async findCourseByIdOrSlug(courseIdOrSlug: string) {
    const condition = isUuid(courseIdOrSlug)
      ? or(eq(courses.id, courseIdOrSlug), eq(courses.slug, courseIdOrSlug))
      : eq(courses.slug, courseIdOrSlug);

    const [course] = await DBClient.select()
      .from(courses)
      .where(and(condition, isNull(courses.deletedAt)))
      .limit(1);

    return course ?? null;
  }

  static async findCourseDetailsBundle(courseId: string) {
    const [
      subjects,
      sections,
      lessons,
      materials,
      timetableRows,
      facultyRows,
      couponRows,
    ] = await Promise.all([
      DBClient.select()
        .from(courseSubjects)
        .where(
          and(
            eq(courseSubjects.courseId, courseId),
            isNull(courseSubjects.deletedAt)
          )
        )
        .orderBy(asc(courseSubjects.displayOrder), asc(courseSubjects.title)),

      DBClient.select()
        .from(courseSections)
        .where(
          and(
            eq(courseSections.courseId, courseId),
            isNull(courseSections.deletedAt)
          )
        )
        .orderBy(
          asc(courseSections.displayOrder),
          asc(courseSections.chapterNumber)
        ),

      DBClient.select({
        id: courseLessons.id,
        sectionId: courseLessons.sectionId,
        subjectId: courseLessons.subjectId,
        lectureNumber: courseLessons.lectureNumber,
        title: courseLessons.title,
        lessonType: courseLessons.lessonType,
        durationSec: courseLessons.durationSec,
        isFreePreview: courseLessons.isFreePreview,
        displayOrder: courseLessons.displayOrder,
      })
        .from(courseLessons)
        .where(
          and(
            eq(courseLessons.courseId, courseId),
            isNull(courseLessons.deletedAt)
          )
        )
        .orderBy(
          asc(courseLessons.displayOrder),
          asc(courseLessons.lectureNumber)
        ),

      DBClient.select({
        id: courseMaterials.id,
        subjectId: courseMaterials.subjectId,
        sectionId: courseMaterials.sectionId,
        category: courseMaterials.category,
      })
        .from(courseMaterials)
        .where(
          and(
            eq(courseMaterials.courseId, courseId),
            isNull(courseMaterials.deletedAt)
          )
        ),

      DBClient.select({
        id: courseTimetables.id,
        title: courseTimetables.title,
        dayOfWeek: courseTimetables.dayOfWeek,
        sessionDate: courseTimetables.sessionDate,
        startTime: courseTimetables.startTime,
        endTime: courseTimetables.endTime,
        sessionType: courseTimetables.sessionType,
        subjectId: courseTimetables.subjectId,
        subjectTitle: courseSubjects.title,
        facultyId: faculties.id,
        facultyName: faculties.name,
        facultyAvatarUrl: faculties.avatarUrl,
      })
        .from(courseTimetables)
        .leftJoin(
          courseSubjects,
          eq(courseSubjects.id, courseTimetables.subjectId)
        )
        .leftJoin(faculties, eq(faculties.id, courseTimetables.facultyId))
        .where(
          and(
            eq(courseTimetables.courseId, courseId),
            isNull(courseTimetables.deletedAt)
          )
        )
        .orderBy(asc(courseTimetables.displayOrder)),

      DBClient.select({
        id: faculties.id,
        name: faculties.name,
        title: faculties.title,
        bio: faculties.bio,
        avatarUrl: faculties.avatarUrl,
        qualification: faculties.qualification,
        experienceYears: faculties.experienceYears,
        subjects: faculties.subjects,
        role: courseFaculties.role,
        displayOrder: courseFaculties.displayOrder,
      })
        .from(courseFaculties)
        .innerJoin(faculties, eq(faculties.id, courseFaculties.facultyId))
        .where(
          and(
            eq(courseFaculties.courseId, courseId),
            isNull(courseFaculties.deletedAt),
            isNull(faculties.deletedAt)
          )
        )
        .orderBy(asc(courseFaculties.displayOrder)),

      DBClient.select()
        .from(coupons)
        .where(
          and(
            eq(coupons.isActive, true),
            eq(coupons.isPublic, true),
            isNull(coupons.deletedAt),
            or(eq(coupons.courseId, courseId), isNull(coupons.courseId)),
            or(isNull(coupons.startsAt), lte(coupons.startsAt, new Date())),
            or(isNull(coupons.expiresAt), gt(coupons.expiresAt, new Date()))
          )
        ),
    ]);

    return {
      subjects,
      sections,
      lessons,
      materials,
      timetableRows,
      facultyRows,
      couponRows,
    };
  }

  static async findUserEnrollmentForCourse(userId: string, courseId: string) {
    const [enrollment] = await DBClient.select()
      .from(courseEnrollments)
      .where(
        and(
          eq(courseEnrollments.userId, userId),
          eq(courseEnrollments.courseId, courseId),
          isNull(courseEnrollments.deletedAt)
        )
      )
      .limit(1);

    return enrollment ?? null;
  }

  static async findUserEnrollmentByCourseOrEnrollmentId(
    userId: string,
    idOrSlug: string
  ) {
    if (isUuid(idOrSlug)) {
      const [byEnrollment] = await DBClient.select()
        .from(courseEnrollments)
        .where(
          and(
            eq(courseEnrollments.userId, userId),
            or(
              eq(courseEnrollments.id, idOrSlug),
              eq(courseEnrollments.courseId, idOrSlug)
            ),
            isNull(courseEnrollments.deletedAt)
          )
        )
        .limit(1);
      if (byEnrollment) return byEnrollment;
    }

    const course = await this.findCourseByIdOrSlug(idOrSlug);
    if (!course) return null;
    return this.findUserEnrollmentForCourse(userId, course.id);
  }

  static async listUserEnrollments(userId: string) {
    return DBClient.select({
      enrollment: courseEnrollments,
      course: courses,
      lastLesson: {
        id: courseLessons.id,
        title: courseLessons.title,
        lectureNumber: courseLessons.lectureNumber,
        durationSec: courseLessons.durationSec,
        sectionId: courseLessons.sectionId,
        subjectId: courseLessons.subjectId,
      },
      lastSubject: {
        id: courseSubjects.id,
        title: courseSubjects.title,
      },
      lastSection: {
        id: courseSections.id,
        title: courseSections.title,
        chapterNumber: courseSections.chapterNumber,
      },
      lastProgress: {
        currentTimeSec: lessonProgress.currentTimeSec,
        durationSec: lessonProgress.durationSec,
        watchedPercent: lessonProgress.watchedPercent,
        isCompleted: lessonProgress.isCompleted,
        lastWatchedAt: lessonProgress.lastWatchedAt,
      },
    })
      .from(courseEnrollments)
      .innerJoin(courses, eq(courses.id, courseEnrollments.courseId))
      .leftJoin(
        courseLessons,
        eq(courseLessons.id, courseEnrollments.lastWatchedLessonId)
      )
      .leftJoin(courseSubjects, eq(courseSubjects.id, courseLessons.subjectId))
      .leftJoin(courseSections, eq(courseSections.id, courseLessons.sectionId))
      .leftJoin(
        lessonProgress,
        and(
          eq(lessonProgress.userId, userId),
          eq(lessonProgress.lessonId, courseEnrollments.lastWatchedLessonId)
        )
      )
      .where(
        and(
          eq(courseEnrollments.userId, userId),
          isNull(courseEnrollments.deletedAt),
          isNull(courses.deletedAt)
        )
      )
      .orderBy(
        desc(courseEnrollments.lastWatchedAt),
        desc(courseEnrollments.enrolledAt)
      );
  }

  static async findEnrolledBatchData(userId: string, courseId: string) {
    const [
      courseRows,
      subjects,
      lessons,
      materials,
      progressRows,
    ] = await Promise.all([
      DBClient.select()
        .from(courses)
        .where(and(eq(courses.id, courseId), isNull(courses.deletedAt)))
        .limit(1),

      DBClient.select({
        subject: courseSubjects,
        faculty: {
          id: faculties.id,
          name: faculties.name,
          title: faculties.title,
          avatarUrl: faculties.avatarUrl,
        },
      })
        .from(courseSubjects)
        .leftJoin(faculties, eq(faculties.id, courseSubjects.facultyId))
        .where(
          and(
            eq(courseSubjects.courseId, courseId),
            isNull(courseSubjects.deletedAt)
          )
        )
        .orderBy(asc(courseSubjects.displayOrder), asc(courseSubjects.title)),

      DBClient.select({
        id: courseLessons.id,
        subjectId: courseLessons.subjectId,
        sectionId: courseLessons.sectionId,
        durationSec: courseLessons.durationSec,
        slidePdfUrl: courseLessons.slidePdfUrl,
      })
        .from(courseLessons)
        .where(
          and(
            eq(courseLessons.courseId, courseId),
            isNull(courseLessons.deletedAt)
          )
        ),

      DBClient.select()
        .from(courseMaterials)
        .where(
          and(
            eq(courseMaterials.courseId, courseId),
            isNull(courseMaterials.deletedAt)
          )
        )
        .orderBy(asc(courseMaterials.displayOrder)),

      DBClient.select({
        lessonId: lessonProgress.lessonId,
        subjectId: lessonProgress.subjectId,
        isCompleted: lessonProgress.isCompleted,
      })
        .from(lessonProgress)
        .where(
          and(
            eq(lessonProgress.userId, userId),
            eq(lessonProgress.courseId, courseId),
            isNull(lessonProgress.deletedAt)
          )
        ),
    ]);

    return {
      course: courseRows[0] ?? null,
      subjects,
      lessons,
      materials,
      progressRows,
    };
  }

  static async findSubjectChaptersWithProgress(
    userId: string,
    courseId: string,
    subjectId: string,
    category?: string,
    search?: string
  ) {
    const [subjectRow] = await DBClient.select()
      .from(courseSubjects)
      .where(
        and(
          eq(courseSubjects.id, subjectId),
          eq(courseSubjects.courseId, courseId),
          isNull(courseSubjects.deletedAt)
        )
      )
      .limit(1);

    if (!subjectRow) return null;

    const sectionConditions = [
      eq(courseSections.courseId, courseId),
      eq(courseSections.subjectId, subjectId),
      isNull(courseSections.deletedAt),
    ];

    if (category?.trim()) {
      sectionConditions.push(ilike(courseSections.category, category.trim()));
    }
    if (search?.trim()) {
      sectionConditions.push(
        ilike(courseSections.title, `%${search.trim()}%`)
      );
    }

    const [allSections, filteredSections, lessons, materials, progressRows] =
      await Promise.all([
        DBClient.select({ category: courseSections.category })
          .from(courseSections)
          .where(
            and(
              eq(courseSections.courseId, courseId),
              eq(courseSections.subjectId, subjectId),
              isNull(courseSections.deletedAt)
            )
          ),
        DBClient.select()
          .from(courseSections)
          .where(and(...sectionConditions))
          .orderBy(
            asc(courseSections.displayOrder),
            asc(courseSections.chapterNumber)
          ),
        DBClient.select({
          id: courseLessons.id,
          sectionId: courseLessons.sectionId,
          slidePdfUrl: courseLessons.slidePdfUrl,
        })
          .from(courseLessons)
          .where(
            and(
              eq(courseLessons.courseId, courseId),
              eq(courseLessons.subjectId, subjectId),
              isNull(courseLessons.deletedAt)
            )
          ),
        DBClient.select({
          id: courseMaterials.id,
          sectionId: courseMaterials.sectionId,
          category: courseMaterials.category,
        })
          .from(courseMaterials)
          .where(
            and(
              eq(courseMaterials.courseId, courseId),
              eq(courseMaterials.subjectId, subjectId),
              isNull(courseMaterials.deletedAt)
            )
          ),
        DBClient.select({
          lessonId: lessonProgress.lessonId,
          sectionId: lessonProgress.sectionId,
          watchedPercent: lessonProgress.watchedPercent,
          isCompleted: lessonProgress.isCompleted,
        })
          .from(lessonProgress)
          .where(
            and(
              eq(lessonProgress.userId, userId),
              eq(lessonProgress.subjectId, subjectId),
              isNull(lessonProgress.deletedAt)
            )
          ),
      ]);

    return {
      subject: subjectRow,
      categories: Array.from(new Set(allSections.map((s) => s.category))),
      sections: filteredSections,
      lessons,
      materials,
      progressRows,
    };
  }

  static async findChapterById(chapterId: string) {
    if (!isUuid(chapterId)) return null;
    const [section] = await DBClient.select()
      .from(courseSections)
      .where(
        and(eq(courseSections.id, chapterId), isNull(courseSections.deletedAt))
      )
      .limit(1);
    return section ?? null;
  }

  static async findChapterDetails(
    userId: string,
    enrollmentId: string,
    chapterId: string
  ) {
    const [lessons, materials, progressRows, completionRows] = await Promise.all([
      DBClient.select({
        lesson: courseLessons,
        faculty: {
          id: faculties.id,
          name: faculties.name,
          title: faculties.title,
          avatarUrl: faculties.avatarUrl,
        },
      })
        .from(courseLessons)
        .leftJoin(faculties, eq(faculties.id, courseLessons.facultyId))
        .where(
          and(
            eq(courseLessons.sectionId, chapterId),
            isNull(courseLessons.deletedAt)
          )
        )
        .orderBy(
          asc(courseLessons.displayOrder),
          asc(courseLessons.lectureNumber)
        ),

      DBClient.select()
        .from(courseMaterials)
        .where(
          and(
            eq(courseMaterials.sectionId, chapterId),
            isNull(courseMaterials.deletedAt)
          )
        )
        .orderBy(asc(courseMaterials.displayOrder)),

      DBClient.select()
        .from(lessonProgress)
        .where(
          and(
            eq(lessonProgress.userId, userId),
            eq(lessonProgress.sectionId, chapterId),
            isNull(lessonProgress.deletedAt)
          )
        ),

      DBClient.select()
        .from(materialCompletions)
        .where(
          and(
            eq(materialCompletions.userId, userId),
            eq(materialCompletions.enrollmentId, enrollmentId),
            isNull(materialCompletions.deletedAt)
          )
        ),
    ]);

    return { lessons, materials, progressRows, completionRows };
  }

  static async findLectureById(lectureId: string) {
    if (!isUuid(lectureId)) return null;
    const [row] = await DBClient.select({
      lesson: courseLessons,
      faculty: {
        id: faculties.id,
        name: faculties.name,
        title: faculties.title,
        avatarUrl: faculties.avatarUrl,
        qualification: faculties.qualification,
        experienceYears: faculties.experienceYears,
      },
      subject: {
        id: courseSubjects.id,
        title: courseSubjects.title,
      },
      section: {
        id: courseSections.id,
        title: courseSections.title,
        chapterNumber: courseSections.chapterNumber,
      },
    })
      .from(courseLessons)
      .leftJoin(faculties, eq(faculties.id, courseLessons.facultyId))
      .leftJoin(courseSubjects, eq(courseSubjects.id, courseLessons.subjectId))
      .leftJoin(courseSections, eq(courseSections.id, courseLessons.sectionId))
      .where(
        and(eq(courseLessons.id, lectureId), isNull(courseLessons.deletedAt))
      )
      .limit(1);

    return row ?? null;
  }

  static async findLecturePlaybackContext(
    userId: string,
    courseId: string,
    subjectId: string,
    sectionId: string,
    lectureId: string
  ) {
    const [currentProgressRows, subjectLectures, subjectProgress] =
      await Promise.all([
        DBClient.select()
          .from(lessonProgress)
          .where(
            and(
              eq(lessonProgress.userId, userId),
              eq(lessonProgress.lessonId, lectureId),
              isNull(lessonProgress.deletedAt)
            )
          )
          .limit(1),

        DBClient.select({
          lesson: courseLessons,
          sectionNumber: courseSections.chapterNumber,
          sectionTitle: courseSections.title,
          facultyName: faculties.name,
        })
          .from(courseLessons)
          .innerJoin(
            courseSections,
            eq(courseSections.id, courseLessons.sectionId)
          )
          .leftJoin(faculties, eq(faculties.id, courseLessons.facultyId))
          .where(
            and(
              eq(courseLessons.courseId, courseId),
              eq(courseLessons.subjectId, subjectId),
              isNull(courseLessons.deletedAt),
              isNull(courseSections.deletedAt)
            )
          )
          .orderBy(
            asc(courseSections.displayOrder),
            asc(courseSections.chapterNumber),
            asc(courseLessons.displayOrder),
            asc(courseLessons.lectureNumber)
          ),

        DBClient.select({
          lessonId: lessonProgress.lessonId,
          watchedPercent: lessonProgress.watchedPercent,
          isCompleted: lessonProgress.isCompleted,
        })
          .from(lessonProgress)
          .where(
            and(
              eq(lessonProgress.userId, userId),
              eq(lessonProgress.subjectId, subjectId),
              isNull(lessonProgress.deletedAt)
            )
          ),
      ]);

    return {
      currentProgress: currentProgressRows[0] ?? null,
      subjectLectures,
      subjectProgress,
    };
  }

  static async listMaterialsForCourse(
    courseId: string,
    filters: {
      subjectId?: string;
      chapterId?: string;
      category?: string;
      scope?: "BATCH" | "SUBJECT" | "CHAPTER" | "LESSON";
      search?: string;
    }
  ) {
    const conditions = [
      eq(courseMaterials.courseId, courseId),
      isNull(courseMaterials.deletedAt),
    ];

    if (filters.subjectId && isUuid(filters.subjectId)) {
      conditions.push(eq(courseMaterials.subjectId, filters.subjectId));
    }
    if (filters.chapterId && isUuid(filters.chapterId)) {
      conditions.push(eq(courseMaterials.sectionId, filters.chapterId));
    }
    if (filters.category?.trim()) {
      conditions.push(
        ilike(courseMaterials.category, filters.category.trim())
      );
    }
    if (filters.scope) {
      conditions.push(eq(courseMaterials.scope, filters.scope));
    }
    if (filters.search?.trim()) {
      conditions.push(
        ilike(courseMaterials.title, `%${filters.search.trim()}%`)
      );
    }

    const [materials, subjects] = await Promise.all([
      DBClient.select({
        material: courseMaterials,
        subject: {
          id: courseSubjects.id,
          title: courseSubjects.title,
        },
        chapter: {
          id: courseSections.id,
          chapterNumber: courseSections.chapterNumber,
          title: courseSections.title,
        },
      })
        .from(courseMaterials)
        .leftJoin(
          courseSubjects,
          eq(courseSubjects.id, courseMaterials.subjectId)
        )
        .leftJoin(
          courseSections,
          eq(courseSections.id, courseMaterials.sectionId)
        )
        .where(and(...conditions))
        .orderBy(
          asc(courseMaterials.displayOrder),
          desc(courseMaterials.createdAt)
        ),

      DBClient.select({
        id: courseSubjects.id,
        title: courseSubjects.title,
      })
        .from(courseSubjects)
        .where(
          and(
            eq(courseSubjects.courseId, courseId),
            isNull(courseSubjects.deletedAt)
          )
        )
        .orderBy(asc(courseSubjects.displayOrder)),
    ]);

    return { materials, subjects };
  }

  static async findMaterialById(materialId: string) {
    const [material] = await DBClient.select()
      .from(courseMaterials)
      .where(
        and(
          eq(courseMaterials.id, materialId),
          isNull(courseMaterials.deletedAt)
        )
      )
      .limit(1);

    return material ?? null;
  }

  static async setMaterialCompletion(input: {
    userId: string;
    enrollmentId: string;
    materialId: string;
    isCompleted: boolean;
  }) {
    const now = new Date();

    if (!input.isCompleted) {
      const [updated] = await DBClient.update(materialCompletions)
        .set({
          isCompleted: false,
          updatedAt: now,
        })
        .where(
          and(
            eq(materialCompletions.userId, input.userId),
            eq(materialCompletions.enrollmentId, input.enrollmentId),
            eq(materialCompletions.materialId, input.materialId),
            isNull(materialCompletions.deletedAt)
          )
        )
        .returning();

      return updated ?? null;
    }

    const [completion] = await DBClient.insert(materialCompletions)
      .values({
        userId: input.userId,
        enrollmentId: input.enrollmentId,
        materialId: input.materialId,
        isCompleted: true,
        completedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          materialCompletions.userId,
          materialCompletions.enrollmentId,
          materialCompletions.materialId,
        ],
        set: {
          isCompleted: true,
          completedAt: now,
          deletedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    return completion ?? null;
  }

  static async findContinueLearning(userId: string) {
    const now = new Date();
    const [row] = await DBClient.select({
      progress: lessonProgress,
      enrollment: courseEnrollments,
      course: {
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        thumbnailUrl: courses.thumbnailUrl,
        category: courses.category,
        classLevel: courses.classLevel,
      },
      subject: {
        id: courseSubjects.id,
        title: courseSubjects.title,
      },
      chapter: {
        id: courseSections.id,
        chapterNumber: courseSections.chapterNumber,
        title: courseSections.title,
      },
      lecture: {
        id: courseLessons.id,
        lectureNumber: courseLessons.lectureNumber,
        title: courseLessons.title,
        thumbnailUrl: courseLessons.thumbnailUrl,
        videoUrl: courseLessons.videoUrl,
        durationSec: courseLessons.durationSec,
      },
    })
      .from(lessonProgress)
      .innerJoin(
        courseEnrollments,
        eq(courseEnrollments.id, lessonProgress.enrollmentId)
      )
      .innerJoin(courses, eq(courses.id, lessonProgress.courseId))
      .innerJoin(
        courseSubjects,
        eq(courseSubjects.id, lessonProgress.subjectId)
      )
      .innerJoin(
        courseSections,
        eq(courseSections.id, lessonProgress.sectionId)
      )
      .innerJoin(
        courseLessons,
        eq(courseLessons.id, lessonProgress.lessonId)
      )
      .where(
        and(
          eq(lessonProgress.userId, userId),
          eq(courseEnrollments.status, "ACTIVE"),
          gte(courseEnrollments.validUntil, now),
          isNull(lessonProgress.deletedAt),
          isNull(courseEnrollments.deletedAt),
          isNull(courses.deletedAt),
          isNull(courseLessons.deletedAt)
        )
      )
      .orderBy(desc(lessonProgress.lastWatchedAt))
      .limit(1);

    return row ?? null;
  }

  static async updateLectureProgressTx(input: UpdateLectureProgressInput) {
    return DBClient.transaction(async (tx) => {
      const [lecture] = await tx
        .select()
        .from(courseLessons)
        .where(
          and(
            eq(courseLessons.id, input.lectureId),
            isNull(courseLessons.deletedAt)
          )
        )
        .limit(1);

      if (!lecture) {
        throw new AppHttpError(404, "Lecture not found");
      }

      const [enrollment] = await tx
        .select()
        .from(courseEnrollments)
        .where(
          and(
            eq(courseEnrollments.userId, input.userId),
            eq(courseEnrollments.courseId, lecture.courseId),
            isNull(courseEnrollments.deletedAt)
          )
        )
        .limit(1);

      if (!enrollment) {
        throw new AppHttpError(
          403,
          "You are not enrolled in this course"
        );
      }

      const requestedBatchOrEnrollmentId = input.enrollmentId ?? input.batchId;
      if (
        requestedBatchOrEnrollmentId &&
        requestedBatchOrEnrollmentId !== enrollment.id &&
        requestedBatchOrEnrollmentId !== enrollment.courseId
      ) {
        throw new AppHttpError(
          403,
          "Enrollment or batch does not match this lecture"
        );
      }

      const now = new Date();
      if (enrollment.status !== "ACTIVE" || enrollment.validUntil <= now) {
        throw new AppHttpError(
          403,
          "Your course enrollment has expired or is inactive"
        );
      }

      const [existing] = await tx
        .select()
        .from(lessonProgress)
        .where(
          and(
            eq(lessonProgress.userId, input.userId),
            eq(lessonProgress.lessonId, lecture.id),
            isNull(lessonProgress.deletedAt)
          )
        )
        .limit(1);

      const effectiveDurationSec =
        lecture.durationSec > 0
          ? lecture.durationSec
          : Math.max(0, Math.round(input.durationSec ?? existing?.durationSec ?? 0));

      const rawCurrentTime =
        input.currentTimeSec !== undefined
          ? Math.max(0, Math.round(input.currentTimeSec))
          : (existing?.currentTimeSec ?? 0);

      const boundedCurrentTimeSec =
        effectiveDurationSec > 0
          ? Math.min(rawCurrentTime, effectiveDurationSec)
          : rawCurrentTime;

      let candidateWatchedPercent = existing?.watchedPercent ?? 0;
      if (input.watchedPercent !== undefined) {
        candidateWatchedPercent = Math.min(
          100,
          Math.max(0, Math.round(input.watchedPercent))
        );
      } else if (
        input.currentTimeSec !== undefined &&
        effectiveDurationSec > 0
      ) {
        candidateWatchedPercent = Math.min(
          100,
          Math.round((boundedCurrentTimeSec / effectiveDurationSec) * 100)
        );
      }

      /// Prevent progress from decreasing accidentally
      let finalWatchedPercent = Math.max(
        existing?.watchedPercent ?? 0,
        candidateWatchedPercent
      );

      const videoEnded =
        effectiveDurationSec > 0 &&
        boundedCurrentTimeSec >= effectiveDurationSec;
      const autoCompleted = finalWatchedPercent >= 90 || videoEnded;
      const finalIsCompleted = Boolean(
        existing?.isCompleted || input.isCompleted || autoCompleted
      );

      if (input.isCompleted === true || videoEnded) {
        finalWatchedPercent = 100;
      }

      const completedAt = finalIsCompleted
        ? (existing?.completedAt ?? now)
        : null;

      let savedProgress;
      if (existing) {
        const [updated] = await tx
          .update(lessonProgress)
          .set({
            enrollmentId: enrollment.id,
            currentTimeSec: boundedCurrentTimeSec,
            durationSec: effectiveDurationSec,
            watchedPercent: finalWatchedPercent,
            isCompleted: finalIsCompleted,
            completedAt,
            lastWatchedAt: now,
            updatedAt: now,
          })
          .where(eq(lessonProgress.id, existing.id))
          .returning();
        savedProgress = updated;
      } else {
        const [inserted] = await tx
          .insert(lessonProgress)
          .values({
            userId: input.userId,
            enrollmentId: enrollment.id,
            courseId: lecture.courseId,
            subjectId: lecture.subjectId,
            sectionId: lecture.sectionId,
            lessonId: lecture.id,
            currentTimeSec: boundedCurrentTimeSec,
            durationSec: effectiveDurationSec,
            watchedPercent: finalWatchedPercent,
            isCompleted: finalIsCompleted,
            completedAt,
            lastWatchedAt: now,
          })
          .returning();
        savedProgress = inserted;
      }

      /// Recompute chapter, subject, and overall batch progress inside the transaction
      const [allCourseLessons, completedProgressRows] = await Promise.all([
        tx
          .select({
            id: courseLessons.id,
            subjectId: courseLessons.subjectId,
            sectionId: courseLessons.sectionId,
          })
          .from(courseLessons)
          .where(
            and(
              eq(courseLessons.courseId, lecture.courseId),
              isNull(courseLessons.deletedAt)
            )
          ),
        tx
          .select({
            lessonId: lessonProgress.lessonId,
            subjectId: lessonProgress.subjectId,
            sectionId: lessonProgress.sectionId,
            isCompleted: lessonProgress.isCompleted,
          })
          .from(lessonProgress)
          .where(
            and(
              eq(lessonProgress.enrollmentId, enrollment.id),
              eq(lessonProgress.isCompleted, true),
              isNull(lessonProgress.deletedAt)
            )
          ),
      ]);

      const completedIds = new Set(
        completedProgressRows.map((row) => row.lessonId)
      );

      const chapterLessons = allCourseLessons.filter(
        (l) => l.sectionId === lecture.sectionId
      );
      const chapterCompleted = chapterLessons.filter((l) =>
        completedIds.has(l.id)
      ).length;
      const chapterProgressPercent =
        chapterLessons.length > 0
          ? Math.round((chapterCompleted / chapterLessons.length) * 100)
          : 0;

      const subjectLessons = allCourseLessons.filter(
        (l) => l.subjectId === lecture.subjectId
      );
      const subjectCompleted = subjectLessons.filter((l) =>
        completedIds.has(l.id)
      ).length;
      const subjectProgressPercent =
        subjectLessons.length > 0
          ? Math.round((subjectCompleted / subjectLessons.length) * 100)
          : 0;

      const totalLecturesCount = allCourseLessons.length;
      const completedLecturesCount = allCourseLessons.filter((l) =>
        completedIds.has(l.id)
      ).length;
      const overallProgressPercent =
        totalLecturesCount > 0
          ? Math.round((completedLecturesCount / totalLecturesCount) * 100)
          : 0;

      const [updatedEnrollment] = await tx
        .update(courseEnrollments)
        .set({
          completedLecturesCount,
          totalLecturesCount,
          progressPercent: overallProgressPercent,
          lastWatchedLessonId: lecture.id,
          lastWatchedAt: now,
          updatedAt: now,
        })
        .where(eq(courseEnrollments.id, enrollment.id))
        .returning();

      return {
        lectureProgress: savedProgress,
        chapterProgress: {
          chapterId: lecture.sectionId,
          completedLectures: chapterCompleted,
          totalLectures: chapterLessons.length,
          progressPercent: chapterProgressPercent,
        },
        subjectProgress: {
          subjectId: lecture.subjectId,
          completedLectures: subjectCompleted,
          totalLectures: subjectLessons.length,
          progressPercent: subjectProgressPercent,
        },
        courseProgress: {
          enrollmentId: updatedEnrollment.id,
          courseId: updatedEnrollment.courseId,
          completedLectures: updatedEnrollment.completedLecturesCount,
          totalLectures: updatedEnrollment.totalLecturesCount,
          progressPercent: updatedEnrollment.progressPercent,
          lastWatchedLessonId: updatedEnrollment.lastWatchedLessonId,
          lastWatchedAt: updatedEnrollment.lastWatchedAt,
        },
      };
    });
  }
}
