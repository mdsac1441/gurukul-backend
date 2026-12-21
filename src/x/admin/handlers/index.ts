import { Elysia } from "elysia";
import { formatRouteError } from "../helpers";
import { adminMiddleware } from "../middleware";
import xAdminAuthHandlers from "../auth/handlers";
import {
  createBatchCourseService,
  createBatchService,
  createChapterService,
  createCouponService,
  createCourseFacultyService,
  createCourseService,
  createEnrollmentService,
  createFacultyService,
  createLectureService,
  createMaterialService,
  createPaymentOrderService,
  createSubjectService,
  createTimetableService,
  deleteBatchCourseService,
  deleteBatchService,
  deleteChapterService,
  deleteCouponService,
  deleteCourseFacultyService,
  deleteCourseService,
  deleteEnrollmentService,
  deleteFacultyService,
  deleteLectureService,
  deleteMaterialService,
  deletePaymentOrderService,
  deleteSubjectService,
  deleteTimetableService,
  getAdminCourseBundleService,
  listAdminCoursesService,
  listBatchesService,
  listEnrollmentsService,
  listFacultiesService,
  listPaymentOrdersService,
  updateBatchCourseService,
  updateBatchService,
  updateChapterService,
  updateCouponService,
  updateCourseFacultyService,
  updateCourseService,
  updateEnrollmentService,
  updateFacultyService,
  updateLectureService,
  updateMaterialService,
  updatePaymentOrderService,
  updateSubjectService,
  updateTimetableService,
  verifyPaymentOrderService,
} from "../services";
import {
  adminModelType,
  type AdminListCoursesQuery,
  type BatchCourseCreateBody,
  type BatchCoursePatchBody,
  type BatchCreateBody,
  type BatchPatchBody,
  type ChapterCreateBody,
  type ChapterPatchBody,
  type CouponCreateBody,
  type CouponPatchBody,
  type CourseCreateBody,
  type CourseFacultyCreateBody,
  type CourseFacultyPatchBody,
  type CoursePatchBody,
  type EnrollmentCreateBody,
  type EnrollmentPatchBody,
  type FacultyCreateBody,
  type FacultyPatchBody,
  type LectureCreateBody,
  type LecturePatchBody,
  type MaterialCreateBody,
  type MaterialPatchBody,
  type PaymentOrderCreateBody,
  type PaymentOrderPatchBody,
  type PaymentOrderVerifyBody,
  type SubjectCreateBody,
  type SubjectPatchBody,
  type TimetableCreateBody,
  type TimetablePatchBody,
} from "../types";

const tag = "Admin";

const created = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 201;
  return { success: true, code: 201, msg, data };
};

const ok = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 200;
  return { success: true, code: 200, msg, data };
};

const xAdminRoutes = new Elysia()
  .use(adminModelType)
  .use(adminMiddleware)

  /// Courses
  .get(
    "/courses",
    async ({ query, admin, set }) => {
      const data = await listAdminCoursesService(
        admin,
        query as AdminListCoursesQuery
      );
      return ok(set, "Admin courses retrieved successfully", data);
    },
    {
      query: "admin.courses.list.query",
      detail: {
        tags: [tag],
        summary: "List all courses",
        description:
          "Lists courses in every status for admin management, including drafts and archived courses.",
      },
    }
  )
  .get(
    "/courses/:courseId",
    async ({ params, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await getAdminCourseBundleService(admin, courseId);
      return ok(set, "Admin course bundle retrieved successfully", data);
    },
    {
      params: "admin.course.params",
      detail: {
        tags: [tag],
        summary: "Get full course bundle",
        description:
          "Returns a course with subjects, chapters, lectures, materials, timetable, faculty assignments, coupons and batch links for admin management.",
      },
    }
  )
  .post(
    "/courses",
    async ({ body, admin, set }) => {
      const data = await createCourseService(admin, body as CourseCreateBody);
      return created(set, "Course created successfully", data);
    },
    {
      body: "admin.course.create",
      detail: {
        tags: [tag],
        summary: "Create a course",
        description:
          "Creates a course with pricing, validity, syllabus and enrollment window. Requires course:manage.",
      },
    }
  )
  .patch(
    "/courses/:courseId",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await updateCourseService(
        admin,
        courseId,
        body as CoursePatchBody,
        false
      );
      return ok(set, "Course updated successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.course.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a course",
        description:
          "Updates only the supplied course fields. Requires course:manage.",
      },
    }
  )
  .put(
    "/courses/:courseId",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await updateCourseService(
        admin,
        courseId,
        body as CourseCreateBody,
        true
      );
      return ok(set, "Course replaced successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.course.create",
      detail: {
        tags: [tag],
        summary: "Replace a course",
        description:
          "Replaces all mutable course fields. Requires course:manage.",
      },
    }
  )
  .delete(
    "/courses/:courseId",
    async ({ params, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await deleteCourseService(admin, courseId);
      return ok(set, "Course deleted successfully", data);
    },
    {
      params: "admin.course.params",
      detail: {
        tags: [tag],
        summary: "Delete a course",
        description:
          "Soft-deletes a course and its curriculum, timetable, faculty assignments and coupons. Requires course:manage.",
      },
    }
  )

  /// Subjects
  .post(
    "/courses/:courseId/subjects",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await createSubjectService(
        admin,
        courseId,
        body as SubjectCreateBody
      );
      return created(set, "Subject created successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.subject.create",
      detail: {
        tags: [tag],
        summary: "Create a subject",
        description:
          "Creates a subject under a course and optionally assigns a faculty member. Requires course:manage.",
      },
    }
  )
  .patch(
    "/subjects/:subjectId",
    async ({ params, body, admin, set }) => {
      const { subjectId } = params as { subjectId: string };
      const data = await updateSubjectService(
        admin,
        subjectId,
        body as SubjectPatchBody,
        false
      );
      return ok(set, "Subject updated successfully", data);
    },
    {
      params: "admin.subject.params",
      body: "admin.subject.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a subject",
        description: "Updates subject details. Requires course:manage.",
      },
    }
  )
  .put(
    "/subjects/:subjectId",
    async ({ params, body, admin, set }) => {
      const { subjectId } = params as { subjectId: string };
      const data = await updateSubjectService(
        admin,
        subjectId,
        body as SubjectCreateBody,
        true
      );
      return ok(set, "Subject replaced successfully", data);
    },
    {
      params: "admin.subject.params",
      body: "admin.subject.create",
      detail: {
        tags: [tag],
        summary: "Replace a subject",
        description: "Replaces subject details. Requires course:manage.",
      },
    }
  )
  .delete(
    "/subjects/:subjectId",
    async ({ params, admin, set }) => {
      const { subjectId } = params as { subjectId: string };
      const data = await deleteSubjectService(admin, subjectId);
      return ok(set, "Subject deleted successfully", data);
    },
    {
      params: "admin.subject.params",
      detail: {
        tags: [tag],
        summary: "Delete a subject",
        description:
          "Soft-deletes a subject and its chapters, lectures and materials. Requires course:manage.",
      },
    }
  )

  /// Chapters
  .post(
    "/subjects/:subjectId/chapters",
    async ({ params, body, admin, set }) => {
      const { subjectId } = params as { subjectId: string };
      const data = await createChapterService(
        admin,
        subjectId,
        body as ChapterCreateBody
      );
      return created(set, "Chapter created successfully", data);
    },
    {
      params: "admin.subject.params",
      body: "admin.chapter.create",
      detail: {
        tags: [tag],
        summary: "Create a chapter",
        description:
          "Creates a chapter under a subject. Requires course:manage.",
      },
    }
  )
  .patch(
    "/chapters/:chapterId",
    async ({ params, body, admin, set }) => {
      const { chapterId } = params as { chapterId: string };
      const data = await updateChapterService(
        admin,
        chapterId,
        body as ChapterPatchBody,
        false
      );
      return ok(set, "Chapter updated successfully", data);
    },
    {
      params: "admin.chapter.params",
      body: "admin.chapter.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a chapter",
        description: "Updates chapter details. Requires course:manage.",
      },
    }
  )
  .put(
    "/chapters/:chapterId",
    async ({ params, body, admin, set }) => {
      const { chapterId } = params as { chapterId: string };
      const data = await updateChapterService(
        admin,
        chapterId,
        body as ChapterCreateBody,
        true
      );
      return ok(set, "Chapter replaced successfully", data);
    },
    {
      params: "admin.chapter.params",
      body: "admin.chapter.create",
      detail: {
        tags: [tag],
        summary: "Replace a chapter",
        description: "Replaces chapter details. Requires course:manage.",
      },
    }
  )
  .delete(
    "/chapters/:chapterId",
    async ({ params, admin, set }) => {
      const { chapterId } = params as { chapterId: string };
      const data = await deleteChapterService(admin, chapterId);
      return ok(set, "Chapter deleted successfully", data);
    },
    {
      params: "admin.chapter.params",
      detail: {
        tags: [tag],
        summary: "Delete a chapter",
        description:
          "Soft-deletes a chapter and its lectures and materials. Requires course:manage.",
      },
    }
  )

  /// Lectures
  .post(
    "/chapters/:chapterId/lectures",
    async ({ params, body, admin, set }) => {
      const { chapterId } = params as { chapterId: string };
      const data = await createLectureService(
        admin,
        chapterId,
        body as LectureCreateBody
      );
      return created(set, "Lecture created successfully", data);
    },
    {
      params: "admin.chapter.params",
      body: "admin.lecture.create",
      detail: {
        tags: [tag],
        summary: "Create a lecture",
        description:
          "Creates a lecture with video, duration and optional slide PDF fields. Requires course:manage.",
      },
    }
  )
  .patch(
    "/lectures/:lectureId",
    async ({ params, body, admin, set }) => {
      const { lectureId } = params as { lectureId: string };
      const data = await updateLectureService(
        admin,
        lectureId,
        body as LecturePatchBody,
        false
      );
      return ok(set, "Lecture updated successfully", data);
    },
    {
      params: "admin.lecture.params",
      body: "admin.lecture.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a lecture",
        description:
          "Updates lecture details, video and slide PDF fields. Requires course:manage.",
      },
    }
  )
  .put(
    "/lectures/:lectureId",
    async ({ params, body, admin, set }) => {
      const { lectureId } = params as { lectureId: string };
      const data = await updateLectureService(
        admin,
        lectureId,
        body as LectureCreateBody,
        true
      );
      return ok(set, "Lecture replaced successfully", data);
    },
    {
      params: "admin.lecture.params",
      body: "admin.lecture.create",
      detail: {
        tags: [tag],
        summary: "Replace a lecture",
        description: "Replaces lecture details. Requires course:manage.",
      },
    }
  )
  .delete(
    "/lectures/:lectureId",
    async ({ params, admin, set }) => {
      const { lectureId } = params as { lectureId: string };
      const data = await deleteLectureService(admin, lectureId);
      return ok(set, "Lecture deleted successfully", data);
    },
    {
      params: "admin.lecture.params",
      detail: {
        tags: [tag],
        summary: "Delete a lecture",
        description:
          "Soft-deletes a lecture and its lesson-scoped materials. Requires course:manage.",
      },
    }
  )

  /// Materials and DPPs
  .post(
    "/courses/:courseId/materials",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await createMaterialService(
        admin,
        courseId,
        body as MaterialCreateBody
      );
      return created(set, "Material created successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.material.create",
      detail: {
        tags: [tag],
        summary: "Create a study material or DPP",
        description:
          "Creates a PDF, DPP, slide or map material. Use category DPP for DPP records and scope CHAPTER with sectionId so it appears in chapter details. Requires material:manage.",
      },
    }
  )
  .patch(
    "/materials/:materialId",
    async ({ params, body, admin, set }) => {
      const { materialId } = params as { materialId: string };
      const data = await updateMaterialService(
        admin,
        materialId,
        body as MaterialPatchBody,
        false
      );
      return ok(set, "Material updated successfully", data);
    },
    {
      params: "admin.material.params",
      body: "admin.material.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a material or DPP",
        description: "Updates material details. Requires material:manage.",
      },
    }
  )
  .put(
    "/materials/:materialId",
    async ({ params, body, admin, set }) => {
      const { materialId } = params as { materialId: string };
      const data = await updateMaterialService(
        admin,
        materialId,
        body as MaterialCreateBody,
        true
      );
      return ok(set, "Material replaced successfully", data);
    },
    {
      params: "admin.material.params",
      body: "admin.material.create",
      detail: {
        tags: [tag],
        summary: "Replace a material or DPP",
        description: "Replaces material details. Requires material:manage.",
      },
    }
  )
  .delete(
    "/materials/:materialId",
    async ({ params, admin, set }) => {
      const { materialId } = params as { materialId: string };
      const data = await deleteMaterialService(admin, materialId);
      return ok(set, "Material deleted successfully", data);
    },
    {
      params: "admin.material.params",
      detail: {
        tags: [tag],
        summary: "Delete a material or DPP",
        description: "Soft-deletes a material. Requires material:manage.",
      },
    }
  )

  /// Faculties
  .get(
    "/faculties",
    async ({ admin, set }) => {
      const data = await listFacultiesService(admin);
      return ok(set, "Faculties retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "List faculties",
        description: "Lists all active faculty records. Requires faculty:manage.",
      },
    }
  )
  .post(
    "/faculties",
    async ({ body, admin, set }) => {
      const data = await createFacultyService(admin, body as FacultyCreateBody);
      return created(set, "Faculty created successfully", data);
    },
    {
      body: "admin.faculty.create",
      detail: {
        tags: [tag],
        summary: "Create a faculty member",
        description: "Creates a faculty profile. Requires faculty:manage.",
      },
    }
  )
  .patch(
    "/faculties/:facultyId",
    async ({ params, body, admin, set }) => {
      const { facultyId } = params as { facultyId: string };
      const data = await updateFacultyService(
        admin,
        facultyId,
        body as FacultyPatchBody,
        false
      );
      return ok(set, "Faculty updated successfully", data);
    },
    {
      params: "admin.faculty.params",
      body: "admin.faculty.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a faculty member",
        description: "Updates faculty details. Requires faculty:manage.",
      },
    }
  )
  .put(
    "/faculties/:facultyId",
    async ({ params, body, admin, set }) => {
      const { facultyId } = params as { facultyId: string };
      const data = await updateFacultyService(
        admin,
        facultyId,
        body as FacultyCreateBody,
        true
      );
      return ok(set, "Faculty replaced successfully", data);
    },
    {
      params: "admin.faculty.params",
      body: "admin.faculty.create",
      detail: {
        tags: [tag],
        summary: "Replace a faculty member",
        description: "Replaces faculty details. Requires faculty:manage.",
      },
    }
  )
  .delete(
    "/faculties/:facultyId",
    async ({ params, admin, set }) => {
      const { facultyId } = params as { facultyId: string };
      const data = await deleteFacultyService(admin, facultyId);
      return ok(set, "Faculty deleted successfully", data);
    },
    {
      params: "admin.faculty.params",
      detail: {
        tags: [tag],
        summary: "Delete a faculty member",
        description:
          "Soft-deletes a faculty member and removes faculty references from subjects, lectures, timetable and course assignments. Requires faculty:manage.",
      },
    }
  )

  /// Course faculty assignments
  .post(
    "/courses/:courseId/faculties",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await createCourseFacultyService(
        admin,
        courseId,
        body as CourseFacultyCreateBody
      );
      return created(set, "Faculty assigned to course successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.courseFaculty.create",
      detail: {
        tags: [tag],
        summary: "Assign faculty to a course",
        description:
          "Creates a course faculty assignment used by the course details faculty list. Requires faculty:manage.",
      },
    }
  )
  .patch(
    "/course-faculties/:assignmentId",
    async ({ params, body, admin, set }) => {
      const { assignmentId } = params as { assignmentId: string };
      const data = await updateCourseFacultyService(
        admin,
        assignmentId,
        body as CourseFacultyPatchBody,
        false
      );
      return ok(set, "Course faculty assignment updated successfully", data);
    },
    {
      params: "admin.courseFaculty.params",
      body: "admin.courseFaculty.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a course faculty assignment",
        description:
          "Updates the faculty role or display order. Requires faculty:manage.",
      },
    }
  )
  .put(
    "/course-faculties/:assignmentId",
    async ({ params, body, admin, set }) => {
      const { assignmentId } = params as { assignmentId: string };
      const data = await updateCourseFacultyService(
        admin,
        assignmentId,
        body as CourseFacultyPatchBody,
        true
      );
      return ok(set, "Course faculty assignment replaced successfully", data);
    },
    {
      params: "admin.courseFaculty.params",
      body: "admin.courseFaculty.patch",
      detail: {
        tags: [tag],
        summary: "Replace a course faculty assignment",
        description:
          "Replaces the faculty role and display order. Requires faculty:manage.",
      },
    }
  )
  .delete(
    "/course-faculties/:assignmentId",
    async ({ params, admin, set }) => {
      const { assignmentId } = params as { assignmentId: string };
      const data = await deleteCourseFacultyService(admin, assignmentId);
      return ok(set, "Course faculty assignment deleted successfully", data);
    },
    {
      params: "admin.courseFaculty.params",
      detail: {
        tags: [tag],
        summary: "Delete a course faculty assignment",
        description: "Removes a faculty assignment. Requires faculty:manage.",
      },
    }
  )

  /// Timetable
  .post(
    "/courses/:courseId/timetable",
    async ({ params, body, admin, set }) => {
      const { courseId } = params as { courseId: string };
      const data = await createTimetableService(
        admin,
        courseId,
        body as TimetableCreateBody
      );
      return created(set, "Timetable session created successfully", data);
    },
    {
      params: "admin.course.params",
      body: "admin.timetable.create",
      detail: {
        tags: [tag],
        summary: "Create a timetable session",
        description:
          "Creates a live or scheduled session used by the course details timetable. Requires timetable:manage.",
      },
    }
  )
  .patch(
    "/timetable/:sessionId",
    async ({ params, body, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await updateTimetableService(
        admin,
        sessionId,
        body as TimetablePatchBody,
        false
      );
      return ok(set, "Timetable session updated successfully", data);
    },
    {
      params: "admin.timetable.params",
      body: "admin.timetable.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a timetable session",
        description: "Updates a timetable session. Requires timetable:manage.",
      },
    }
  )
  .put(
    "/timetable/:sessionId",
    async ({ params, body, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await updateTimetableService(
        admin,
        sessionId,
        body as TimetableCreateBody,
        true
      );
      return ok(set, "Timetable session replaced successfully", data);
    },
    {
      params: "admin.timetable.params",
      body: "admin.timetable.create",
      detail: {
        tags: [tag],
        summary: "Replace a timetable session",
        description: "Replaces a timetable session. Requires timetable:manage.",
      },
    }
  )
  .delete(
    "/timetable/:sessionId",
    async ({ params, admin, set }) => {
      const { sessionId } = params as { sessionId: string };
      const data = await deleteTimetableService(admin, sessionId);
      return ok(set, "Timetable session deleted successfully", data);
    },
    {
      params: "admin.timetable.params",
      detail: {
        tags: [tag],
        summary: "Delete a timetable session",
        description: "Soft-deletes a timetable session. Requires timetable:manage.",
      },
    }
  )

  /// Coupons and pricing
  .post(
    "/coupons",
    async ({ body, admin, set }) => {
      const data = await createCouponService(admin, body as CouponCreateBody);
      return created(set, "Coupon created successfully", data);
    },
    {
      body: "admin.coupon.create",
      detail: {
        tags: [tag],
        summary: "Create a coupon",
        description:
          "Creates a percentage or fixed coupon for a course or globally. Requires pricing:manage.",
      },
    }
  )
  .patch(
    "/coupons/:couponId",
    async ({ params, body, admin, set }) => {
      const { couponId } = params as { couponId: string };
      const data = await updateCouponService(
        admin,
        couponId,
        body as CouponPatchBody,
        false
      );
      return ok(set, "Coupon updated successfully", data);
    },
    {
      params: "admin.coupon.params",
      body: "admin.coupon.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a coupon",
        description: "Updates coupon details. Requires pricing:manage.",
      },
    }
  )
  .put(
    "/coupons/:couponId",
    async ({ params, body, admin, set }) => {
      const { couponId } = params as { couponId: string };
      const data = await updateCouponService(
        admin,
        couponId,
        body as CouponCreateBody,
        true
      );
      return ok(set, "Coupon replaced successfully", data);
    },
    {
      params: "admin.coupon.params",
      body: "admin.coupon.create",
      detail: {
        tags: [tag],
        summary: "Replace a coupon",
        description: "Replaces coupon details. Requires pricing:manage.",
      },
    }
  )
  .delete(
    "/coupons/:couponId",
    async ({ params, admin, set }) => {
      const { couponId } = params as { couponId: string };
      const data = await deleteCouponService(admin, couponId);
      return ok(set, "Coupon deleted successfully", data);
    },
    {
      params: "admin.coupon.params",
      detail: {
        tags: [tag],
        summary: "Delete a coupon",
        description: "Soft-deletes a coupon. Requires pricing:manage.",
      },
    }
  )

  /// Batches
  .get(
    "/batches",
    async ({ admin, set }) => {
      const data = await listBatchesService(admin);
      return ok(set, "Batches retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "List batches",
        description:
          "Lists batches with their linked courses. Requires batch:manage.",
      },
    }
  )
  .post(
    "/batches",
    async ({ body, admin, set }) => {
      const data = await createBatchService(admin, body as BatchCreateBody);
      return created(set, "Batch created successfully", data);
    },
    {
      body: "admin.batch.create",
      detail: {
        tags: [tag],
        summary: "Create a batch",
        description:
          "Creates a batch. Link courses separately with POST /batches/:batchId/courses. Requires batch:manage.",
      },
    }
  )
  .patch(
    "/batches/:batchId",
    async ({ params, body, admin, set }) => {
      const { batchId } = params as { batchId: string };
      const data = await updateBatchService(
        admin,
        batchId,
        body as BatchPatchBody,
        false
      );
      return ok(set, "Batch updated successfully", data);
    },
    {
      params: "admin.batch.params",
      body: "admin.batch.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a batch",
        description: "Updates batch details. Requires batch:manage.",
      },
    }
  )
  .put(
    "/batches/:batchId",
    async ({ params, body, admin, set }) => {
      const { batchId } = params as { batchId: string };
      const data = await updateBatchService(
        admin,
        batchId,
        body as BatchCreateBody,
        true
      );
      return ok(set, "Batch replaced successfully", data);
    },
    {
      params: "admin.batch.params",
      body: "admin.batch.create",
      detail: {
        tags: [tag],
        summary: "Replace a batch",
        description: "Replaces batch details. Requires batch:manage.",
      },
    }
  )
  .delete(
    "/batches/:batchId",
    async ({ params, admin, set }) => {
      const { batchId } = params as { batchId: string };
      const data = await deleteBatchService(admin, batchId);
      return ok(set, "Batch deleted successfully", data);
    },
    {
      params: "admin.batch.params",
      detail: {
        tags: [tag],
        summary: "Delete a batch",
        description:
          "Soft-deletes a batch, removes its course links and clears batch references from enrollments. Requires batch:manage.",
      },
    }
  )
  .post(
    "/batches/:batchId/courses",
    async ({ params, body, admin, set }) => {
      const { batchId } = params as { batchId: string };
      const data = await createBatchCourseService(
        admin,
        batchId,
        body as BatchCourseCreateBody
      );
      return created(set, "Course linked to batch successfully", data);
    },
    {
      params: "admin.batch.params",
      body: "admin.batchCourse.create",
      detail: {
        tags: [tag],
        summary: "Link a course to a batch",
        description:
          "Creates a batch-course relationship. Requires batch:manage.",
      },
    }
  )
  .patch(
    "/batch-courses/:batchCourseId",
    async ({ params, body, admin, set }) => {
      const { batchCourseId } = params as { batchCourseId: string };
      const data = await updateBatchCourseService(
        admin,
        batchCourseId,
        body as BatchCoursePatchBody,
        false
      );
      return ok(set, "Batch course link updated successfully", data);
    },
    {
      params: "admin.batchCourse.params",
      body: "admin.batchCourse.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a batch course link",
        description:
          "Updates the display order of a batch-course link. Requires batch:manage.",
      },
    }
  )
  .put(
    "/batch-courses/:batchCourseId",
    async ({ params, body, admin, set }) => {
      const { batchCourseId } = params as { batchCourseId: string };
      const data = await updateBatchCourseService(
        admin,
        batchCourseId,
        body as BatchCoursePatchBody,
        true
      );
      return ok(set, "Batch course link replaced successfully", data);
    },
    {
      params: "admin.batchCourse.params",
      body: "admin.batchCourse.patch",
      detail: {
        tags: [tag],
        summary: "Replace a batch course link",
        description:
          "Replaces the display order of a batch-course link. Requires batch:manage.",
      },
    }
  )
  .delete(
    "/batch-courses/:batchCourseId",
    async ({ params, admin, set }) => {
      const { batchCourseId } = params as { batchCourseId: string };
      const data = await deleteBatchCourseService(admin, batchCourseId);
      return ok(set, "Batch course link deleted successfully", data);
    },
    {
      params: "admin.batchCourse.params",
      detail: {
        tags: [tag],
        summary: "Delete a batch course link",
        description:
          "Removes a course from a batch. Requires batch:manage.",
      },
    }
  )

  /// Enrollments
  .get(
    "/enrollments",
    async ({ query, admin, set }) => {
      const q = query as {
        userId?: string;
        courseId?: string;
        batchId?: string;
      };
      const data = await listEnrollmentsService(admin, {
        userId: q.userId,
        courseId: q.courseId,
        batchId: q.batchId,
      });
      return ok(set, "Enrollments retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "List enrollments",
        description:
          "Lists verified enrollments with optional userId, courseId and batchId filters. Requires enrollment:manage.",
      },
    }
  )
  .post(
    "/enrollments",
    async ({ body, admin, set }) => {
      const data = await createEnrollmentService(
        admin,
        body as EnrollmentCreateBody
      );
      return created(set, "Enrollment created successfully", data);
    },
    {
      body: "admin.enrollment.create",
      detail: {
        tags: [tag],
        summary: "Create a verified enrollment",
        description:
          "Creates an active or historical enrollment for a user and course, optionally linked to a batch and payment order. Requires enrollment:manage.",
      },
    }
  )
  .patch(
    "/enrollments/:enrollmentId",
    async ({ params, body, admin, set }) => {
      const { enrollmentId } = params as { enrollmentId: string };
      const data = await updateEnrollmentService(
        admin,
        enrollmentId,
        body as EnrollmentPatchBody,
        false
      );
      return ok(set, "Enrollment updated successfully", data);
    },
    {
      params: "admin.enrollment.params",
      body: "admin.enrollment.patch",
      detail: {
        tags: [tag],
        summary: "Partially update an enrollment",
        description:
          "Updates enrollment status, validity, batch, medium or progress. Requires enrollment:manage.",
      },
    }
  )
  .put(
    "/enrollments/:enrollmentId",
    async ({ params, body, admin, set }) => {
      const { enrollmentId } = params as { enrollmentId: string };
      const data = await updateEnrollmentService(
        admin,
        enrollmentId,
        body as EnrollmentPatchBody,
        true
      );
      return ok(set, "Enrollment replaced successfully", data);
    },
    {
      params: "admin.enrollment.params",
      body: "admin.enrollment.patch",
      detail: {
        tags: [tag],
        summary: "Replace an enrollment",
        description:
          "Replaces mutable enrollment state. Requires enrollment:manage.",
      },
    }
  )
  .delete(
    "/enrollments/:enrollmentId",
    async ({ params, admin, set }) => {
      const { enrollmentId } = params as { enrollmentId: string };
      const data = await deleteEnrollmentService(admin, enrollmentId);
      return ok(set, "Enrollment deleted successfully", data);
    },
    {
      params: "admin.enrollment.params",
      detail: {
        tags: [tag],
        summary: "Delete an enrollment",
        description:
          "Soft-deletes an enrollment and updates the course enrolled count. Requires enrollment:manage.",
      },
    }
  )

  /// Payment orders
  .get(
    "/payment-orders",
    async ({ query, admin, set }) => {
      const q = query as {
        userId?: string;
        courseId?: string;
        status?: string;
      };
      const data = await listPaymentOrdersService(admin, {
        userId: q.userId,
        courseId: q.courseId,
        status: q.status,
      });
      return ok(set, "Payment orders retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "List payment orders",
        description:
          "Lists payment orders with optional userId, courseId and status filters. Requires payment:manage.",
      },
    }
  )
  .post(
    "/payment-orders",
    async ({ body, admin, set }) => {
      const data = await createPaymentOrderService(
        admin,
        body as PaymentOrderCreateBody
      );
      return created(set, "Payment order created successfully", data);
    },
    {
      body: "admin.paymentOrder.create",
      detail: {
        tags: [tag],
        summary: "Create a payment order",
        description:
          "Creates a manual or backfilled payment order. A SUCCESS order immediately verifies and activates enrollment. Requires payment:manage.",
      },
    }
  )
  .patch(
    "/payment-orders/:orderId",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await updatePaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderPatchBody,
        false
      );
      return ok(set, "Payment order updated successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a payment order",
        description:
          "Updates payment order details. Setting status to SUCCESS verifies the order and activates enrollment. Requires payment:manage.",
      },
    }
  )
  .put(
    "/payment-orders/:orderId",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await updatePaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderPatchBody,
        true
      );
      return ok(set, "Payment order replaced successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.patch",
      detail: {
        tags: [tag],
        summary: "Replace a payment order",
        description:
          "Replaces mutable payment order details. Requires payment:manage.",
      },
    }
  )
  .post(
    "/payment-orders/:orderId/verify",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await verifyPaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderVerifyBody
      );
      return ok(set, "Payment order verified successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.verify",
      detail: {
        tags: [tag],
        summary: "Verify a payment order",
        description:
          "Marks a pending or failed order as SUCCESS and activates the enrollment. Requires payment:manage.",
      },
    }
  )
  .delete(
    "/payment-orders/:orderId",
    async ({ params, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await deletePaymentOrderService(admin, orderId);
      return ok(set, "Payment order deleted successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      detail: {
        tags: [tag],
        summary: "Delete a payment order",
        description:
          "Soft-deletes a payment order without revoking an existing enrollment. Requires payment:manage.",
      },
    }
  );

const xAdminHandlers = new Elysia({
  prefix: "/admin",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Admin request failed")
  )
  .use(xAdminAuthHandlers)
  .use(xAdminRoutes);

export default xAdminHandlers;
