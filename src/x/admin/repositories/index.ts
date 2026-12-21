import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import {
  batchCourses,
  batches,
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
  paymentOrders,
  users,
} from "../../../databases/postgres/schema";
import type { ListCoursesFilter } from "../../course/repositories";

type CourseInsert = typeof courses.$inferInsert;
type CourseUpdate = Partial<CourseInsert>;
type SubjectInsert = typeof courseSubjects.$inferInsert;
type SubjectUpdate = Partial<SubjectInsert>;
type ChapterInsert = typeof courseSections.$inferInsert;
type ChapterUpdate = Partial<ChapterInsert>;
type LectureInsert = typeof courseLessons.$inferInsert;
type LectureUpdate = Partial<LectureInsert>;
type MaterialInsert = typeof courseMaterials.$inferInsert;
type MaterialUpdate = Partial<MaterialInsert>;
type FacultyInsert = typeof faculties.$inferInsert;
type FacultyUpdate = Partial<FacultyInsert>;
type CourseFacultyInsert = typeof courseFaculties.$inferInsert;
type CourseFacultyUpdate = Partial<CourseFacultyInsert>;
type TimetableInsert = typeof courseTimetables.$inferInsert;
type TimetableUpdate = Partial<TimetableInsert>;
type CouponInsert = typeof coupons.$inferInsert;
type CouponUpdate = Partial<CouponInsert>;
type BatchInsert = typeof batches.$inferInsert;
type BatchUpdate = Partial<BatchInsert>;
type BatchCourseInsert = typeof batchCourses.$inferInsert;
type BatchCourseUpdate = Partial<BatchCourseInsert>;
type EnrollmentInsert = typeof courseEnrollments.$inferInsert;
type EnrollmentUpdate = Partial<EnrollmentInsert>;
type PaymentOrderInsert = typeof paymentOrders.$inferInsert;
type PaymentOrderUpdate = Partial<PaymentOrderInsert>;

export interface AdminCourseListFilter {
  search?: string;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  page: number;
  limit: number;
}

export default class AdminRepository {
  /// Courses

  static async findCourseById(courseId: string, includeDeleted = false) {
    const conditions = [eq(courses.id, courseId)];
    if (!includeDeleted) conditions.push(isNull(courses.deletedAt));
    const [course] = await DBClient.select()
      .from(courses)
      .where(and(...conditions))
      .limit(1);
    return course ?? null;
  }

  static async findCourseBySlug(slug: string, includeDeleted = true) {
    const conditions = [eq(courses.slug, slug)];
    if (!includeDeleted) conditions.push(isNull(courses.deletedAt));
    const [course] = await DBClient.select()
      .from(courses)
      .where(and(...conditions))
      .limit(1);
    return course ?? null;
  }

  static async createCourse(values: CourseInsert) {
    const [course] = await DBClient.insert(courses)
      .values(values)
      .returning();
    return course;
  }

  static async updateCourse(courseId: string, values: CourseUpdate) {
    const [course] = await DBClient.update(courses)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(courses.id, courseId), isNull(courses.deletedAt)))
      .returning();
    return course ?? null;
  }

  static async softDeleteCourse(courseId: string) {
    const now = new Date();
    const [course] = await DBClient.update(courses)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(courses.id, courseId), isNull(courses.deletedAt)))
      .returning();
    return course ?? null;
  }

  static async listAdminCourses(filter: AdminCourseListFilter) {
    const conditions = [isNull(courses.deletedAt)];
    if (filter.status) conditions.push(eq(courses.status, filter.status));
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      conditions.push(
        or(
          ilike(courses.title, pattern),
          ilike(courses.slug, pattern),
          ilike(courses.category, pattern)
        )!
      );
    }
    const whereClause = and(...conditions);
    const offset = (filter.page - 1) * filter.limit;
    const [rows, [{ total }]] = await Promise.all([
      DBClient.select()
        .from(courses)
        .where(whereClause)
        .orderBy(desc(courses.createdAt))
        .limit(filter.limit)
        .offset(offset),
      DBClient.select({ total: sql<number>`count(*)::int` })
        .from(courses)
        .where(whereClause),
    ]);
    return { rows, total: total ?? 0 };
  }

  static async refreshCourseStats(courseId: string) {
    const [stats] = await DBClient.select({
      totalLectures: sql<number>`count(*)::int`,
      totalDurationSec: sql<number>`coalesce(sum(${courseLessons.durationSec}), 0)::int`,
    })
      .from(courseLessons)
      .where(
        and(
          eq(courseLessons.courseId, courseId),
          isNull(courseLessons.deletedAt)
        )
      );

    await DBClient.update(courses)
      .set({
        totalLecturesCount: stats?.totalLectures ?? 0,
        totalDurationSec: stats?.totalDurationSec ?? 0,
        updatedAt: new Date(),
      })
      .where(eq(courses.id, courseId));
  }

  static async countActiveLessons(courseId: string) {
    const [row] = await DBClient.select({
      total: sql<number>`count(*)::int`,
    })
      .from(courseLessons)
      .where(
        and(
          eq(courseLessons.courseId, courseId),
          isNull(courseLessons.deletedAt)
        )
      );
    return row?.total ?? 0;
  }

  static async incrementEnrolledCount(courseId: string) {
    await DBClient.update(courses)
      .set({
        enrolledCount: sql`${courses.enrolledCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(courses.id, courseId));
  }

  static async decrementEnrolledCount(courseId: string) {
    await DBClient.update(courses)
      .set({
        enrolledCount: sql`greatest(${courses.enrolledCount} - 1, 0)`,
        updatedAt: new Date(),
      })
      .where(eq(courses.id, courseId));
  }

  static async findAdminCourseBundle(courseId: string) {
    const [
      subjects,
      sections,
      lessons,
      materials,
      timetable,
      facultyAssignments,
      couponRows,
      batchLinks,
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
      DBClient.select()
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
      DBClient.select()
        .from(courseMaterials)
        .where(
          and(
            eq(courseMaterials.courseId, courseId),
            isNull(courseMaterials.deletedAt)
          )
        )
        .orderBy(asc(courseMaterials.displayOrder)),
      DBClient.select()
        .from(courseTimetables)
        .where(
          and(
            eq(courseTimetables.courseId, courseId),
            isNull(courseTimetables.deletedAt)
          )
        )
        .orderBy(asc(courseTimetables.displayOrder)),
      DBClient.select({
        assignment: courseFaculties,
        faculty: faculties,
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
          and(eq(coupons.courseId, courseId), isNull(coupons.deletedAt))
        )
        .orderBy(desc(coupons.createdAt)),
      DBClient.select({
        link: batchCourses,
        batch: batches,
      })
        .from(batchCourses)
        .innerJoin(batches, eq(batches.id, batchCourses.batchId))
        .where(
          and(
            eq(batchCourses.courseId, courseId),
            isNull(batches.deletedAt)
          )
        )
        .orderBy(asc(batchCourses.displayOrder)),
    ]);

    return {
      subjects,
      sections,
      lessons,
      materials,
      timetable,
      facultyAssignments,
      coupons: couponRows,
      batchLinks,
    };
  }

  /// Subjects

  static async findSubjectById(subjectId: string, includeDeleted = false) {
    const conditions = [eq(courseSubjects.id, subjectId)];
    if (!includeDeleted) conditions.push(isNull(courseSubjects.deletedAt));
    const [subject] = await DBClient.select()
      .from(courseSubjects)
      .where(and(...conditions))
      .limit(1);
    return subject ?? null;
  }

  static async findSubjectByCourseAndSlug(
    courseId: string,
    slug: string,
    includeDeleted = true
  ) {
    const conditions = [
      eq(courseSubjects.courseId, courseId),
      eq(courseSubjects.slug, slug),
    ];
    if (!includeDeleted) conditions.push(isNull(courseSubjects.deletedAt));
    const [subject] = await DBClient.select()
      .from(courseSubjects)
      .where(and(...conditions))
      .limit(1);
    return subject ?? null;
  }

  static async createSubject(values: SubjectInsert) {
    const [subject] = await DBClient.insert(courseSubjects)
      .values(values)
      .returning();
    return subject;
  }

  static async updateSubject(subjectId: string, values: SubjectUpdate) {
    const [subject] = await DBClient.update(courseSubjects)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(courseSubjects.id, subjectId),
          isNull(courseSubjects.deletedAt)
        )
      )
      .returning();
    return subject ?? null;
  }

  static async softDeleteSubject(subjectId: string) {
    const now = new Date();
    const [subject] = await DBClient.update(courseSubjects)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseSubjects.id, subjectId),
          isNull(courseSubjects.deletedAt)
        )
      )
      .returning();
    return subject ?? null;
  }

  static async listSubjectsByCourse(courseId: string) {
    return DBClient.select()
      .from(courseSubjects)
      .where(
        and(
          eq(courseSubjects.courseId, courseId),
          isNull(courseSubjects.deletedAt)
        )
      )
      .orderBy(asc(courseSubjects.displayOrder), asc(courseSubjects.title));
  }

  /// Chapters

  static async findChapterById(chapterId: string, includeDeleted = false) {
    const conditions = [eq(courseSections.id, chapterId)];
    if (!includeDeleted) conditions.push(isNull(courseSections.deletedAt));
    const [chapter] = await DBClient.select()
      .from(courseSections)
      .where(and(...conditions))
      .limit(1);
    return chapter ?? null;
  }

  static async findChapterBySubjectAndNumber(
    subjectId: string,
    chapterNumber: number,
    includeDeleted = true
  ) {
    const conditions = [
      eq(courseSections.subjectId, subjectId),
      eq(courseSections.chapterNumber, chapterNumber),
    ];
    if (!includeDeleted) conditions.push(isNull(courseSections.deletedAt));
    const [chapter] = await DBClient.select()
      .from(courseSections)
      .where(and(...conditions))
      .limit(1);
    return chapter ?? null;
  }

  static async createChapter(values: ChapterInsert) {
    const [chapter] = await DBClient.insert(courseSections)
      .values(values)
      .returning();
    return chapter;
  }

  static async updateChapter(chapterId: string, values: ChapterUpdate) {
    const [chapter] = await DBClient.update(courseSections)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(courseSections.id, chapterId), isNull(courseSections.deletedAt))
      )
      .returning();
    return chapter ?? null;
  }

  static async softDeleteChapter(chapterId: string) {
    const now = new Date();
    const [chapter] = await DBClient.update(courseSections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(courseSections.id, chapterId), isNull(courseSections.deletedAt))
      )
      .returning();
    return chapter ?? null;
  }

  static async listChaptersBySubject(subjectId: string) {
    return DBClient.select()
      .from(courseSections)
      .where(
        and(
          eq(courseSections.subjectId, subjectId),
          isNull(courseSections.deletedAt)
        )
      )
      .orderBy(asc(courseSections.displayOrder), asc(courseSections.chapterNumber));
  }

  /// Lectures

  static async findLectureById(lectureId: string, includeDeleted = false) {
    const conditions = [eq(courseLessons.id, lectureId)];
    if (!includeDeleted) conditions.push(isNull(courseLessons.deletedAt));
    const [lecture] = await DBClient.select()
      .from(courseLessons)
      .where(and(...conditions))
      .limit(1);
    return lecture ?? null;
  }

  static async findLectureBySectionAndNumber(
    sectionId: string,
    lectureNumber: number,
    includeDeleted = true
  ) {
    const conditions = [
      eq(courseLessons.sectionId, sectionId),
      eq(courseLessons.lectureNumber, lectureNumber),
    ];
    if (!includeDeleted) conditions.push(isNull(courseLessons.deletedAt));
    const [lecture] = await DBClient.select()
      .from(courseLessons)
      .where(and(...conditions))
      .limit(1);
    return lecture ?? null;
  }

  static async createLecture(values: LectureInsert) {
    const [lecture] = await DBClient.insert(courseLessons)
      .values(values)
      .returning();
    return lecture;
  }

  static async updateLecture(lectureId: string, values: LectureUpdate) {
    const [lecture] = await DBClient.update(courseLessons)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(courseLessons.id, lectureId), isNull(courseLessons.deletedAt))
      )
      .returning();
    return lecture ?? null;
  }

  static async softDeleteLecture(lectureId: string) {
    const now = new Date();
    const [lecture] = await DBClient.update(courseLessons)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(courseLessons.id, lectureId), isNull(courseLessons.deletedAt))
      )
      .returning();
    return lecture ?? null;
  }

  static async listLecturesBySection(sectionId: string) {
    return DBClient.select()
      .from(courseLessons)
      .where(
        and(
          eq(courseLessons.sectionId, sectionId),
          isNull(courseLessons.deletedAt)
        )
      )
      .orderBy(asc(courseLessons.displayOrder), asc(courseLessons.lectureNumber));
  }

  /// Materials

  static async findMaterialById(materialId: string, includeDeleted = false) {
    const conditions = [eq(courseMaterials.id, materialId)];
    if (!includeDeleted) conditions.push(isNull(courseMaterials.deletedAt));
    const [material] = await DBClient.select()
      .from(courseMaterials)
      .where(and(...conditions))
      .limit(1);
    return material ?? null;
  }

  static async createMaterial(values: MaterialInsert) {
    const [material] = await DBClient.insert(courseMaterials)
      .values(values)
      .returning();
    return material;
  }

  static async updateMaterial(materialId: string, values: MaterialUpdate) {
    const [material] = await DBClient.update(courseMaterials)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(courseMaterials.id, materialId),
          isNull(courseMaterials.deletedAt)
        )
      )
      .returning();
    return material ?? null;
  }

  static async softDeleteMaterial(materialId: string) {
    const now = new Date();
    const [material] = await DBClient.update(courseMaterials)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseMaterials.id, materialId),
          isNull(courseMaterials.deletedAt)
        )
      )
      .returning();
    return material ?? null;
  }

  static async listMaterialsByCourse(courseId: string) {
    return DBClient.select()
      .from(courseMaterials)
      .where(
        and(
          eq(courseMaterials.courseId, courseId),
          isNull(courseMaterials.deletedAt)
        )
      )
      .orderBy(asc(courseMaterials.displayOrder));
  }

  /// Faculties

  static async findFacultyById(facultyId: string, includeDeleted = false) {
    const conditions = [eq(faculties.id, facultyId)];
    if (!includeDeleted) conditions.push(isNull(faculties.deletedAt));
    const [faculty] = await DBClient.select()
      .from(faculties)
      .where(and(...conditions))
      .limit(1);
    return faculty ?? null;
  }

  static async createFaculty(values: FacultyInsert) {
    const [faculty] = await DBClient.insert(faculties)
      .values(values)
      .returning();
    return faculty;
  }

  static async updateFaculty(facultyId: string, values: FacultyUpdate) {
    const [faculty] = await DBClient.update(faculties)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(faculties.id, facultyId), isNull(faculties.deletedAt)))
      .returning();
    return faculty ?? null;
  }

  static async softDeleteFaculty(facultyId: string) {
    const now = new Date();
    const [faculty] = await DBClient.update(faculties)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(faculties.id, facultyId), isNull(faculties.deletedAt)))
      .returning();
    return faculty ?? null;
  }

  static async listFaculties() {
    return DBClient.select()
      .from(faculties)
      .where(isNull(faculties.deletedAt))
      .orderBy(asc(faculties.name));
  }

  /// Course faculty assignments

  static async findCourseFacultyById(assignmentId: string) {
    const [assignment] = await DBClient.select()
      .from(courseFaculties)
      .where(
        and(
          eq(courseFaculties.id, assignmentId),
          isNull(courseFaculties.deletedAt)
        )
      )
      .limit(1);
    return assignment ?? null;
  }

  static async findCourseFacultyByCourseAndFaculty(
    courseId: string,
    facultyId: string,
    includeDeleted = false
  ) {
    const conditions = [
      eq(courseFaculties.courseId, courseId),
      eq(courseFaculties.facultyId, facultyId),
    ];
    if (!includeDeleted) conditions.push(isNull(courseFaculties.deletedAt));
    const [assignment] = await DBClient.select()
      .from(courseFaculties)
      .where(and(...conditions))
      .limit(1);
    return assignment ?? null;
  }

  static async createCourseFaculty(values: CourseFacultyInsert) {
    const [assignment] = await DBClient.insert(courseFaculties)
      .values(values)
      .returning();
    return assignment;
  }

  static async updateCourseFaculty(
    assignmentId: string,
    values: CourseFacultyUpdate
  ) {
    const [assignment] = await DBClient.update(courseFaculties)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(courseFaculties.id, assignmentId),
          isNull(courseFaculties.deletedAt)
        )
      )
      .returning();
    return assignment ?? null;
  }

  static async hardDeleteCourseFaculty(assignmentId: string) {
    const [assignment] = await DBClient.delete(courseFaculties)
      .where(eq(courseFaculties.id, assignmentId))
      .returning();
    return assignment ?? null;
  }

  static async listCourseFaculties(courseId: string) {
    return DBClient.select({
      assignment: courseFaculties,
      faculty: faculties,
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
      .orderBy(asc(courseFaculties.displayOrder));
  }

  /// Timetable

  static async findTimetableById(sessionId: string) {
    const [session] = await DBClient.select()
      .from(courseTimetables)
      .where(
        and(
          eq(courseTimetables.id, sessionId),
          isNull(courseTimetables.deletedAt)
        )
      )
      .limit(1);
    return session ?? null;
  }

  static async createTimetable(values: TimetableInsert) {
    const [session] = await DBClient.insert(courseTimetables)
      .values(values)
      .returning();
    return session;
  }

  static async updateTimetable(sessionId: string, values: TimetableUpdate) {
    const [session] = await DBClient.update(courseTimetables)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(
          eq(courseTimetables.id, sessionId),
          isNull(courseTimetables.deletedAt)
        )
      )
      .returning();
    return session ?? null;
  }

  static async softDeleteTimetable(sessionId: string) {
    const now = new Date();
    const [session] = await DBClient.update(courseTimetables)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseTimetables.id, sessionId),
          isNull(courseTimetables.deletedAt)
        )
      )
      .returning();
    return session ?? null;
  }

  static async listTimetableByCourse(courseId: string) {
    return DBClient.select()
      .from(courseTimetables)
      .where(
        and(
          eq(courseTimetables.courseId, courseId),
          isNull(courseTimetables.deletedAt)
        )
      )
      .orderBy(asc(courseTimetables.displayOrder));
  }

  /// Coupons

  static async findCouponById(couponId: string, includeDeleted = false) {
    const conditions = [eq(coupons.id, couponId)];
    if (!includeDeleted) conditions.push(isNull(coupons.deletedAt));
    const [coupon] = await DBClient.select()
      .from(coupons)
      .where(and(...conditions))
      .limit(1);
    return coupon ?? null;
  }

  static async findCouponByCode(code: string, includeDeleted = true) {
    const conditions = [eq(coupons.code, code)];
    if (!includeDeleted) conditions.push(isNull(coupons.deletedAt));
    const [coupon] = await DBClient.select()
      .from(coupons)
      .where(and(...conditions))
      .limit(1);
    return coupon ?? null;
  }

  static async createCoupon(values: CouponInsert) {
    const [coupon] = await DBClient.insert(coupons)
      .values(values)
      .returning();
    return coupon;
  }

  static async updateCoupon(couponId: string, values: CouponUpdate) {
    const [coupon] = await DBClient.update(coupons)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(coupons.id, couponId), isNull(coupons.deletedAt)))
      .returning();
    return coupon ?? null;
  }

  static async softDeleteCoupon(couponId: string) {
    const now = new Date();
    const [coupon] = await DBClient.update(coupons)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(coupons.id, couponId), isNull(coupons.deletedAt)))
      .returning();
    return coupon ?? null;
  }

  static async listCoupons(courseId?: string) {
    const conditions = [isNull(coupons.deletedAt)];
    if (courseId) conditions.push(eq(coupons.courseId, courseId));
    return DBClient.select()
      .from(coupons)
      .where(and(...conditions))
      .orderBy(desc(coupons.createdAt));
  }

  /// Batches

  static async findBatchById(batchId: string, includeDeleted = false) {
    const conditions = [eq(batches.id, batchId)];
    if (!includeDeleted) conditions.push(isNull(batches.deletedAt));
    const [batch] = await DBClient.select()
      .from(batches)
      .where(and(...conditions))
      .limit(1);
    return batch ?? null;
  }

  static async findBatchByCode(code: string, includeDeleted = true) {
    const conditions = [eq(batches.code, code)];
    if (!includeDeleted) conditions.push(isNull(batches.deletedAt));
    const [batch] = await DBClient.select()
      .from(batches)
      .where(and(...conditions))
      .limit(1);
    return batch ?? null;
  }

  static async createBatch(values: BatchInsert) {
    const [batch] = await DBClient.insert(batches)
      .values(values)
      .returning();
    return batch;
  }

  static async updateBatch(batchId: string, values: BatchUpdate) {
    const [batch] = await DBClient.update(batches)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(batches.id, batchId), isNull(batches.deletedAt)))
      .returning();
    return batch ?? null;
  }

  static async softDeleteBatch(batchId: string) {
    const now = new Date();
    const [batch] = await DBClient.update(batches)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(batches.id, batchId), isNull(batches.deletedAt)))
      .returning();
    return batch ?? null;
  }

  static async listBatches() {
    return DBClient.select()
      .from(batches)
      .where(isNull(batches.deletedAt))
      .orderBy(desc(batches.createdAt));
  }

  static async findBatchCourseById(batchCourseId: string) {
    const [link] = await DBClient.select()
      .from(batchCourses)
      .where(eq(batchCourses.id, batchCourseId))
      .limit(1);
    return link ?? null;
  }

  static async findBatchCourse(batchId: string, courseId: string) {
    const [link] = await DBClient.select()
      .from(batchCourses)
      .where(
        and(
          eq(batchCourses.batchId, batchId),
          eq(batchCourses.courseId, courseId)
        )
      )
      .limit(1);
    return link ?? null;
  }

  static async createBatchCourse(values: BatchCourseInsert) {
    const [link] = await DBClient.insert(batchCourses)
      .values(values)
      .returning();
    return link;
  }

  static async updateBatchCourse(
    batchCourseId: string,
    values: BatchCourseUpdate
  ) {
    const [link] = await DBClient.update(batchCourses)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(batchCourses.id, batchCourseId))
      .returning();
    return link ?? null;
  }

  static async hardDeleteBatchCourse(batchCourseId: string) {
    const [link] = await DBClient.delete(batchCourses)
      .where(eq(batchCourses.id, batchCourseId))
      .returning();
    return link ?? null;
  }

  static async listBatchCourses(batchId: string) {
    return DBClient.select({
      link: batchCourses,
      course: {
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        status: courses.status,
      },
    })
      .from(batchCourses)
      .innerJoin(courses, eq(courses.id, batchCourses.courseId))
      .where(
        and(
          eq(batchCourses.batchId, batchId),
          isNull(courses.deletedAt)
        )
      )
      .orderBy(asc(batchCourses.displayOrder));
  }

  /// Enrollments

  static async findUserById(userId: string) {
    const [user] = await DBClient.select({
      id: users.id,
      authId: users.authId,
      status: users.status,
    })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)))
      .limit(1);
    return user ?? null;
  }

  static async findEnrollmentById(
    enrollmentId: string,
    includeDeleted = false
  ) {
    const conditions = [eq(courseEnrollments.id, enrollmentId)];
    if (!includeDeleted) conditions.push(isNull(courseEnrollments.deletedAt));
    const [enrollment] = await DBClient.select()
      .from(courseEnrollments)
      .where(and(...conditions))
      .limit(1);
    return enrollment ?? null;
  }

  static async findEnrollmentByUserAndCourse(
    userId: string,
    courseId: string,
    includeDeleted = true
  ) {
    const conditions = [
      eq(courseEnrollments.userId, userId),
      eq(courseEnrollments.courseId, courseId),
    ];
    if (!includeDeleted) conditions.push(isNull(courseEnrollments.deletedAt));
    const [enrollment] = await DBClient.select()
      .from(courseEnrollments)
      .where(and(...conditions))
      .limit(1);
    return enrollment ?? null;
  }

  static async createEnrollment(values: EnrollmentInsert) {
    const [enrollment] = await DBClient.insert(courseEnrollments)
      .values(values)
      .returning();
    return enrollment;
  }

  static async updateEnrollment(
    enrollmentId: string,
    values: EnrollmentUpdate
  ) {
    const [enrollment] = await DBClient.update(courseEnrollments)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(courseEnrollments.id, enrollmentId))
      .returning();
    return enrollment ?? null;
  }

  static async softDeleteEnrollment(enrollmentId: string) {
    const now = new Date();
    const [enrollment] = await DBClient.update(courseEnrollments)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseEnrollments.id, enrollmentId),
          isNull(courseEnrollments.deletedAt)
        )
      )
      .returning();
    return enrollment ?? null;
  }

  static async listEnrollments(filters: {
    userId?: string;
    courseId?: string;
    batchId?: string;
  }) {
    const conditions = [isNull(courseEnrollments.deletedAt)];
    if (filters.userId) {
      conditions.push(eq(courseEnrollments.userId, filters.userId));
    }
    if (filters.courseId) {
      conditions.push(eq(courseEnrollments.courseId, filters.courseId));
    }
    if (filters.batchId) {
      conditions.push(eq(courseEnrollments.batchId, filters.batchId));
    }
    return DBClient.select()
      .from(courseEnrollments)
      .where(and(...conditions))
      .orderBy(desc(courseEnrollments.enrolledAt));
  }

  /// Payment orders

  static async findPaymentOrderById(
    orderId: string,
    includeDeleted = false
  ) {
    const conditions = [eq(paymentOrders.id, orderId)];
    if (!includeDeleted) conditions.push(isNull(paymentOrders.deletedAt));
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .limit(1);
    return order ?? null;
  }

  static async findPaymentOrderByNumber(
    orderNumber: string,
    includeDeleted = true
  ) {
    const conditions = [eq(paymentOrders.orderNumber, orderNumber)];
    if (!includeDeleted) conditions.push(isNull(paymentOrders.deletedAt));
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .limit(1);
    return order ?? null;
  }

  static async createPaymentOrder(values: PaymentOrderInsert) {
    const [order] = await DBClient.insert(paymentOrders)
      .values(values)
      .returning();
    return order;
  }

  static async updatePaymentOrder(
    orderId: string,
    values: PaymentOrderUpdate
  ) {
    const [order] = await DBClient.update(paymentOrders)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(paymentOrders.id, orderId), isNull(paymentOrders.deletedAt))
      )
      .returning();
    return order ?? null;
  }

  static async softDeletePaymentOrder(orderId: string) {
    const now = new Date();
    const [order] = await DBClient.update(paymentOrders)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(paymentOrders.id, orderId), isNull(paymentOrders.deletedAt))
      )
      .returning();
    return order ?? null;
  }

  static async listPaymentOrders(filters: {
    userId?: string;
    courseId?: string;
    status?: string;
  }) {
    const conditions = [isNull(paymentOrders.deletedAt)];
    if (filters.userId) conditions.push(eq(paymentOrders.userId, filters.userId));
    if (filters.courseId) {
      conditions.push(eq(paymentOrders.courseId, filters.courseId));
    }
    if (filters.status) {
      conditions.push(
        eq(
          paymentOrders.status,
          filters.status as typeof paymentOrders.$inferSelect.status
        )
      );
    }
    return DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .orderBy(desc(paymentOrders.createdAt));
  }

  /// Cascade helpers used by delete services

  static async softDeleteSubjectsByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(courseSubjects)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseSubjects.courseId, courseId),
          isNull(courseSubjects.deletedAt)
        )
      );
  }

  static async softDeleteSectionsByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(courseSections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseSections.courseId, courseId),
          isNull(courseSections.deletedAt)
        )
      );
  }

  static async softDeleteSectionsBySubject(subjectId: string) {
    const now = new Date();
    await DBClient.update(courseSections)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseSections.subjectId, subjectId),
          isNull(courseSections.deletedAt)
        )
      );
  }

  static async softDeleteLessonsByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(courseLessons)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseLessons.courseId, courseId),
          isNull(courseLessons.deletedAt)
        )
      );
  }

  static async softDeleteLessonsBySubject(subjectId: string) {
    const now = new Date();
    await DBClient.update(courseLessons)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseLessons.subjectId, subjectId),
          isNull(courseLessons.deletedAt)
        )
      );
  }

  static async softDeleteLessonsBySection(sectionId: string) {
    const now = new Date();
    await DBClient.update(courseLessons)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseLessons.sectionId, sectionId),
          isNull(courseLessons.deletedAt)
        )
      );
  }

  static async softDeleteMaterialsByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(courseMaterials)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseMaterials.courseId, courseId),
          isNull(courseMaterials.deletedAt)
        )
      );
  }

  static async softDeleteMaterialsBySubject(subjectId: string) {
    const now = new Date();
    await DBClient.update(courseMaterials)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseMaterials.subjectId, subjectId),
          isNull(courseMaterials.deletedAt)
        )
      );
  }

  static async softDeleteMaterialsBySection(sectionId: string) {
    const now = new Date();
    await DBClient.update(courseMaterials)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseMaterials.sectionId, sectionId),
          isNull(courseMaterials.deletedAt)
        )
      );
  }

  static async softDeleteMaterialsByLesson(lessonId: string) {
    const now = new Date();
    await DBClient.update(courseMaterials)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseMaterials.lessonId, lessonId),
          isNull(courseMaterials.deletedAt)
        )
      );
  }

  static async softDeleteTimetableByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(courseTimetables)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(courseTimetables.courseId, courseId),
          isNull(courseTimetables.deletedAt)
        )
      );
  }

  static async softDeleteCouponsByCourse(courseId: string) {
    const now = new Date();
    await DBClient.update(coupons)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(coupons.courseId, courseId), isNull(coupons.deletedAt))
      );
  }

  static async setTimetableSubjectNull(subjectId: string) {
    await DBClient.update(courseTimetables)
      .set({ subjectId: null, updatedAt: new Date() })
      .where(
        and(
          eq(courseTimetables.subjectId, subjectId),
          isNull(courseTimetables.deletedAt)
        )
      );
  }

  static async setSubjectFacultyNull(facultyId: string) {
    await DBClient.update(courseSubjects)
      .set({ facultyId: null, updatedAt: new Date() })
      .where(
        and(
          eq(courseSubjects.facultyId, facultyId),
          isNull(courseSubjects.deletedAt)
        )
      );
  }

  static async setLessonFacultyNull(facultyId: string) {
    await DBClient.update(courseLessons)
      .set({ facultyId: null, updatedAt: new Date() })
      .where(
        and(
          eq(courseLessons.facultyId, facultyId),
          isNull(courseLessons.deletedAt)
        )
      );
  }

  static async setTimetableFacultyNull(facultyId: string) {
    await DBClient.update(courseTimetables)
      .set({ facultyId: null, updatedAt: new Date() })
      .where(
        and(
          eq(courseTimetables.facultyId, facultyId),
          isNull(courseTimetables.deletedAt)
        )
      );
  }

  static async hardDeleteCourseFacultiesByFaculty(facultyId: string) {
    await DBClient.delete(courseFaculties).where(
      eq(courseFaculties.facultyId, facultyId)
    );
  }

  static async hardDeleteCourseFacultiesByCourse(courseId: string) {
    await DBClient.delete(courseFaculties).where(
      eq(courseFaculties.courseId, courseId)
    );
  }

  static async hardDeleteBatchCoursesByCourse(courseId: string) {
    await DBClient.delete(batchCourses).where(
      eq(batchCourses.courseId, courseId)
    );
  }

  static async hardDeleteBatchCoursesByBatch(batchId: string) {
    await DBClient.delete(batchCourses).where(
      eq(batchCourses.batchId, batchId)
    );
  }

  static async clearBatchFromEnrollments(batchId: string) {
    await DBClient.update(courseEnrollments)
      .set({ batchId: null, updatedAt: new Date() })
      .where(eq(courseEnrollments.batchId, batchId));
  }

  static async findSubjectsByIds(subjectIds: string[]) {
    if (subjectIds.length === 0) return [];
    return DBClient.select()
      .from(courseSubjects)
      .where(
        and(
          inArray(courseSubjects.id, subjectIds),
          isNull(courseSubjects.deletedAt)
        )
      );
  }
}
