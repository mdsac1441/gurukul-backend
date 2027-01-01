import {
    auths,
    DBClient,
    userReferrals,
    users,
} from "../../../databases/postgres/schema/index";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";

export default class UserRepository {
    static async create(userData: any) {
        try {
            const [newUser] = await DBClient.insert(users).values(userData).returning();
            return newUser;
        } catch (error) {
            throw new Error("Failed to create user");
        }
    }

    static async readOne(id: string, authId?: string) {
        try {
            const query = DBClient
                .select()
                .from(users)
                .leftJoin(auths, eq(auths.id, users.authId)) /// Join auths on users.authId
                .where(
                    or(
                        eq(users.id, id),
                        eq(auths.id, authId || '') /// Search by auth ID directly
                    )
                )
                .limit(1);

            const [result] = await query;
            return result || null;
        } catch (error) {
            throw new Error("Failed to fetch user");
        }
    }

    static async readOneByReferralCode(referralCode: string) {
        const [result] = await DBClient
            .select({
                id: users.id,
                status: users.status,
            })
            .from(users)
            .where(
                and(
                    eq(users.referralCode, referralCode),
                    isNull(users.deletedAt)
                )
            )
            .limit(1);
        return result || null;
    }

    static async createReferral(input: {
        referrerId: string;
        referredUserId: string;
    }) {
        try {
            const [referral] = await DBClient
                .insert(userReferrals)
                .values(input)
                .onConflictDoNothing({ target: userReferrals.referredUserId })
                .returning();
            return referral ?? null;
        } catch (error) {
            throw new Error("Failed to create referral");
        }
    }

    static async listReferralsByReferrer(
        referrerId: string,
        filter: { page: number; limit: number }
    ) {
        const whereClause = and(
            eq(userReferrals.referrerId, referrerId),
            isNull(userReferrals.deletedAt),
            isNull(users.deletedAt)
        );
        const offset = (filter.page - 1) * filter.limit;

        const [rows, [{ count }]] = await Promise.all([
            DBClient
                .select({
                    referralId: userReferrals.id,
                    referredAt: userReferrals.referredAt,
                    userId: users.id,
                    nickName: users.nickName,
                    avatar: users.avatar,
                    email: auths.email,
                    isEmailVerified: auths.isEmailVerified,
                })
                .from(userReferrals)
                .innerJoin(users, eq(users.id, userReferrals.referredUserId))
                .leftJoin(auths, eq(auths.id, users.authId))
                .where(whereClause)
                .orderBy(
                    desc(userReferrals.referredAt),
                    desc(userReferrals.createdAt)
                )
                .limit(filter.limit)
                .offset(offset),
            DBClient
                .select({ count: sql<number>`count(*)::int` })
                .from(userReferrals)
                .innerJoin(users, eq(users.id, userReferrals.referredUserId))
                .where(whereClause),
        ]);

        return { rows, total: count ?? 0 };
    }

    static async updateProfilePicture(userId: string, data: { avatar: string }) {
        try {
            const [newUser] = await DBClient.update(users).set({
                avatar: data.avatar
            }).where(eq(users.id, userId)).returning();
            return newUser;
        } catch (error) {
            throw new Error("Failed to update user profile picture");
        }
    }
}
