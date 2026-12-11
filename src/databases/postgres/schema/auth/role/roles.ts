import { boolean, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import timestamps from "../../common";


export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  label: text("label").notNull(),
  description: text("description"),
  isSystemRole: boolean("is_system_role").default(false),
  hierarchyLevel: integer("hierarchy_level").default(0),
  isDeleted: boolean("is_deleted").default(false), /// Soft delete
  ...timestamps
}, (table) => [
  index("roles_hierarchy_idx").on(table.hierarchyLevel),
])