"use server";

import { revalidatePath } from "next/cache";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { adminAccess, studioAccess } from "@/db/permissions";
import { studioUser } from "./server";
import { maximumRate } from "./rate-limit";

type State = "idle" | "saved" | "changed" | "invalid";
export async function saveStudioRate(_: State, data: FormData): Promise<State> {
  const actor = await studioUser();
  const owner = data.get("owner");
  const revision = data.get("revision") || null;
  if (
    !actor?.id ||
    !can(actor, "backOffice") ||
    typeof owner !== "string" ||
    (revision !== null && typeof revision !== "string")
  )
    return "invalid";
  const value = data.get("percent");
  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]?)$/.test(value) ||
    Number(value) > maximumRate
  )
    return "invalid";
  const db = getDb().$client;
  const allowed = `EXISTS (SELECT 1 FROM user WHERE id=? AND ${adminAccess}) AND EXISTS (SELECT 1 FROM photographer p WHERE p.userId=? AND ${studioAccess})`;
  const next = crypto.randomUUID();
  const result = await (
    value === "0"
      ? db
          .prepare(
            `DELETE FROM studioRate WHERE photographerId=? AND revision=? AND ${allowed}`,
          )
          .bind(owner, revision, actor.id, owner)
      : db
          .prepare(
            `INSERT INTO studioRate(photographerId,percent,revision,changedBy,changedAt)
       SELECT ?,?,?,?,? WHERE ${allowed} AND (SELECT revision FROM studioRate WHERE photographerId=?) IS ?
       ON CONFLICT(photographerId) DO UPDATE SET percent=excluded.percent,revision=excluded.revision,changedBy=excluded.changedBy,changedAt=excluded.changedAt`,
          )
          .bind(
            owner,
            Number(value),
            next,
            actor.id,
            Date.now(),
            actor.id,
            owner,
            owner,
            revision,
          )
  ).run();
  if (result.meta.changes !== 1) return "changed";
  revalidatePath("/[locale]/users/[id]", "page");
  return "saved";
}

export async function chooseStudioMode(
  _: State,
  data: FormData,
): Promise<State> {
  const actor = await studioUser();
  const mode = data.get("mode");
  const revision = data.get("revision");
  if (
    !actor?.id ||
    !can(actor, "manageGalleries") ||
    (mode !== "margin" && mode !== "client") ||
    typeof revision !== "string"
  )
    return "invalid";
  const result = await getDb()
    .$client.prepare(
      `UPDATE studioRate SET mode=?,revision=?,changedBy=?,changedAt=?
  WHERE photographerId=? AND revision=? AND EXISTS (SELECT 1 FROM photographer p WHERE p.userId=studioRate.photographerId AND ${studioAccess})`,
    )
    .bind(mode, crypto.randomUUID(), actor.id, Date.now(), actor.id, revision)
    .run();
  if (result.meta.changes !== 1) return "changed";
  revalidatePath("/[locale]/gallery/manage", "page");
  return "saved";
}
