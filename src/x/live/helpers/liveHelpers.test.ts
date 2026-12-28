import { describe, expect, test, beforeEach } from "bun:test";
import { AppHttpError } from "../../course/helpers";
import {
  classifyAttendanceStatus,
  computeSessionExpectedDurationSeconds,
  normalizePrivacyStatus,
  normalizeYouTubeVideoId,
  parseOptionalDateField,
  requiredCleanText,
} from "./index";
import { decryptLiveSecret, encryptLiveSecret } from "./encryption";
import {
  hashPlaybackToken,
  signLivePlaybackToken,
  signGoogleOAuthState,
  verifyGoogleOAuthState,
  verifyLivePlaybackToken,
} from "./playbackToken";
import {
  resetRateLimitBucketsForTests,
  enforceRateLimit,
} from "./rateLimit";
import {
  resolveQuizWindow,
  scoreQuizAnswer,
  summarizeQuizAttempts,
  type QuizWindowShape,
} from "./quiz";
import { parseIso8601DurationSeconds } from "./youtube";

const baseQuiz = (
  overrides: Partial<QuizWindowShape> = {}
): QuizWindowShape => ({
  status: "DRAFT",
  startsAt: null,
  endsAt: null,
  durationSeconds: null,
  activatedAt: null,
  endedAt: null,
  createdAt: new Date("2026-12-27T10:00:00.000Z"),
  ...overrides,
});

describe("live quiz window", () => {
  const createdAt = new Date("2026-12-27T10:00:00.000Z");

  test("draft quiz is never active", () => {
    const window = resolveQuizWindow(
      baseQuiz({ status: "DRAFT" }),
      new Date("2026-12-27T10:05:00.000Z")
    );
    expect(window.effectiveStatus).toBe("DRAFT");
    expect(window.isActive).toBeFalse();
  });

  test("scheduled quiz becomes active at startsAt and ended at endsAt", () => {
    const quiz = baseQuiz({
      status: "SCHEDULED",
      startsAt: new Date("2026-12-27T11:00:00.000Z"),
      endsAt: new Date("2026-12-27T11:30:00.000Z"),
    });
    expect(
      resolveQuizWindow(quiz, new Date("2026-12-27T10:59:59.000Z"))
        .effectiveStatus
    ).toBe("SCHEDULED");
    const active = resolveQuizWindow(
      quiz,
      new Date("2026-12-27T11:00:00.000Z")
    );
    expect(active.effectiveStatus).toBe("ACTIVE");
    expect(active.remainingSeconds).toBe(1800);
    expect(
      resolveQuizWindow(quiz, new Date("2026-12-27T11:30:00.000Z"))
        .effectiveStatus
    ).toBe("ENDED");
  });

  test("active quiz derives endAt from durationSeconds and forced activation", () => {
    const now = new Date("2026-12-27T12:00:00.000Z");
    const quiz = baseQuiz({
      status: "ACTIVE",
      createdAt,
      startsAt: new Date("2026-12-27T13:00:00.000Z"),
      durationSeconds: 120,
      activatedAt: now,
    });
    const window = resolveQuizWindow(quiz, now);
    expect(window.effectiveStatus).toBe("ACTIVE");
    expect(window.startAt?.toISOString()).toBe(now.toISOString());
    expect(window.endAt?.toISOString()).toBe(
      new Date(now.getTime() + 120_000).toISOString()
    );
    expect(window.remainingSeconds).toBe(120);
  });

  test("explicit ended/cancelled statuses and endedAt override timing", () => {
    expect(
      resolveQuizWindow(
        baseQuiz({
          status: "ACTIVE",
          endsAt: new Date("2026-12-27T23:00:00.000Z"),
          endedAt: new Date("2026-12-27T10:10:00.000Z"),
        }),
        new Date("2026-12-27T10:11:00.000Z")
      ).effectiveStatus
    ).toBe("ENDED");
    expect(
      resolveQuizWindow(baseQuiz({ status: "CANCELLED" }))
        .effectiveStatus
    ).toBe("CANCELLED");
  });

  test("scoring applies positive and negative marks", () => {
    const question = { correctIndex: 2, marks: 4, negativeMarks: 1 };
    expect(scoreQuizAnswer(question, 2)).toEqual({
      isCorrect: true,
      marksAwarded: 4,
    });
    expect(scoreQuizAnswer(question, 0)).toEqual({
      isCorrect: false,
      marksAwarded: -1,
    });
    expect(
      scoreQuizAnswer({ correctIndex: 1, marks: 2, negativeMarks: 0 }, 0)
    ).toEqual({ isCorrect: false, marksAwarded: 0 });
  });

  test("summary ignores attempts for unknown questions and handles skip", () => {
    const summary = summarizeQuizAttempts(
      [
        { id: "q1", marks: 2 },
        { id: "q2", marks: 3 },
        { id: "q3", marks: 5 },
      ],
      [
        {
          questionId: "q1",
          selectedOptionIndex: 1,
          isCorrect: true,
          marksAwarded: 2,
          timeTakenSec: 10,
        },
        {
          questionId: "q2",
          selectedOptionIndex: 0,
          isCorrect: false,
          marksAwarded: -1,
          timeTakenSec: 12,
        },
        {
          questionId: "unknown",
          selectedOptionIndex: 0,
          isCorrect: true,
          marksAwarded: 100,
          timeTakenSec: 1,
        },
      ]
    );
    expect(summary).toEqual({
      totalQuestions: 3,
      totalMarks: 10,
      answeredCount: 2,
      correctCount: 1,
      wrongCount: 1,
      skippedCount: 1,
      score: 1,
      percentage: 10,
    });
  });
});

describe("attendance helpers", () => {
  const baseSession = {
    status: "LIVE",
    startsAt: new Date("2026-12-27T10:00:00.000Z"),
    endsAt: new Date("2026-12-27T11:00:00.000Z"),
    actualStartedAt: new Date("2026-12-27T10:05:00.000Z"),
    actualEndedAt: null,
  };

  test("classifies attendance with minimum and ratio thresholds", () => {
    expect(classifyAttendanceStatus(0, 3600)).toBe("JOINED");
    expect(classifyAttendanceStatus(29, 60)).toBe("PARTIAL");
    expect(classifyAttendanceStatus(30, 60)).toBe("PARTIAL");
    expect(classifyAttendanceStatus(36, 60)).toBe("ATTENDED");
    expect(classifyAttendanceStatus(3600, 3600)).toBe("ATTENDED");
    expect(classifyAttendanceStatus(100, 3600)).toBe("PARTIAL");
    expect(classifyAttendanceStatus(2159, 3600)).toBe("PARTIAL");
    expect(classifyAttendanceStatus(2160, 3600)).toBe("ATTENDED");
  });

  test("expected duration uses server timestamps and clamps when live", () => {
    expect(
      computeSessionExpectedDurationSeconds(
        baseSession,
        new Date("2026-12-27T10:20:00.000Z")
      )
    ).toBe(15 * 60);
    expect(
      computeSessionExpectedDurationSeconds(
        {
          ...baseSession,
          status: "ENDED",
          actualEndedAt: new Date("2026-12-27T10:50:00.000Z"),
        },
        new Date("2026-12-27T12:00:00.000Z")
      )
    ).toBe(45 * 60);
    expect(
      computeSessionExpectedDurationSeconds(
        {
          ...baseSession,
          status: "SCHEDULED",
          actualStartedAt: null,
          startsAt: new Date("2026-12-27T10:00:00.000Z"),
          endsAt: new Date("2026-12-27T11:00:00.000Z"),
        },
        new Date("2026-12-27T09:00:00.000Z")
      )
    ).toBe(3600);
  });
});

describe("live token and secret security", () => {
  beforeEach(() => {
    process.env.LIVE_TOKEN_ENCRYPTION_KEY =
      "a".repeat(64);
  });

  test("encrypts tokens bound to the user id", () => {
    const encrypted = encryptLiveSecret("google-access-token", "user-1");
    expect(encrypted.startsWith("v1.")).toBeTrue();
    expect(encrypted).not.toContain("google-access-token");
    expect(decryptLiveSecret(encrypted, "user-1")).toBe("google-access-token");
    expect(() => decryptLiveSecret(encrypted, "user-2")).toThrow(
      AppHttpError
    );
    expect(() => decryptLiveSecret("v1.tampered.value", "user-1")).toThrow(
      AppHttpError
    );
  });

  test("signs and verifies playback token claims", async () => {
    const signed = await signLivePlaybackToken({
      userId: "user-1",
      playbackSessionId: "ps-1",
      enrollmentId: "en-1",
      kind: "session",
      sessionId: "session-1",
      recordingId: null,
    });
    const claims = await verifyLivePlaybackToken(signed.token);
    expect(claims).toEqual({
      userId: "user-1",
      playbackSessionId: "ps-1",
      enrollmentId: "en-1",
      kind: "session",
      sessionId: "session-1",
      recordingId: null,
    });
    expect(hashPlaybackToken(signed.token)).toHaveLength(64);
    expect(await verifyLivePlaybackToken(signed.token + "x")).toBeNull();
  });

  test("OAuth state is bound to user and actor type", async () => {
    const state = await signGoogleOAuthState({
      userId: "admin-1",
      actorType: "admin",
    });
    expect(
      await verifyGoogleOAuthState(state, {
        userId: "admin-1",
        actorType: "admin",
      })
    ).toBeTrue();
    expect(
      await verifyGoogleOAuthState(state, {
        userId: "admin-2",
        actorType: "admin",
      })
    ).toBeFalse();
    expect(
      await verifyGoogleOAuthState(state, {
        userId: "admin-1",
        actorType: "faculty",
      })
    ).toBeFalse();
  });
});

describe("rate limiting", () => {
  beforeEach(() => resetRateLimitBucketsForTests());

  test("blocks requests over the limit per scope and identifier", () => {
    expect(enforceRateLimit("scope-a", "user-1", 2, 60_000).remaining).toBe(1);
    expect(enforceRateLimit("scope-a", "user-1", 2, 60_000).remaining).toBe(0);
    expect(() =>
      enforceRateLimit("scope-a", "user-1", 2, 60_000)
    ).toThrow(AppHttpError);
    expect(enforceRateLimit("scope-a", "user-2", 2, 60_000).remaining).toBe(1);
    expect(enforceRateLimit("scope-b", "user-1", 2, 60_000).remaining).toBe(1);
  });
});

describe("live input validation and YouTube parsing", () => {
  test("validates privacy and YouTube ids", () => {
    expect(normalizePrivacyStatus("unlisted")).toBe("UNLISTED");
    expect(normalizePrivacyStatus(undefined)).toBeUndefined();
    expect(() => normalizePrivacyStatus("secret")).toThrow(AppHttpError);
    expect(normalizeYouTubeVideoId(" dQw4w9WgXcQ ")).toBe("dQw4w9WgXcQ");
    expect(() => normalizeYouTubeVideoId("bad id!")).toThrow(AppHttpError);
  });

  test("sanitizes required text and parses dates", () => {
    expect(requiredCleanText(" hello\u0000 world ", "title", 50)).toBe(
      "hello world"
    );
    expect(() => requiredCleanText("  ", "title", 50)).toThrow(AppHttpError);
    expect(requiredCleanText("a\nb", "question", 50)).toBe("a\nb");
    expect(requiredCleanText("a\nb", "title", 50, { allowNewlines: false })).toBe(
      "a b"
    );
    expect(
      parseOptionalDateField("2026-12-27T10:00:00.000Z", "startsAt")?.toISOString()
    ).toBe("2026-12-27T10:00:00.000Z");
    expect(parseOptionalDateField(null, "endsAt")).toBeNull();
    expect(() => parseOptionalDateField("not-a-date", "startsAt")).toThrow(
      AppHttpError
    );
  });

  test("parses ISO 8601 YouTube durations", () => {
    expect(parseIso8601DurationSeconds("PT1H2M3S")).toBe(3723);
    expect(parseIso8601DurationSeconds("P1DT2H")).toBe(93_600);
    expect(parseIso8601DurationSeconds("P")).toBe(0);
    expect(parseIso8601DurationSeconds(123)).toBe(0);
    expect(parseIso8601DurationSeconds("bad")).toBe(0);
  });
});
