import { can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { products } from "@/db/schema";
import { productSchema } from "@/db/validation";
import { error, success } from "@/lib/utils";
import {
  generateText,
  GenerateTextResult,
  jsonSchema,
  JSONSchema7,
  Output,
  ToolSet,
} from "ai";
import { google } from "@ai-sdk/google";
import { and, eq } from "drizzle-orm";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { rulesSchema, validRules } from "@/shop/materials";
import { arrange } from "./order";
import { blocking, productGaps, type Gap } from "./prices";
import { parseProduct } from "./validation";
import { keepVersion, versionValue } from "./versions";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";

export const saveProduct = async (_prevState: unknown, formData: FormData) => {
  const session = await auth();
  if (!can(session?.user, "backOffice")) return error("forbidden");

  const locale = (await getLocale()) as Locales;
  const id = formData.get("id");
  const values = formData.get("values");
  const updated = formData.get("updated");
  if (typeof id !== "string" || typeof values !== "string")
    return error("invalid");
  const result = parseProduct(values);
  if (!result.ok) return error(result.issue);
  let input: unknown;
  try {
    input = JSON.parse(String(formData.get("materialRules")));
  } catch {
    return error("invalidMaterial");
  }
  const parsed = rulesSchema.safeParse(input);
  if (!parsed.success || !validRules(result.product, parsed.data))
    return error("invalidMaterial");
  const materialRules = parsed.data.length ? parsed.data : null;

  try {
    const db = getDb();
    if (id) {
      if (typeof updated !== "string") return error("stale");
      const { size, configuration } = result.product;
      const changes =
        formData.get("settingsOnly") === "true"
          ? { size, configuration }
          : result.product;
      const before = await db.query.products.findFirst({
        where: and(eq(products.id, id), eq(products.updated, updated)),
      });
      if (!before) return error("stale");
      const save = db
        .update(products)
        .set({ ...changes, materialRules })
        .where(and(eq(products.id, id), eq(products.updated, updated)))
        .toSQL();
      const [, saved] = await db.$client.batch([
        keepVersion(db.$client, before, session!.user.id!),
        db.$client.prepare(save.sql).bind(...save.params),
      ]);
      if (!saved.meta.changes) return error("stale");
      revalidatePath("/[locale]", "layout");
      return success();
    }
    const [product] = await db
      .insert(products)
      .values(result.product)
      .returning({ id: products.id });
    return {
      ...success(),
      id: product.id,
      url: getPathname({
        locale,
        href: { pathname: "/products/[id]", params: { id: product.id } },
      }),
    };
  } catch {
    return error("saveFailed");
  }
};

export type GenerateProductDraftState = {
  result?: "success" | "error";
  message?: string;
  values?: string;
  issues?: string[];
};

const DEFAULT_GENERATE_PRODUCT_STATE: GenerateProductDraftState = {};
const DEFAULT_MODEL = "gemini-2.5-flash";

const productModelSchema = jsonSchema(
  productSchema.toJSONSchema() as JSONSchema7,
);
const MAX_GENERATION_ATTEMPTS = 2;

export const generateProductDraftAction = async (
  _prevState: GenerateProductDraftState = DEFAULT_GENERATE_PRODUCT_STATE,
  formData: FormData,
): Promise<GenerateProductDraftState> => {
  void _prevState;

  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    return { result: "error", message: "forbidden" } as const;
  }

  const prompt = (formData.get("prompt") as string | null)?.trim();
  const mode = formData.get("mode") === "update" ? "update" : "create";
  const currentValues = (formData.get("currentValues") as string | null) || "";

  if (!prompt) {
    return { result: "error", message: "Prompt is required." };
  }

  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    return {
      result: "error",
      message:
        "Missing GOOGLE_GENERATIVE_AI_API_KEY. Configure it in your environment.",
    };
  }

  let baseProduct: unknown = {};
  if (mode === "update" && currentValues.trim()) {
    try {
      baseProduct = JSON.parse(currentValues);
    } catch {
      return {
        result: "error",
        message: "Current product JSON is invalid. Fix it before AI update.",
      };
    }
  }

  try {
    const basePromptPayload = {
      mode,
      request: prompt,
      existingProduct: mode === "update" ? baseProduct : undefined,
    };

    const systemPrompt = `You are an assistant that writes valid JSON for a print product catalog.
Return only data that matches the provided schema.
If mode is "update", keep existing values unless user explicitly asks to change them.
Use safe defaults when needed:
- status: "draft"
- include at least one size option
- every size option dimensions must be a tuple with exactly two numbers: [width, height]
- keep configuration as an array (can be empty)
- include files.piecePerFile
- include translated fields (sk, en) for slug, name, description`;

    let lastIssues: string[] = [];
    let previousFailedJson: string | undefined = undefined;

    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt++) {
      const response: GenerateTextResult<
        ToolSet,
        Output.Output<unknown, unknown, never>
      > = await generateText({
        model: google(process.env.GOOGLE_GENERATIVE_AI_MODEL || DEFAULT_MODEL),
        output: Output.object({ schema: productModelSchema }),
        providerOptions: {
          google: { structuredOutputs: true },
        },
        system: systemPrompt,
        prompt:
          attempt === 1 && !previousFailedJson
            ? JSON.stringify(basePromptPayload, null, 2)
            : JSON.stringify(
                {
                  ...basePromptPayload,
                  correctionRequest:
                    "The previous attempt produced invalid JSON. Fix it so it validates against the schema. Return a full corrected object.",
                  previousFailedJson,
                  validationIssues: lastIssues,
                },
                null,
                2,
              ),
        temperature: 0,
      });

      const parsed = productSchema.safeParse(response.output);

      if (parsed.success) {
        return {
          result: "success",
          values: JSON.stringify(parsed.data, null, 2),
        };
      }

      lastIssues = parsed.error.issues.map(
        (issue) => `${issue.path.join(".")}: ${issue.message}`,
      );
      previousFailedJson = JSON.stringify(response.output);
    }

    return {
      result: "error",
      message: "AI response did not match the product schema.",
      issues: lastIssues,
    };
  } catch (err) {
    console.error(err);

    return {
      result: "error",
      message: "Unable to generate product draft right now.",
    };
  }
};

export const deleteProductAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const session = await auth();
  if (!can(session?.user, "backOffice")) {
    return { result: "error", message: "forbidden" } as const;
  }

  const id = formData.get("id") as string;

  try {
    await getDb().delete(products).where(eq(products.id, id));
  } catch (e) {
    return error("error", e);
  }

  revalidatePath("/[locale]", "layout");

  return success();
};

/** Saves the order customers see the products in. */
export async function arrangeProducts(ids: string[]) {
  if (!can((await auth())?.user, "backOffice")) return false;
  if (
    !Array.isArray(ids) ||
    ids.length > 500 ||
    ids.some((id) => typeof id !== "string") ||
    new Set(ids).size !== ids.length
  )
    return false;
  const saved = await arrange(getDb().$client, ids);
  revalidatePath("/[locale]", "layout");
  return saved;
}

/** Shows a product to customers or hides it. A product they could not order
 *  stays hidden, and what it lacks comes back. */
export async function showProduct(
  id: string,
  updated: string,
  visible: boolean,
): Promise<"saved" | "stale" | Gap[]> {
  if (
    !can((await auth())?.user, "backOffice") ||
    typeof id !== "string" ||
    typeof updated !== "string"
  )
    return "stale";
  const db = getDb();
  const product = await db.query.products.findFirst({
    where: and(eq(products.id, id), eq(products.updated, updated)),
  });
  if (!product) return "stale";
  if (visible) {
    const missing = blocking(productGaps(product));
    if (missing.length) return missing;
  }
  const saved = await db
    .update(products)
    .set({ status: visible ? "active" : "draft" })
    .where(and(eq(products.id, id), eq(products.updated, updated)))
    .returning({ id: products.id });
  revalidatePath("/[locale]", "layout");
  return saved.length ? "saved" : "stale";
}

/** Brings back an earlier version. Whether customers see it does not change,
 *  and the version it replaces stays in the history. */
export async function restoreProduct(
  id: string,
  version: number,
  updated: string,
) {
  if (
    !can((await auth())?.user, "backOffice") ||
    typeof id !== "string" ||
    typeof updated !== "string" ||
    !Number.isSafeInteger(version)
  )
    return false;
  const db = getDb();
  const [value, current] = await Promise.all([
    versionValue(db.$client, id, version),
    db.query.products.findFirst({
      where: eq(products.id, id),
      columns: { status: true },
    }),
  ]);
  if (!value || !current) return false;
  const { materialRules, image, ...rest } = value;
  const form = new FormData();
  form.set("id", id);
  form.set("updated", updated);
  form.set(
    "values",
    JSON.stringify({
      ...rest,
      image: image ?? undefined,
      status: current.status,
    }),
  );
  form.set("materialRules", JSON.stringify(materialRules ?? []));
  return (await saveProduct(undefined, form)).result === "success";
}
