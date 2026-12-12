import { eq } from "drizzle-orm";
import { auths, DBClient } from "../../../databases/postgres/schema";
import { hashPassword, verifyPassword } from "../../../libs";



export const changePasswordService = async (authId: string, oldPassword: string, newPassword: string) => {
    const [data] = await DBClient
        .select()
        .from(auths)
        .where(eq(auths.id, authId))
        .limit(1)

    if (!data || !data.password) {
        throw new Error("No User found");
    }

    const isPasswordValid = await verifyPassword(oldPassword, data.password);
    if (!isPasswordValid) {
        throw new Error("Old password is incorrect");
    }

    const isNewPasswordSame = await verifyPassword(newPassword, data.password);
    if (isNewPasswordSame) {
        throw new Error("New password is same as old password");
    }

    const hashedPassword = await hashPassword(newPassword);

    const [auth] = await DBClient
        .update(auths)
        .set({
            password: hashedPassword,
        })
        .where(eq(auths.id, authId))
        .returning({
            id: auths.id,
        });

    if (!auth) {
        throw new Error("Failed to update password");
    }

    return {
        message: "Password changed successfully",
    };
}