import { getCloudflareContext } from "@opennextjs/cloudflare";
import { flush } from "@/shop/mail";

// Only a direct in-process call from scheduled() has this function binding.
// A network request cannot supply one via headers, cookies or the request body.
export async function POST() {
  const { env } = getCloudflareContext();
  if (
    typeof env.recoverOrderMail !== "function" ||
    process.env.PIXEA_ENVIRONMENT !== "production"
  )
    return new Response(null, { status: 404 });
  const messages = env.recoverOrderMail();
  await Promise.all(messages.map((message) => flush(message.orderId, message)));
  return new Response(null, { status: 204 });
}
