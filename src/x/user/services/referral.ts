import { AppHttpError, resolveUserRecord } from "../../course/helpers";
import UserRepository from "../repositories";
import type { ReferralListQuery } from "../types/referral";

const MAX_PAGE = 10_000;
const MAX_LIST_LIMIT = 50;

const validatePagination = (page?: number, limit?: number) => {
  const resolvedPage = page ?? 1;
  const resolvedLimit = limit ?? 20;
  if (
    !Number.isInteger(resolvedPage) ||
    resolvedPage < 1 ||
    resolvedPage > MAX_PAGE
  ) {
    throw new AppHttpError(400, "Invalid page");
  }
  if (
    !Number.isInteger(resolvedLimit) ||
    resolvedLimit < 1 ||
    resolvedLimit > MAX_LIST_LIMIT
  ) {
    throw new AppHttpError(400, "Invalid limit");
  }
  return { page: resolvedPage, limit: resolvedLimit };
};

const maskEmail = (email: string | null | undefined): string | null => {
  if (!email) return null;
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return null;
  const visible = localPart.slice(0, Math.min(2, localPart.length));
  return `${visible}***@${domain}`;
};

export const listMyReferralsService = async (
  authId: string,
  query: ReferralListQuery
) => {
  const user = await resolveUserRecord(authId);
  const { page, limit } = validatePagination(query.page, query.limit);

  const { rows, total } = await UserRepository.listReferralsByReferrer(
    user.id,
    { page, limit }
  );
  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    referralCode: user.referralCode,
    totalReferrals: total,
    referrals: rows.map((row) => ({
      referralId: row.referralId,
      userId: row.userId,
      nickName: row.nickName ?? null,
      avatar: row.avatar ?? "",
      maskedEmail: maskEmail(row.email),
      isEmailVerified: Boolean(row.isEmailVerified),
      referredAt: row.referredAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
};
