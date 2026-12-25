import {
  AppHttpError,
  formatRouteError,
} from "../../course/helpers";
import type {
  practiceTestAttempts,
  practiceTestQuestions,
  practiceTestSections,
  practiceTestSolvedQuestions,
  practiceTests,
} from "../../../databases/postgres/schema";

export { AppHttpError, formatRouteError };

type TestRow = typeof practiceTests.$inferSelect;
type SectionRow = typeof practiceTestSections.$inferSelect;
type QuestionRow = typeof practiceTestQuestions.$inferSelect;
type SolvedQuestionRow = typeof practiceTestSolvedQuestions.$inferSelect;
type AttemptRow = typeof practiceTestAttempts.$inferSelect;

export interface TestSectionInput {
  id: string;
  name: string;
}

export const formatTestSummary = (
  test: TestRow,
  sections: TestSectionInput[],
  sectionCounts: Map<string, number>,
  totalQuestions: number
) => ({
  id: test.id,
  slug: test.slug,
  type: test.type,
  title: test.title,
  subject: test.subject,
  description: test.description,
  durationMinutes: test.durationMinutes,
  questionsCount: totalQuestions,
  totalMarks: totalQuestions * test.positiveMarks,
  positiveMarks: test.positiveMarks,
  negativeMarks: test.negativeMarks,
  year: test.year ?? undefined,
  chapter: test.chapter ?? undefined,
  xpReward: test.xpReward ?? undefined,
  badgeLabel: test.badgeLabel,
  isHighlighted: test.isHighlighted,
  sections: sections.map((section) => ({
    name: section.name,
    count: sectionCounts.get(section.id) ?? 0,
  })),
  instructions: test.instructions,
});

export const formatTestQuestion = (
  question: Pick<
    QuestionRow,
    | "id"
    | "testId"
    | "sectionId"
    | "question"
    | "options"
    | "correctIndex"
    | "explanation"
    | "topperTimeSec"
  >,
  sectionName: string
) => ({
  id: question.id,
  testId: question.testId,
  sectionId: question.sectionId,
  section: sectionName,
  question: question.question,
  options: question.options,
  correctIndex: question.correctIndex,
  explanation: question.explanation,
  topperTimeSec: question.topperTimeSec,
});

export const formatSolvedQuestion = (question: SolvedQuestionRow) => ({
  id: question.id,
  section: question.section,
  marks: question.marks,
  question: question.question,
  answer: question.answer,
  steps: question.steps,
});

export const formatTestDetail = (
  test: TestRow,
  sections: SectionRow[],
  sectionCounts: Map<string, number>,
  totalQuestions: number,
  questions: Array<{ row: QuestionRow; sectionName: string }>,
  solvedQuestions: SolvedQuestionRow[]
) => ({
  ...formatTestSummary(
    test,
    sections.map((section) => ({ id: section.id, name: section.name })),
    sectionCounts,
    totalQuestions
  ),
  questions: questions.map(({ row, sectionName }) =>
    formatTestQuestion(row, sectionName)
  ),
  solvedPaperQuestions: solvedQuestions.map(formatSolvedQuestion),
});

export const formatAttempt = (attempt: AttemptRow) => ({
  id: attempt.id,
  testId: attempt.testId,
  title: attempt.testTitle,
  type: attempt.testType,
  score: attempt.score,
  totalMarks: attempt.totalMarks,
  correctCount: attempt.correctCount,
  wrongCount: attempt.wrongCount,
  skippedCount: attempt.skippedCount,
  accuracyPercent: attempt.accuracyPercent,
  timeTakenSec: attempt.timeTakenSec,
  submittedAt: attempt.submittedAt.toISOString(),
  answers: attempt.answers,
  reviewIds: attempt.reviewIds,
  subjectBreakdown: attempt.subjectBreakdown,
});

export const formatAttemptSummary = (attempt: AttemptRow) => ({
  id: attempt.id,
  score: attempt.score,
  totalMarks: attempt.totalMarks,
  accuracyPercent: attempt.accuracyPercent,
  submittedAt: attempt.submittedAt.toISOString(),
});

export const assertAnswerKeys = (
  answers: Record<string, number>,
  questionIds: ReadonlySet<string>
) => {
  for (const questionId of Object.keys(answers)) {
    if (!questionIds.has(questionId)) {
      throw new AppHttpError(400, `Unknown question id: ${questionId}`);
    }
  }
};

export const normalizeReviewIds = (
  reviewIds: string[] | undefined,
  questionIds: ReadonlySet<string>
): string[] => {
  if (!reviewIds || reviewIds.length === 0) return [];
  const unique = new Set<string>();
  for (const questionId of reviewIds) {
    if (!questionIds.has(questionId)) {
      throw new AppHttpError(400, `Unknown question id: ${questionId}`);
    }
    unique.add(questionId);
  }
  return [...unique];
};
