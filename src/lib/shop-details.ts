import { z } from "zod";
import file from "../../content/shop.json" with { type: "json" };

/** The shop's contact and company details. Admins change them on the shop
 *  details page. content/shop.json holds the values used until they do.
 *  Everything that shows or prints these details reads them from here. */

// Safe in emails, invoices and the Markdown of our legal texts.
const line = (max: number) =>
  z
    .string()
    .trim()
    .normalize()
    .min(1)
    .max(max)
    .regex(/^[\x20-\x7e\u00a0-\u024f–—’„“№]+$/u)
    .regex(/^[^<>[\]*_`{}|\\]+$/);

const zip = z
  .string()
  .transform((value) => value.replace(/\s/g, ""))
  .pipe(z.string().regex(/^\d{5}$/))
  .transform((value) => value.slice(0, 3) + " " + value.slice(3));

/** The last digit of a Slovak IČO checks the others, which catches typos. */
function validCompanyId(value: string) {
  if (!/^\d{8}$/.test(value)) return false;
  const sum = [...value.slice(0, 7)].reduce(
    (total, digit, i) => total + Number(digit) * (8 - i),
    0,
  );
  return (11 - (sum % 11)) % 10 === Number(value[7]);
}

const phone = z
  .string()
  .transform((value) => value.replace(/[\s()/-]/g, "").replace(/^00/, "+"))
  .transform((value) => value.replace(/^0(?=\d{9}$)/, "+421"))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/))
  .transform((value) =>
    value.replace(/^\+421(\d{3})(\d{3})(\d{3})$/, "+421 $1 $2 $3"),
  );

export const shopDetails = z.object({
  email: z
    .string()
    .trim()
    .max(254)
    .regex(/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i),
  phone,
  shop: z.object({ street: line(100), zip, city: line(60) }),
  seller: z.object({
    name: line(100),
    street: line(100),
    zip,
    city: line(60),
    country: z.literal("SK"),
    companyId: z.string().trim().refine(validCompanyId),
    taxId: z
      .string()
      .trim()
      .regex(/^\d{10}$/),
    vatId: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^SK\d{10}$/),
    register: line(160),
  }),
  registerUrl: z
    .string()
    .trim()
    .max(300)
    .regex(/^(https:\/\/[a-z0-9.-]+\/[^\s<>"']*)?$/i),
});

export type ShopDetails = z.output<typeof shopDetails>;
export type Seller = ShopDetails["seller"];

export const defaults = shopDetails.parse(file);

/** Invoice numbers belong to the company that issued them. */
export const locked = ["companyId", "taxId", "vatId"] as const;

const missing = (error: unknown) =>
  /no such table/i.test(
    String(error) + String((error as { cause?: unknown })?.cause ?? ""),
  );

export type Version = {
  id: number;
  details: ShopDetails;
  changedAt: number;
  changedBy: string | null;
};

/** Every saved version, the newest first. Nothing at all means the database
 *  isn't ready to save details yet. */
export async function history(
  db: D1Database,
  limit = 1000,
): Promise<Version[] | undefined> {
  try {
    const { results } = await db
      .prepare(
        `SELECT s.id, s.details, s.changedAt, coalesce(u.name, u.email) changedBy
         FROM shopDetails s LEFT JOIN user u ON u.id=s.changedBy
         ORDER BY s.id DESC LIMIT ?`,
      )
      .bind(limit)
      .all<Omit<Version, "details"> & { details: string }>();
    return results.map((row) => ({
      ...row,
      details: { ...defaults, ...JSON.parse(row.details) },
    }));
  } catch (error) {
    // Never fall back to old details for any other reason.
    if (missing(error)) return;
    throw error;
  }
}

export async function loadShop(db: D1Database): Promise<ShopDetails> {
  return (await history(db, 1))?.[0]?.details ?? defaults;
}

/** Adds a version unless someone else saved one in the meantime. */
export async function saveShop(
  db: D1Database,
  details: ShopDetails,
  revision: number,
  user: string,
  now = Date.now(),
) {
  const current = await loadShop(db);
  const company = locked.some(
    (key) => current.seller[key] !== details.seller[key],
  );
  const { meta } = await db
    .prepare(
      `INSERT INTO shopDetails(details,changedBy,changedAt)
       SELECT ?,?,? WHERE coalesce((SELECT max(id) FROM shopDetails),0)=?
         AND (?=0 OR NOT EXISTS(SELECT 1 FROM invoice))`,
    )
    .bind(JSON.stringify(details), user, now, revision, Number(company))
    .run();
  return meta.changes === 1;
}

export const addressLine = ({
  street,
  zip,
  city,
}: {
  street: string;
  zip: string;
  city: string;
}) => `${street}, ${zip} ${city}`;

export function phoneLabel({ phone }: ShopDetails, locale: "en" | "sk") {
  const digits = phone.replaceAll(" ", "");
  return locale === "sk"
    ? digits.replace(/^\+421(9\d{2})(\d{3})(\d{3})$/, "0$1 $2 $3")
    : phone;
}

/** The email and phone as links. The order number becomes the subject. */
export function contactLinks(
  shop: ShopDetails,
  locale: "en" | "sk",
  order?: string,
) {
  const subject = order
    ? "?subject=" + encodeURIComponent("Pixea " + order)
    : "";
  return [
    { label: shop.email, href: "mailto:" + shop.email + subject },
    {
      label: phoneLabel(shop, locale),
      href: "tel:" + shop.phone.replaceAll(" ", ""),
    },
  ];
}

/** Puts the details into the {{names}} our legal texts use. */
export function fill(markdown: string, shop: ShopDetails, locale: "en" | "sk") {
  const values: Record<string, string> = {
    ...shop.seller,
    seat: addressLine(shop.seller),
    shop: addressLine(shop.shop),
    email: shop.email,
    phone: phoneLabel(shop, locale),
    tel: shop.phone.replaceAll(" ", ""),
  };
  return markdown.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = values[name];
    if (value === undefined) throw Error("Unknown detail " + name);
    return value;
  });
}
