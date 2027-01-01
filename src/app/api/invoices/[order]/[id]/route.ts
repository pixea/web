import { can } from "@/lib/acl";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { auth } from "@/auth";
import getDb from "@/db";
import { accountOrder } from "@/shop/orders";
import { documentById } from "@/shop/invoices/ledger";
import { renderInvoice } from "@/shop/invoices/pdf";

const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ order: string; id: string }> },
) {
  const { order, id } = await params;
  const user = (await auth())?.user;
  const missing = () => new Response(null, { status: 404, headers });
  if (
    !user?.id ||
    (!can(user, "backOffice") && !(await accountOrder(order, user)))
  )
    return missing();
  const doc = await documentById(getDb().$client, order, id);
  const print = new URL(request.url).searchParams.get("print") === "1";
  if (!doc || (print && (!can(user, "backOffice") || doc.kind !== "supply")))
    return missing();
  const { env } = getCloudflareContext();
  try {
    const bytes = await renderInvoice(
      doc,
      async (path) => {
        const response = await env.ASSETS.fetch("https://assets.local" + path);
        if (!response.ok) throw Error("Missing invoice assets");
        return new Uint8Array(await response.arrayBuffer());
      },
      process.env.PIXEA_INVOICE_SAMPLE === "1",
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition":
          (print ? "inline" : "attachment") +
          '; filename="' +
          doc.number +
          '.pdf"',
      },
    });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
