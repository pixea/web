import { photoInventory } from "@/studios/storage";

export async function GET(request: Request) {
  const page = await photoInventory(
    new URL(request.url).searchParams.get("cursor") ?? undefined,
  );
  return page
    ? Response.json(page, { headers: { "Cache-Control": "private, no-store" } })
    : new Response(null, { status: 404 });
}
