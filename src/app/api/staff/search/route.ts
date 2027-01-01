import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { staffSearch } from "@/shop/staff-search";
import { inboxEnabled } from "@/shop/support-mail";

/** Names and emails stay out of addresses and logs, so this is a POST. */
export async function POST(request: Request) {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  const body = (await request.json().catch(() => null)) as {
    query?: unknown;
    locale?: unknown;
  } | null;
  if (typeof body?.query !== "string")
    return new Response(null, { status: 400 });
  return Response.json(
    await staffSearch(
      getDb().$client,
      body.query,
      body.locale === "en" ? "en" : "sk",
      inboxEnabled(),
    ),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
