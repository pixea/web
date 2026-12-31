import { auth } from "@/auth";
import { staffCounts } from "@/shop/staff-counts";

export async function GET() {
  if ((await auth())?.user.role !== "admin")
    return new Response(null, { status: 404 });
  return Response.json(await staffCounts(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
