import { z } from "zod";
import type { Grant } from "./oauth";

export type Context = {
  grant: Grant;
  operationId?: string;
  confirmation?: string;
  logo?: File;
  origin: string;
  userId: string;
  locale: "sk" | "en";
};
export type Tool = {
  name: string;
  description: string;
  schema: z.ZodObject;
  mode: "read" | "edit" | "review";
  run: (args: unknown, c: Context) => Promise<unknown>;
  review?: (args: unknown, c: Context) => Promise<unknown>;
  card?: boolean;
  attachment?: boolean;
};
type Options = { card?: boolean; attachment?: boolean };
export function tool<S extends z.ZodRawShape>(
  name: string,
  description: string,
  shape: S,
  mode: Tool["mode"],
  run: (args: z.infer<z.ZodObject<S>>, c: Context) => Promise<unknown>,
  options: Options & {
    review?: (args: z.infer<z.ZodObject<S>>, c: Context) => Promise<unknown>;
  } = {},
): Tool {
  const schema = z.strictObject(shape);
  return {
    name,
    description,
    mode,
    schema,
    card: options.card,
    attachment: options.attachment,
    run: (args, c) => run(schema.parse(args), c),
    review: options.review
      ? (args, c) => options.review!(schema.parse(args), c)
      : undefined,
  };
}
export class Problem extends Error {}
export function required<T>(
  value: T | null | undefined,
  message = "Unavailable, expired or no longer permitted.",
): T {
  if (value === undefined || value === null) throw new Problem(message);
  return value;
}
export function form(values: Record<string, unknown>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values))
    if (v != null) data.set(k, v instanceof File ? v : String(v));
  return data;
}
export const id = z.string().trim().min(1).max(128);
export const page = z.int().min(1).max(1000).default(1);
export const revision = z.int().nonnegative();
export const text = z.string().trim().min(1).max(2000);
export const address = z.object({
  street: id,
  city: id,
  zip: id,
  additional: z.string().optional(),
});
export const card = { card: true };
export function cleaned(input: unknown) {
  return JSON.parse(
    JSON.stringify(input, (key, v) =>
      [
        "s3Key",
        "share",
        "undo",
        "checkoutKey",
        "access",
        "secret",
        "privatePhone",
        "token",
        "metadataToken",
        "replyAddress",
        "owner",
        "detailsInternal",
        "uploadOrder",
      ].includes(key)
        ? undefined
        : v,
    ) ?? "null",
  );
}
