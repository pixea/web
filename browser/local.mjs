import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions, Response } from "miniflare";

export async function startShop({
  catalog = true,
  checkout = false,
  drafts = checkout,
  pricingTests = false,
  preview = false,
  corrections = false,
  matchedBank = false,
  invoices = false,
  verteco,
  fio,
  rejectMail,
  attachment,
  studioSite,
  mcpAccessKeys,
  interpret,
  google,
  loseMailResponse,
  attentionHours,
  resendSecret,
  inbound,
  sent,
  points,
} = {}) {
  const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
  const worker = ".open-next/test-bundle/worker.js";
  const mail = [];
  const deliveries = new Map();
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      scriptPath: worker,
      ...(verteco && {
        script: `const RealDate = globalThis.Date;
          globalThis.Date = class extends RealDate {
            static now(){return RealDate.now()+${verteco.now - Date.now()}}
            static parse(value){return RealDate.parse(value)}
            static UTC(...args){return RealDate.UTC(...args)}
            constructor(...args){super(...(args.length?args:[globalThis.Date.now()]))}
          };
          ${readFileSync(worker, "utf8")}`,
      }),
      cf: false,
      host: "127.0.0.1",
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      assets: {
        directory: ".open-next/assets",
        binding: "ASSETS",
        routerConfig: { has_user_worker: true },
      },
      d1Databases: ["DB"],
      r2Buckets: ["PHOTOS"],
      images: { binding: "IMAGES" },
      ratelimits: Object.fromEntries(
        [
          ...config.ratelimits,
          ...(mcpAccessKeys
            ? [
                {
                  name: "TIMING_LIMIT",
                  namespace_id: "1003",
                  simple: { limit: 90, period: 60 },
                },
              ]
            : []),
        ]
          .filter(({ name }) => !preview || name === "ORDER_LIMIT")
          .map(({ name, ...config }) => [name, config]),
      ),
      bindings: {
        AUTH_TRUST_HOST: "true",
        ...(mcpAccessKeys && {
          PIXEA_MCP: "private",
          AUTH_URL: "https://pixea.sk",
        }),
        ...(google && { PIXEA_GOOGLE_CLIENT_ID: google.client }),
        ...(matchedBank && {
          PIXEA_IBAN: "SK5983300000000000000001",
          PIXEA_FIO_MODE: "match",
        }),
        ...(corrections && { PIXEA_CORRECTIONS: "1" }),
        AUTH_SECRET: randomBytes(32).toString("hex"),
        PIXEA_ENVIRONMENT: preview
          ? "preview"
          : pricingTests
            ? "test"
            : "production",
        AUTH_RESEND_KEY: "local-test",
        ...(invoices && { PIXEA_INVOICES: "1", PIXEA_INVOICE_SAMPLE: "1" }),
        ...(resendSecret && { PIXEA_RESEND_WEBHOOK_SECRET: resendSecret }),
        ...verteco?.settings,
        ...((sent || inbound) && {
          PIXEA_INBOUND_RESEND_KEY: "local-inbound",
        }),
        ...(inbound && {
          ...(inbound.inbox && { PIXEA_SUPPORT_INBOXES: inbound.inbox }),
          ...(inbound.route && { PIXEA_REPLY_DOMAIN: "pixea.sk" }),
        }),
        ...(interpret && {
          OPENAI_API_KEY: "local-stub",
        }),
        ...(attentionHours && {
          PIXEA_ATTENTION_HOURS: JSON.stringify(attentionHours),
        }),
        ...(drafts && { PIXEA_POLICY_DRAFTS: "1" }),
        ...(checkout && {
          PIXEA_DELIVERY_FIXTURE: "1",
          PIXEA_SHIPPING: JSON.stringify({
            courier: { fee: 350, collection: 120 },
            zbox: { fee: 250 },
            points: points ?? [
              { id: "Z001", label: "Z-BOX 01, Testovacia 1, Bratislava" },
            ],
            suggestions: [
              { street: "Testovacia 1", zip: "811 01", city: "Bratislava" },
            ],
          }),
          PIXEA_IBAN: "SK5000000000000000000001",
          PIXEA_BENEFICIARY: "Test Print",
          PIXEA_MAIL_ORIGIN: studioSite
            ? "https://pixea.sk"
            : "https://shop.example.invalid",
          PIXEA_STAFF_EMAIL: "staff@example.invalid",
        }),
        ...(fio && {
          PIXEA_IBAN: "SK5983300000000000000001",
          PIXEA_FIO_MODE: "match",
          PIXEA_FIO_TOKEN: "t".repeat(64),
        }),
      },
      outboundService: async (request) => {
        if (studioSite && new URL(request.url).origin === "https://lipa.studio")
          return studioSite(request, Response);
        if (
          mcpAccessKeys &&
          request.url ===
            "https://black-firefly-94bf.cloudflareaccess.com/cdn-cgi/access/certs"
        )
          return Response.json({ keys: mcpAccessKeys });
        if (
          attachment &&
          new URL(request.url).hostname === "files.oaiusercontent.com"
        )
          return attachment(request, Response);
        if (
          verteco &&
          request.url.startsWith("https://peppol.verteco.digital/sapi/")
        ) {
          const result = await verteco.fetch(request.url, {
            headers: Array.from(request.headers.entries()),
            body: await request.text(),
          });
          return new Response(await result.text(), {
            status: result.status,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (
          fio &&
          request.url === "https://fioapi.fio.cz/v1/rest/import/" &&
          request.method === "POST"
        ) {
          const body = await request.formData();
          if (body.get("token") !== "t".repeat(64))
            return new Response(null, { status: 403 });
          return new Response(await fio(await body.get("file").text()));
        }
        if (
          inbound &&
          request.url.startsWith("https://api.resend.com/emails/receiving/") &&
          request.headers.get("authorization") === "Bearer local-inbound"
        ) {
          const message = inbound.get(
            new URL(request.url).pathname.split("/").at(-1),
          );
          return message
            ? Response.json(message)
            : new Response(null, { status: 503 });
        }
        if (
          sent &&
          request.method === "GET" &&
          request.url.startsWith("https://api.resend.com/emails") &&
          request.headers.get("authorization") === "Bearer local-inbound"
        ) {
          const path = new URL(request.url).pathname;
          const item =
            path === "/emails"
              ? { data: sent.list(), has_more: false, object: "list" }
              : sent.get(path.split("/").at(-1));
          return item
            ? Response.json(item)
            : new Response(null, { status: 503 });
        }
        if (
          google &&
          request.url === "https://www.googleapis.com/oauth2/v3/certs"
        )
          return Response.json({ keys: [google.key] });
        if (
          interpret &&
          request.url === "https://api.openai.com/v1/responses" &&
          request.headers.get("authorization") === "Bearer local-stub"
        ) {
          const output = await interpret(await request.json());
          if (output instanceof Response) return output;
          return Response.json({
            status: "completed",
            output: [
              {
                type: "message",
                content: [
                  { type: "output_text", text: JSON.stringify(output) },
                ],
              },
            ],
          });
        }
        if (
          request.url !== "https://api.resend.com/emails" ||
          request.headers.get("authorization") !== "Bearer local-test"
        )
          return new Response(null, { status: 502 });
        const message = await request.json();
        if (rejectMail?.(message))
          return Response.json(
            { message: "Local delivery error" },
            { status: 503 },
          );
        const key = request.headers.get("idempotency-key");
        if (key && deliveries.has(key)) {
          if (deliveries.get(key) !== JSON.stringify(message))
            return Response.json({ message: "Changed retry" }, { status: 409 });
          return Response.json({ id: key });
        }
        mail.push(message);
        if (key) deliveries.set(key, JSON.stringify(message));
        if (loseMailResponse?.(message))
          return Response.json({ message: "Lost response" }, { status: 504 });
        return Response.json({ id: "local-" + mail.length });
      },
    }),
  );
  const close = () => mf.dispose();
  try {
    const db = await mf.getD1Database("DB");
    for (const file of readdirSync("drizzle/d1")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync("drizzle/d1/" + file, "utf8");
      for (const statement of sql.split("--> statement-breakpoint")) {
        if (statement.trim()) await db.prepare(statement).run();
      }
    }
    // Older browser scenarios insert signed-in staff directly into local D1.
    // Only these fixtures lack signedInAt. Never auto-verify an actual login.
    await db
      .prepare(
        `CREATE TRIGGER local_staff_fixture AFTER INSERT ON session
      WHEN NEW.signedInAt IS NULL AND EXISTS (SELECT 1 FROM user, json_each(user.roles) r
        WHERE user.id=NEW.userId AND r.value='admin')
      BEGIN UPDATE session SET mfaMethod='passkey',mfaAt=unixepoch()*1000
        WHERE sessionToken=NEW.sessionToken; END`,
      )
      .run();
    if (catalog) {
      await db
        .prepare(
          `INSERT INTO product (id, name, slug, size, status, files, pricing, image)
        VALUES ('sample','{"en":"Photo print","sk":"Fotografia"}',
          '{"en":"photo-print","sk":"tlac-fotografii"}',
          '{"options":[{"dimensions":[100,150]}]}','active','{"piecePerFile":true}',
          '{"formula":"files.totalPieces * 2"}','photo.jpg')`,
        )
        .run();
    }
    return {
      origin: "http://localhost:" + (await mf.ready).port,
      db,
      mf,
      mail,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** Picks a language by its own name in the header. */
export async function language(page, name) {
  await page
    .getByRole("button", { name: /^(Jazyk|Language):/ })
    .filter({ visible: true })
    .click();
  await page.getByRole("menuitem", { name }).click();
}
