import {
  formatAttempt,
  formatSolvedQuestion,
  formatTestQuestion,
} from "../../helpers";
import type {
  practiceTestAttempts,
  practiceTestQuestions,
  practiceTestSections,
  practiceTestSolvedQuestions,
  practiceTests,
} from "../../../../databases/postgres/schema";

type TestRow = typeof practiceTests.$inferSelect;
type SectionRow = typeof practiceTestSections.$inferSelect;
type QuestionRow = typeof practiceTestQuestions.$inferSelect;
type SolvedQuestionRow = typeof practiceTestSolvedQuestions.$inferSelect;
type AttemptRow = typeof practiceTestAttempts.$inferSelect;

export const formatAdminTest = (
  test: TestRow,
  sections: SectionRow[],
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
  year: test.year,
  chapter: test.chapter,
  xpReward: test.xpReward,
  badgeLabel: test.badgeLabel,
  isHighlighted: test.isHighlighted,
  instructions: test.instructions,
  status: test.status,
  displayOrder: test.displayOrder,
  publishedAt: test.publishedAt,
  createdAt: test.createdAt,
  updatedAt: test.updatedAt,
  deletedAt: test.deletedAt,
  sections: sections.map((section) => ({
    id: section.id,
    name: section.name,
    displayOrder: section.displayOrder,
    questionsCount: sectionCounts.get(section.id) ?? 0,
  })),
});

export const formatAdminQuestion = (
  question: QuestionRow,
  sectionName: string
) => ({
  ...formatTestQuestion(question, sectionName),
  displayOrder: question.displayOrder,
  createdAt: question.createdAt,
  updatedAt: question.updatedAt,
});

export const formatAdminSolvedQuestion = (question: SolvedQuestionRow) => ({
  ...formatSolvedQuestion(question),
  testId: question.testId,
  displayOrder: question.displayOrder,
});

export const formatAdminAttempt = (attempt: AttemptRow) => ({
  ...formatAttempt(attempt),
  userId: attempt.userId,
});
