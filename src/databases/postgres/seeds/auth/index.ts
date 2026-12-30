import { eq, and } from "drizzle-orm"
import { auths, DBClient, users } from "../../schema"
import { generateReferralCode, hashPassword } from "../../../../libs"

import UserRepository from "../../../../x/user/repositories"


export const super_admin = async () => {
    console.log("Super Admin seed file")

    const superAdminEmail = process.env.SUPER_ADMIN_EMAIL
    if (!superAdminEmail) {
        console.log("Super Admin email not set in environment variables")
        return
    }
    const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD
    const [existingSuperAdmin] = await DBClient.select().from(auths).where(and(eq(auths.email, superAdminEmail))).limit(1)

    if (!superAdminPassword && !existingSuperAdmin) {
        console.log("Super Admin password not set in environment variables")
        return
    }
    if (existingSuperAdmin) {
        if (existingSuperAdmin.role !== "SUPER_ADMIN") {
            await DBClient.update(auths)
                .set({
                    role: "SUPER_ADMIN",
                    updatedAt: new Date(),
                })
                .where(eq(auths.id, existingSuperAdmin.id));
            console.log("Super Admin role updated for existing auth");
        } else {
            console.log("Super Admin already exists with role");
        }

        const [existingUser] = await DBClient
            .select()
            .from(users)
            .where(eq(users.authId, existingSuperAdmin.id))
            .limit(1);

        if (existingUser) {
            console.log("Super Admin User already exists");
            return;
        }

        await UserRepository.create({
            authId: existingSuperAdmin.id,
            referralCode: generateReferralCode(existingSuperAdmin.id),
            nickName: 'gurukulcc',
            marketingConsent: true,
            acceptedTermsAt: new Date(),
            acceptedPrivacyAt: new Date()
        })
        console.log("Super Admin User created for existing auth");
        return;
    }
    const [newSuperAdminAuth] = await DBClient.insert(auths).values({
        email: superAdminEmail,
        isEmailVerified: true,
        role: "SUPER_ADMIN",
        password: await hashPassword(superAdminPassword as string),
        consentAt: new Date()
    }).returning()
    console.log("Super Admin Auth created:")

    await UserRepository.create({
        authId: newSuperAdminAuth.id,
        referralCode: generateReferralCode(newSuperAdminAuth.id),
        nickName: 'gurukulcc',
        marketingConsent: true,
        acceptedTermsAt: new Date(),
        acceptedPrivacyAt: new Date()
    })
    console.log("Super Admin User created:")
}


/// Run seeding if this file is executed directly
if (require.main === module) {
    super_admin()
        .catch((err) => {
            console.error("Error seeding admin user:", err)
        })
        .finally(() => {
            console.log(" seed file finished");
            process.exit(0);
        })
}