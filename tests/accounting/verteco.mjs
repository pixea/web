import assert from "node:assert/strict";
import { now, snapshot, testBank } from "./structured.mjs";
import { sender } from "../../src/shop/verteco/ubl.ts";

export const settings = {
  PIXEA_VERTECO_CLIENT_ID: "00000000-0000-4000-8000-000000000001",
  PIXEA_VERTECO_CLIENT_SECRET: "vpt_" + "x".repeat(32),
  PIXEA_VERTECO_MODE: "send",
};
export const env = {
  ...settings,
  PIXEA_ENVIRONMENT: "production",
  PIXEA_INVOICES: "1",
};

export async function insert(db, id, order = snapshot, paid = 1200) {
  const data = JSON.stringify({
    ...order,
    bank: { name: "Test", iban: testBank },
  });
  await db
    .prepare(
      `INSERT INTO "order"(id,reference,snapshot,total,email,created,paid,settledBy,settledAt,settledCents)
 VALUES(?,?,?,?,?,'2027-01-01T10:00:00Z',?,?,?,?)`,
    )
    .bind(
      id,
      id.padStart(10, "0"),
      data,
      order.total,
      order.checkout.email,
      Number(paid > 0),
      paid ? "staff" : null,
      paid ? "2027-01-02T10:00:00Z" : null,
      paid || null,
    )
    .run();
}

export function network() {
  const accepted = new Map();
  const calls = [];
  const sends = [];
  const mock = {
    calls,
    sends,
    accepted,
    mode: "normal",
    async fetch(url, options) {
      const u = new URL(url);
      assert.equal(u.origin, "https://peppol.verteco.digital");
      if (options.redirect) assert.equal(options.redirect, "manual");
      const headers = new Headers(options.headers);
      const body = options.body && JSON.parse(options.body);
      calls.push(u.pathname);
      const reply = (data, status = 200) => Response.json(data, { status });
      if (u.pathname === "/sapi/auth/token") {
        assert.deepEqual(body, {
          grant_type: "client_credentials",
          client_id: settings.PIXEA_VERTECO_CLIENT_ID,
          client_secret: settings.PIXEA_VERTECO_CLIENT_SECRET,
        });
        return reply({
          access_token: "local",
          token_type: "Bearer",
          expires_in: 3600,
        });
      }
      assert.equal(headers.get("authorization"), "Bearer local");
      assert.equal(headers.get("X-Peppol-Participant-Id"), sender);
      if (mock.mode === "refresh") {
        mock.mode = "normal";
        return reply({}, 401);
      }
      if (u.pathname === "/sapi/discovery")
        return reply({
          registered:
            u.searchParams.get("receiverId") === sender
              ? mock.mode !== "seller"
              : mock.mode !== "missing",
          participantId: u.searchParams.get("receiverId"),
          documentTypesSource: mock.mode === "stale" ? "index" : "smp",
          documentTypes: [
            "Peppol BIS Billing UBL Credit Note V3",
            "Peppol BIS Billing UBL Invoice V3",
          ],
        });
      if (u.pathname === "/sapi/document/validate") {
        assert.equal(body.payloadFormat, "XML");
        return reply({
          valid: mock.mode !== "invalid",
          errors: mock.mode === "invalid" ? ["private test error"] : [],
          warnings: [],
        });
      }
      if (u.pathname === "/sapi/document/send") {
        assert.equal(headers.get("Idempotency-Key"), body.metadata.documentId);
        assert.equal(headers.get("Prefer"), "handling=strict");
        assert.equal(body.metadata.senderParticipantId, sender);
        sends.push(body);
        if (mock.mode === "lost") throw Error("local timeout");
        const providerDocumentId = "document-" + body.metadata.documentId;
        if (mock.mode === "refuse")
          return reply(
            {
              error: {
                details: [
                  { field: "providerDocumentId", issue: providerDocumentId },
                ],
              },
            },
            422,
          );
        const doc = {
          ...body.metadata,
          documentId: providerDocumentId,
          invoiceNumber: body.payload.match(/<cbc:ID>([^<]+)<\/cbc:ID>/)[1],
          xmlSha256: body.checksum,
          status: mock.mode === "undeliverable" ? "undeliverable" : "delivered",
          peppolMessageId: "message-1",
          sentAt: new Date(now).toISOString(),
          deliveredAt:
            mock.mode === "undeliverable"
              ? null
              : new Date(now + 10000).toISOString(),
          fsReport: {
            state: "reported",
            reportedAt: new Date(now + 11000).toISOString(),
            outcome: "accepted",
            c5ResponseCode: "AP",
            c5Detail: "private test text",
          },
        };
        accepted.set(providerDocumentId, doc);
        if (mock.mode === "timeout") throw Error("response lost");
        return reply(
          {
            providerDocumentId,
            status: mock.mode === "reject" ? "REJECTED" : "ACCEPTED",
            undeliverable: mock.mode === "undeliverable",
            retrying: true,
          },
          202,
        );
      }
      if (u.pathname === "/sapi/document/sent")
        return reply({
          documents: [...accepted.values()].filter(
            (d) => d.invoiceNumber === u.searchParams.get("invoiceNumber"),
          ),
        });
      if (u.pathname.startsWith("/sapi/document/sent/"))
        return reply({ document: accepted.get(u.pathname.split("/").at(-1)) });
      throw Error("unexpected provider path");
    },
  };
  return mock;
}
