"use server";

import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { writeNote, type Subject } from "./staff-note";

const id = z.string().min(1).max(100);
const input = z.object({
  subject: z.union([
    z.strictObject({ order: id }),
    z.strictObject({ user: id }),
  ]),
  body: z.string().max(4000),
  seen: z.int().min(0),
});

/** Returns the version just saved, or nothing when somebody was faster. */
export async function saveNote(subject: Subject, body: string, seen: number) {
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id) return;
  const parsed = input.safeParse({ subject, body, seen });
  if (!parsed.success) return;
  return writeNote(
    getDb().$client,
    parsed.data.subject,
    parsed.data.body.trim(),
    parsed.data.seen,
    user.id,
  );
}
