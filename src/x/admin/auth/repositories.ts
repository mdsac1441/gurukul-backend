import { and, eq, isNull } from "drizzle-orm";
import {
  auths,
  DBClient,
  users,
} from "../../../databases/postgres/schema";

export interface AdminAuthRecord {
  auth: typeof auths.$inferSelect;
  user: typeof users.$inferSelect;
}

export default class AdminAuthRepository {
  static async findAdminByEmail(email: string): Promise<AdminAuthRecord | null> {
    const [row] = await DBClient.select({
      auth: auths,
      user: users,
    })
      .from(auths)
      .innerJoin(users, eq(users.authId, auths.id))
      .where(
        and(
          eq(auths.email, email),
          isNull(auths.deletedAt),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    return row ?? null;
  }

  static async findAdminByAuthId(
    authId: string
  ): Promise<AdminAuthRecord | null> {
    const [row] = await DBClient.select({
      auth: auths,
      user: users,
    })
      .from(auths)
      .innerJoin(users, eq(users.authId, auths.id))
      .where(
        and(
          eq(auths.id, authId),
          isNull(auths.deletedAt),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    return row ?? null;
  }

  static async findAdminByUserAndAuthId(
    userId: string,
    authId: string
  ): Promise<AdminAuthRecord | null> {
    const [row] = await DBClient.select({
      auth: auths,
      user: users,
    })
      .from(auths)
      .innerJoin(users, eq(users.authId, auths.id))
      .where(
        and(
          eq(auths.id, authId),
          eq(users.id, userId),
          isNull(auths.deletedAt),
          isNull(users.deletedAt)
        )
      )
      .limit(1);

    return row ?? null;
  }

  static async updatePassword(authId: string, hashedPassword: string) {
    const now = new Date();
    const [updated] = await DBClient.update(auths)
      .set({
        password: hashedPassword,
        passwordChangedAt: now,
        updatedAt: now,
      })
      .where(and(eq(auths.id, authId), isNull(auths.deletedAt)))
      .returning({ id: auths.id });

    return updated ?? null;
  }
}
