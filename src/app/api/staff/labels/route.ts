import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { findParcels } from "@/shop/dispatch-queue";
import { packetLabels } from "@/shop/packeta";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

/** Packeta labels of chosen orders in one PDF. */
export async function GET(request: Request) {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404, headers });
  const query = new URL(request.url).searchParams;
  const sk = query.get("locale") === "sk";
  const ids = [...new Set(query.getAll("order"))].slice(0, 100);
  const parcels = await findParcels(getDb().$client, ids);
  const barcodes = parcels.flatMap(({ packet }) => packet?.barcode ?? []);
  if (!barcodes.length || barcodes.length !== ids.length)
    return new Response(null, { status: 404, headers });
  const fail = () =>
    new Response(
      sk
        ? "Packeta štítky teraz neposlala. Skúste to znova alebo ich vytlačte priamo v Packete."
        : "Packeta did not return the labels. Try again or print them in Packeta.",
      {
        status: 502,
        headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" },
      },
    );
  const password = process.env.PACKETA_API_PASSWORD;
  if (!password) return fail();
  try {
    return new Response(await packetLabels(barcodes, password), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="Packeta.pdf"',
      },
    });
  } catch {
    console.warn("Packeta labels unavailable");
    return fail();
  }
}
