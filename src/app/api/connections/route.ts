import { approvedBrowser } from "@/mcp/access";
import { guestInvitation, sharedGallery } from "@/studios/server";
import { rememberRecipient } from "@/studios/recipient";
import { getPathname } from "@/i18n/routing";
import { exchangeDraft, target } from "@/mcp/drafts";
import { word } from "@/shop/settings/fields";
import {
  buttons,
  consentPage,
  connectionsPage,
  page,
  escape,
  show,
  returnToClient,
} from "@/mcp/connection-view";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { guestCartId } from "@/db/cart";
import {
  allowed,
  authorization,
  betaGrantFilter,
  betaMember,
  db,
  enabled,
  identity,
  issue,
  json,
  principal,
  valid,
  type Grant,
} from "@/mcp/oauth";
import { caller } from "@/lib/request-actor";
import { resolveReview, verifyReview } from "@/mcp/reviews";
import { servers } from "@/mcp/identity";
import { activeUntil } from "@/mcp/lifetime";
import { registry } from "@/mcp/registry";
import { destination, putPhoto } from "@/mcp/upload";
import { Problem } from "@/mcp/tools";

async function handler(req: Request) {
  const url = new URL(req.url),
    q = url.searchParams;
  if (!enabled(url)) return new Response(null, { status: 404 });
  const live = process.env.PIXEA_ENVIRONMENT === "production";
  const language =
    (await cookies()).get("NEXT_LOCALE")?.value ??
    req.headers.get("accept-language") ??
    "en";
  const sk = /^sk(?:-|,|;|$)/i.test(language);
  const denied = () =>
    page(
      sk ? "Prístup nie je k dispozícii" : "Access unavailable",
      (live
        ? sk
          ? "Na prepojenie potrebujete pozvánku do súkromnej bety. "
          : "Production connections require an invitation. "
        : "") +
        (sk
          ? 'Prihláste sa do svojho overeného <a target="_blank" rel="noopener" href="/sk/auth">účtu Pixea</a>, vráťte sa sem a obnovte stránku. Pixea Studio vyžaduje rolu Fotograf a Pixea Admin rolu Admin.'
          : 'Sign in to your verified <a target="_blank" rel="noopener" href="/en/auth">Pixea account</a>, then return here and reload. Pixea Studio requires the Photographer role. Pixea Admin requires the Admin role.'),
      403,
      sk,
    );
  if (live && !(await approvedBrowser(req))) return denied();
  const post = req.method === "POST";
  if (post && req.headers.get("origin") !== url.origin) return denied();
  if (Number(req.headers.get("content-length")) > 33600000) return denied();
  const session = await auth();
  const user = session?.user;
  if (live && !(await betaMember(user))) return denied();
  const data = post ? await req.formData() : undefined;
  const decision = data?.get("decision");
  const verify = q.get("verify");
  if (q.has("verify") && (!verify || q.size !== 1)) return denied();
  if (
    post &&
    (verify
      ? decision !== "verified" && decision !== "absent"
      : decision !== "approve" && decision !== "deny")
  )
    return denied();
  const server = q.get("server");
  if (
    [
      "server",
      "verify",
      "review",
      "upload",
      "remove",
      "invite",
      "draft",
    ].filter((key) => q.has(key)).length > 1
  )
    return denied();
  let guest = live ? undefined : await guestCartId();
  if (!live && !user && !guest && server === "customer" && !post) {
    guest = crypto.randomUUID();
    (await cookies()).set("cartId", guest, {
      httpOnly: true,
      secure: url.protocol === "https:",
      sameSite: "lax",
      path: "/",
      maxAge: 31 * 86400,
    });
  }
  const who = principal(user, guest);
  if (!who) return denied();
  const account = escape(user?.email ?? "Guest cart in this browser");
  if (server) {
    if (!valid(server) || !(await allowed(server, user))) return denied();
    const a = authorization(url, server);
    if (!a)
      return page(
        "Invalid authorization request",
        "Check the callback URL and PKCE challenge.",
        400,
      );
    if (post) {
      const redirect = await issue(
        url,
        server,
        who,
        decision === "approve",
        session?.mfaMethod,
      );
      return redirect ? returnToClient(redirect, sk) : denied();
    }
    return consentPage(server, user?.email, a.callbackUri, sk);
  }
  const id = q.get("review"),
    upload = q.get("upload"),
    remove = q.get("remove"),
    invite = q.get("invite"),
    draft = q.get("draft");
  const d = db();
  const beta = betaGrantFilter(url.origin);
  if (draft === "apps" && !post) {
    const rows = await d
      .prepare(
        "SELECT id,server,callback,created,expires FROM mcpGrant WHERE server='customer' AND origin=? AND principal=? AND identity=? AND expires>? AND access IS NOT NULL" +
          beta +
          " ORDER BY created DESC",
      )
      .bind(url.origin, who.principal, who.identity, Date.now())
      .all<Pick<Grant, "id" | "server" | "callback" | "created" | "expires">>();
    return json(
      rows.results
        .filter((g) => activeUntil(g) > Date.now())
        .map(({ id, callback, created }) => ({
          id,
          app: new URL(callback).host,
          created,
        })),
    );
  }
  if (id || verify || upload || remove || invite || draft) {
    const grant = await d
      .prepare(
        "SELECT * FROM mcpGrant WHERE id=" +
          (id || verify ? "(SELECT grantId FROM mcpReview WHERE id=?)" : "?") +
          " AND principal=? AND identity=? AND origin=? AND expires>? AND access IS NOT NULL" +
          beta,
      )
      .bind(
        id || verify || upload || remove || invite || draft,
        who.principal,
        who.identity,
        url.origin,
        Date.now(),
      )
      .first<Grant>();
    if (!grant) return denied();
    if (remove) {
      if (!post || remove !== grant.id || decision !== "approve")
        return denied();
      await d.prepare("DELETE FROM mcpGrant WHERE id=?").bind(remove).run();
      return page(
        sk ? "Prepojenie bolo zrušené" : "Connection revoked",
        sk
          ? "Ak chcete aplikáciu znova používať, prepojte ju ešte raz."
          : "Reconnect in the client to use it again.",
        200,
        sk,
      );
    }
    const actor = await identity(grant);
    if (!actor) return denied();
    if (draft) {
      if (!post || grant.server !== "customer" || decision !== "approve")
        return denied();
      const dest = target.parse(JSON.parse(String(data?.get("target"))));
      const input = data?.has("value")
        ? JSON.parse(String(data.get("value")))
        : undefined;
      // Use the browser cart and invitation with their normal access checks.
      // Also check that this connection has the same gallery permission.
      if (
        dest.kind === "favourites" &&
        !(await caller.run(actor, () => sharedGallery(dest.galleryId)))
      )
        return denied();
      return json(await exchangeDraft(grant, dest, input));
    }
    if (invite) {
      if (grant.server !== "customer") return denied();
      if (!post)
        return page(
          "Open a gallery in this app",
          "<p>" +
            account +
            " · " +
            escape(new URL(grant.callback).host) +
            "</p><p>Paste a private Pixea invitation here. This lets the app view and print these photos. The private link stays in Pixea.</p>" +
            buttons(
              "Open gallery",
              '<p><label>Invitation link <input type="url" autocomplete="off" name="link"></label></p>',
            ),
        );
      if (decision !== "approve")
        return page("Cancelled", "No gallery was added.");
      const link = new URL(String(data?.get("link")));
      const locale = link.pathname.startsWith("/sk/") ? "sk" : "en";
      const match = /^#([a-f0-9-]{36})\.([\w-]{43})$/.exec(link.hash);
      if (
        !match ||
        link.username ||
        link.password ||
        link.origin !== url.origin ||
        link.pathname !== getPathname({ locale, href: "/gallery" })
      )
        return denied();
      const [, galleryId, key] = match;
      const current = await sharedGallery(galleryId, key);
      if (!current?.gallery.share) return denied();
      if (user?.verified && user.id) {
        if (user.id === current.owner.userId) return denied();
        await rememberRecipient(
          galleryId,
          user.id,
          current.gallery.share,
          locale,
        );
      } else if (actor.guestConnection) {
        await d
          .prepare(
            "INSERT INTO mcpDraft (grantId,topic,payload,expires) VALUES (?,?,?,?) ON CONFLICT(grantId,topic) DO UPDATE SET payload=excluded.payload,expires=excluded.expires",
          )
          .bind(
            grant.id,
            "invitation:" + galleryId,
            guestInvitation(grant.id, current.gallery),
            grant.expires,
          )
          .run();
      } else return denied();
      (await cookies()).set("gallery-" + galleryId, key, {
        httpOnly: true,
        secure: url.protocol === "https:",
        sameSite: "lax",
        path: "/",
      });
      const galleryPath = getPathname({
        locale,
        href: { pathname: "/gallery/[id]", params: { id: galleryId } },
      });
      return page(
        "Gallery added",
        '<a href="' +
          escape(galleryPath) +
          '">Open ' +
          escape(current.gallery.title) +
          "</a><p>Refresh shared_galleries in the connected app.</p>",
      );
    }
    if (verify) {
      const result = await caller.run(actor, () =>
        verifyReview(verify, grant, decision?.toString()),
      );
      return page(
        "Verify an interrupted action",
        "<p>" +
          account +
          " · " +
          servers[grant.server].title +
          "</p>" +
          show(result) +
          ("name" in result
            ? '<p>Check the actual record in Pixea first. This only records what you saw. It will never run the action again. If uncertain, leave this open.</p><form method="post"><button name="decision" value="verified">I verified it was applied</button><button name="decision" value="absent">I verified it was not applied</button></form>'
            : ""),
      );
    }
    if (id) {
      const result = await caller.run(actor, () =>
        resolveReview(
          id,
          grant,
          registry[grant.server],
          decision?.toString(),
          data?.get("confirmation")?.toString(),
          data?.get("logo"),
        ),
      );
      const pickLogo =
        "name" in result &&
        result.name === "save_studio" &&
        !!(result.review as { pickLogo?: boolean }).pickLogo;
      const checkout = "name" in result && result.name === "checkout";
      return page(
        post ? "Review result" : "Review change",
        "<p>" +
          account +
          " · " +
          servers[grant.server].title +
          "</p>" +
          show(result) +
          (post
            ? ""
            : (checkout
                ? "<p>" +
                  (live
                    ? "This order is real and requires payment. "
                    : "Test order only. ") +
                  'By submitting you agree to the <a target="_blank" href="/en/terms">terms</a> and acknowledge the <a target="_blank" href="/en/privacy">privacy policy</a>.</p>'
                : "") +
              buttons(
                checkout
                  ? live
                    ? "Agree and place order with obligation to pay"
                    : "Agree and place test order"
                  : live
                    ? "Approve live change once"
                    : "Approve once",
                pickLogo
                  ? '<p><label>Choose a logo up to 500 kB <input type="file" name="logo" accept="image/png,image/jpeg"></label></p>'
                  : "name" in result && result.name === "save_shop_details"
                    ? "<p><label>Type <strong>" +
                      escape(word) +
                      '</strong> to confirm the shop details <input name="confirmation" autocomplete="off"></label></p>'
                    : "",
                pickLogo,
              )),
      );
    }
    const dest = destination.parse(Object.fromEntries(q));
    if (grant.server !== (dest.kind === "gallery" ? "studio" : "customer"))
      return denied();
    if (!post)
      return page(
        "Upload an original",
        account +
          show(dest) +
          '<form method="post" enctype="multipart/form-data"><input multiple required type="file" name="original" accept="image/*"><button name="decision" value="approve">Upload photo</button></form><small>' +
          (dest.kind === "gallery"
            ? "Up to 20 MB per photo."
            : "Use the full print editor for large files.") +
          " Maximum 32 MiB per submission.</small>",
      );
    const files = data?.getAll("original") ?? [];
    if (
      files.reduce((size, f) => size + (f instanceof File ? f.size : 0), 0) >
        33554432 ||
      (dest.kind === "gallery" && dest.pendingId && files.length !== 1)
    )
      return denied();
    const original = files[0];
    if (!(original instanceof File) || decision !== "approve") return denied();
    const result = await caller.run(actor, async () => {
      const rows = [];
      for (const file of files) {
        if (!(file instanceof File)) throw new Problem("Invalid file");
        try {
          rows.push(await putPhoto(dest, file));
        } catch {
          rows.push({
            file: file.name,
            error: "Upload failed. Check file size, type and destination.",
          });
        }
      }
      return rows;
    });
    return page(
      "Upload results",
      show(result) + '<a href="' + escape(url.href) + '">Add another</a>',
    );
  }
  if (post) return denied();
  const { results } = await d
    .prepare(
      "SELECT id,server,callback,created,expires FROM mcpGrant WHERE origin=? AND principal=? AND identity=? AND expires>? AND access IS NOT NULL" +
        beta,
    )
    .bind(url.origin, who.principal, who.identity, Date.now())
    .all<Grant>();
  return connectionsPage(
    account,
    results.filter((g) => valid(g.server) && activeUntil(g) > Date.now()),
    sk,
  );
}
async function handle(req: Request) {
  try {
    return await handler(req);
  } catch (e) {
    return page(
      "Request unavailable",
      e instanceof Problem
        ? escape(e.message)
        : "Refresh your data and try again.",
      400,
    );
  }
}
export { handle as GET, handle as POST };
