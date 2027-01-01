import { eq, sql } from "drizzle-orm";
import type getDb from "./index";
import { photographers, type User } from "./schema.ts";
import { assignedRoles } from "../lib/acl.ts";

// A nullable column keeps the rolling migration additive. Once an account
// has been saved, its ACL wins even if a legacy flag is still set.
export async function readRoles(
  db: ReturnType<typeof getDb>,
  user: Partial<Pick<User, "roles" | "role" | "id">>,
) {
  const legacy =
    user.roles == null && user.id
      ? await db.query.photographers.findFirst({
          columns: { enabled: true },
          where: eq(photographers.userId, user.id),
        })
      : null;
  return assignedRoles(user.roles, user.role, legacy?.enabled);
}

// Also enforce access on anonymous requests for a studio or an invitation.
export const activeStudio = sql`exists (
  select 1 from user u where u.id = ${photographers.userId}
  and u.emailVerified is not null
  and case when u.roles is null then ${photographers.enabled}
    else exists (select 1 from json_each(u.roles) where value='photographer') end
)`;
