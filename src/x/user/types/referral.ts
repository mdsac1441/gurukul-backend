import { Elysia, t } from "elysia";

export const referralListQuerySchema = t.Object({
  page: t.Optional(t.Integer({ minimum: 1, maximum: 10_000 })),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 50 })),
});

export type ReferralListQuery = typeof referralListQuerySchema.static;

export const referralModelType = new Elysia().model({
  "user.referral.list.query": referralListQuerySchema,
});
