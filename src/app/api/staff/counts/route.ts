import { can } from "@/lib/acl";
import { auth } from "@/auth";
import { staffCounts } from "@/shop/staff-counts";

export async function GET() {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  return Response.json(await staffCounts(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
