import { Elysia } from "elysia";
import { loadConfig } from "../../../libs";
import {
  authMiddleware,
  optionalAuthMiddleware,
} from "../../../middlewares/authMiddleware";
import { formatRouteError } from "../helpers";
import type { ListCoursesFilter } from "../repositories";
import {
  getChapterDetailsService,
  getContinueLearningService,
  getCourseDetailsService,
  getEnrolledBatchDetailsService,
  getLecturePlaybackDetailsService,
  listChaptersBySubjectService,
  listCoursesService,
  listMyEnrolledCoursesService,
  listStudyMaterialPdfsService,
  updateLectureProgressService,
  updateMaterialCompletionService,
} from "../services";
import {
  courseModelType,
  type ListCoursesQuery,
  type LectureProgressBody,
  type MaterialCompletionBody,
  type StudyMaterialsQuery,
  type SubjectChaptersQuery,
} from "../types";

const config = await loadConfig("course");
const tag = !config.service.enabled ? "Course Module" : "Course";

const publicCourseRoutes = new Elysia()
  .use(courseModelType)
  .use(optionalAuthMiddleware)
  .get(
    "/courses",
    async ({ query, optionalUser, set }) => {
      const q = query as ListCoursesQuery;
      const filter: ListCoursesFilter = {
        search: q.search?.trim() || undefined,
        category: q.category?.trim() || undefined,
        classLevel: q.classLevel?.trim() || undefined,
        board: q.board?.trim() || undefined,
        language: q.language?.trim() || undefined,
        popular: q.popular,
        isFree: q.isFree,
        sortBy: q.sortBy,
        page: q.page ?? 1,
        limit: q.limit ?? 12,
      };

      const data = await listCoursesService(filter, optionalUser);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Courses retrieved successfully",
        data,
      };
    },
    {
      query: "course.list.query",
      detail: {
        tags: [tag],
        summary: "List published courses",
        description:
          "Returns a paginated catalog of published courses. Public endpoint with optional authentication for enrollment state.",
      },
    }
  )
  .get(
    "/courses/:courseIdOrSlug",
    async ({ params, optionalUser, set }) => {
      const { courseIdOrSlug } = params as { courseIdOrSlug: string };
      const data = await getCourseDetailsService(
        courseIdOrSlug,
        optionalUser
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Course details retrieved successfully",
        data,
      };
    },
    {
      params: "course.detail.params",
      detail: {
        tags: [tag],
        summary: "Get course details",
        description:
          "Returns curriculum, faculty, timetable, pricing and enrollment state for a published course.",
      },
    }
  );

const protectedCourseRoutes = new Elysia()
  .use(courseModelType)
  .use(authMiddleware)
  .get(
    "/my-enrollments",
    async ({ user, set }) => {
      const data = await listMyEnrolledCoursesService(user);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Enrolled courses retrieved successfully",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "List my enrolled courses",
        description:
          "Returns all course enrollments belonging to the authenticated user.",
      },
    }
  )
  .get(
    "/my-enrollments/:courseOrEnrollmentId",
    async ({ params, user, set }) => {
      const { courseOrEnrollmentId } = params as {
        courseOrEnrollmentId: string;
      };
      const data = await getEnrolledBatchDetailsService(
        user,
        courseOrEnrollmentId
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Enrolled batch details retrieved successfully",
        data,
      };
    },
    {
      params: "course.enrollment.params",
      detail: {
        tags: [tag],
        summary: "Get enrolled batch details",
        description:
          "Returns batch overview, subjects, resources and progress for an active enrollment. Use enrollment id, course id or course slug.",
      },
    }
  )
  .get(
    "/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters",
    async ({ params, query, user, set }) => {
      const p = params as {
        courseOrEnrollmentId: string;
        subjectId: string;
      };
      const q = query as SubjectChaptersQuery;
      const data = await listChaptersBySubjectService(
        user,
        p.courseOrEnrollmentId,
        p.subjectId,
        {
          category: q.category?.trim() || undefined,
          search: q.search?.trim() || undefined,
        }
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Subject chapters retrieved successfully",
        data,
      };
    },
    {
      params: "course.subjectChapters.params",
      query: "course.subjectChapters.query",
      detail: {
        tags: [tag],
        summary: "List chapters for an enrolled subject",
        description:
          "Returns chapters with progress for an active enrollment and subject.",
      },
    }
  )
  .get(
    "/my-enrollments/:courseOrEnrollmentId/materials",
    async ({ params, query, user, set }) => {
      const { courseOrEnrollmentId } = params as {
        courseOrEnrollmentId: string;
      };
      const q = query as StudyMaterialsQuery;
      const data = await listStudyMaterialPdfsService(
        user,
        courseOrEnrollmentId,
        {
          subjectId: q.subjectId,
          chapterId: q.chapterId,
          category: q.category?.trim() || undefined,
          scope: q.scope,
          search: q.search?.trim() || undefined,
        }
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Study materials retrieved successfully",
        data,
      };
    },
    {
      params: "course.enrollment.params",
      query: "course.materials.query",
      detail: {
        tags: [tag],
        summary: "List study material PDFs",
        description:
          "Returns study materials for an enrolled course with optional subject, chapter, category, scope and search filters.",
      },
    }
  )
  .get(
    "/chapters/:chapterId",
    async ({ params, user, set }) => {
      const { chapterId } = params as { chapterId: string };
      const data = await getChapterDetailsService(user, chapterId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Chapter details retrieved successfully",
        data,
      };
    },
    {
      params: "course.chapter.params",
      detail: {
        tags: [tag],
        summary: "Get chapter details",
        description:
          "Returns lectures, DPPs and PDFs for a chapter in an actively enrolled course.",
      },
    }
  )
  .get(
    "/lectures/:lectureId/playback",
    async ({ params, user, set }) => {
      const { lectureId } = params as { lectureId: string };
      const data = await getLecturePlaybackDetailsService(user, lectureId);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Lecture playback details retrieved successfully",
        data,
      };
    },
    {
      params: "course.lecture.params",
      detail: {
        tags: [tag],
        summary: "Get lecture playback details",
        description:
          "Returns lecture playback details, saved progress, slide PDF and up-next lectures for an actively enrolled course.",
      },
    }
  )
  .get(
    "/continue-learning",
    async ({ user, set }) => {
      const data = await getContinueLearningService(user);
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: data
          ? "Continue learning details retrieved successfully"
          : "No learning progress found",
        data,
      };
    },
    {
      detail: {
        tags: [tag],
        summary: "Get continue learning state",
        description:
          "Returns the most recently watched lecture across active enrollments.",
      },
    }
  )
  .patch(
    "/materials/:materialId/completion",
    async ({ params, body, user, set }) => {
      const { materialId } = params as { materialId: string };
      const payload = body as MaterialCompletionBody;
      const data = await updateMaterialCompletionService(
        user,
        materialId,
        payload.isCompleted
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Study material completion updated successfully",
        data,
      };
    },
    {
      params: "course.material.params",
      body: "course.materialCompletion.body",
      detail: {
        tags: [tag],
        summary: "Update study material completion",
        description:
          "Marks a study material or DPP as completed or not completed for an active enrollment.",
      },
    }
  )
  .patch(
    "/lectures/:lectureId/progress",
    async ({ params, body, user, set }) => {
      const { lectureId } = params as { lectureId: string };
      const payload = body as LectureProgressBody;
      const data = await updateLectureProgressService(user, {
        lectureId,
        enrollmentId: payload.enrollmentId,
        batchId: payload.batchId,
        currentTimeSec: payload.currentTimeSec,
        durationSec: payload.durationSec,
        watchedPercent: payload.watchedPercent,
        isCompleted: payload.isCompleted,
      });
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Lecture progress updated successfully",
        data,
      };
    },
    {
      params: "course.lecture.params",
      body: "course.progress.body",
      detail: {
        tags: [tag],
        summary: "Update lecture progress",
        description:
          "Updates watched progress and completion state for a lecture in an active enrollment.",
      },
    }
  );

const xCourseHandlers = new Elysia({
  prefix: "/course",
  tags: [tag],
})
  .onError(({ code, error, set }) =>
    formatRouteError(set, code, error, "Course request failed")
  )
  .use(publicCourseRoutes)
  .use(protectedCourseRoutes);

export default xCourseHandlers;
