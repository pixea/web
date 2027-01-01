import { publicStudio, photographer } from "@/studios/server";
import { getPhotos } from "@/utils/s3";

export async function GET(request: Request) {
  const studio = new URL(request.url).searchParams.has("mine")
    ? await photographer()
    : await publicStudio();
  const logo = studio?.logo && (await getPhotos().get(studio.logo));
  if (!logo) return new Response(null, { status: 404 });
  return new Response(logo.body, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "image/png",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
