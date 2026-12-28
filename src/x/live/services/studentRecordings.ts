import {
  AppHttpError,
  assertActiveEnrollment,
  ensureUuid,
  formatPagination,
  formatRecordingStudent,
  parsePaginationQuery,
} from "../helpers";
import type { CourseRecordingsQuery } from "../types";
import { LiveRecordingRepository } from "../repositories";
import { resolveStudentCourse } from "./studentSessions";
import {
  isRecordingWindowOpen,
  recordingUnavailableReason,
} from "./playback";

export const listStudentCourseRecordingsService = async (
  authUserId: string,
  courseIdOrSlug: string,
  query: CourseRecordingsQuery
) => {
  const { course } = await resolveStudentCourse(authUserId, courseIdOrSlug);
  const { page, limit } = parsePaginationQuery(query.page, query.limit, 100);
  const { rows, total } =
    await LiveRecordingRepository.listApprovedRecordingsForCourse(course.id, {
      page,
      limit,
      now: new Date(),
    });
  return {
    course: {
      id: course.id,
      slug: course.slug,
      title: course.title,
    },
    recordings: rows.map((recording) => formatRecordingStudent(recording)),
    pagination: formatPagination(page, limit, total),
  };
};

export const getStudentRecordingService = async (
  authUserId: string,
  recordingId: string
) => {
  const id = ensureUuid(recordingId, "recordingId");
  const recording = await LiveRecordingRepository.findRecordingById(id);
  if (!recording) throw new AppHttpError(404, "Recording not found");
  await assertActiveEnrollment(authUserId, recording.courseId);
  if (recording.status !== "APPROVED") {
    throw new AppHttpError(404, "Recording not found");
  }
  const now = new Date();
  if (!isRecordingWindowOpen(recording, now)) {
    throw new AppHttpError(409, recordingUnavailableReason(recording, now));
  }
  return formatRecordingStudent(recording);
};
