import { sql } from "drizzle-orm";
import { photographers } from "./schema.ts";
import { studioOwner } from "./permissions.ts";

// Enforce owner access on anonymous requests for a studio or an invitation.
export const activeStudio = sql`exists (
  select 1 from user owner where owner.id = ${photographers.userId}
  and ${sql.raw(studioOwner)}
)`;
