import { eq, or } from "drizzle-orm"
import { auths, DBClient, users } from "../../../../databases/postgres/schema"


export const profileMeService = async (id: string) => {

    const [user] = await DBClient.select({
        id: users.id,
        nickName: users.nickName,
        referralCode: users.referralCode,
        status: users.status,
        createdAt: users.createdAt,
        auth: {
            id: auths.id,
            email: auths.email,
            isEmailVerified: auths.isEmailVerified,
            isPhoneVerified: auths.isPhoneVerified,
            lastLoginAt: auths.lastLoginAt
        }
    })
        .from(users)
        .leftJoin(auths, eq(auths.id, users.authId))
        .where(or(eq(users.id, id), eq(users.authId, id)))
        .limit(1)
    return user
}