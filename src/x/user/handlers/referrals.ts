import Elysia from "elysia";
import { loadConfig } from "../../../libs";
import { authMiddleware } from "../../../middlewares/authMiddleware";
import { listMyReferralsService } from "../services";
import {
  referralModelType,
  type ReferralListQuery,
} from "../types/referral";

const config = await loadConfig("user");
const tag = !config.service.enabled ? "User Module" : "User";

export const referrals = new Elysia()
  .use(referralModelType)
  .use(authMiddleware)
  .get(
    "/referrals",
    async ({ query, user, set }) => {
      const data = await listMyReferralsService(
        user as string,
        query as ReferralListQuery
      );
      set.status = 200;
      return {
        success: true,
        code: 200,
        msg: "Referrals retrieved successfully",
        data,
      };
    },
    {
      query: "user.referral.list.query",
      detail: {
        tags: [tag],
        summary: "List my referrals",
        description:
          "Returns the authenticated user's referral code, total referred signups, and paginated referral history (newest first). Referral history includes masked email and email verification state of each referred user.",
      },
    }
  );
