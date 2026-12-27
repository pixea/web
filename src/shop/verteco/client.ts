import { z } from "zod";
import { createHash } from "node:crypto";
import { sender, documentType } from "./ubl.ts";

const origin = "https://peppol.verteco.digital/sapi";
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,159}$/);
const instant = z.iso.datetime({ offset: true });
const receipt = z.object({
  state: z.enum(["reported", "pending", "not_required"]),
  reportedAt: instant.nullish(),
  tddMessageId: id.nullish(),
  c5ResponseCode: z.enum(["AP", "AB", "RE"]).nullish(),
  c5ResponseAt: instant.nullish(),
  outcome: z
    .enum(["accepted", "accepted_with_reservations", "rejected"])
    .nullish(),
  reason: z
    .string()
    .regex(/^[a-z0-9_]{1,80}$/)
    .nullish(),
});
const status = z.object({
  documentId: id,
  documentTypeId: z.string(),
  senderParticipantId: z.string(),
  receiverParticipantId: z.string(),
  invoiceNumber: z.string(),
  xmlSha256: z.string().regex(/^[a-f0-9]{64}$/i),
  status: z.enum([
    "pending",
    "submitted",
    "delivered",
    "failed",
    "undeliverable",
    "rejected",
  ]),
  peppolMessageId: id.nullish(),
  sentAt: instant.nullish(),
  deliveredAt: instant.nullish(),
  fsReportedAt: instant.nullish(),
  fsReport: receipt.nullish(),
});
export type Report = z.infer<typeof receipt>;
export type Sent = z.infer<typeof status>;
export type Packet = {
  invoiceId: string;
  number: string;
  issuedAt: string;
  idempotencyKey: string;
  sender: string;
  receiver: string;
  payload: string;
  checksum: string;
  documentTypeId: string;
};
export function checksum(payload: string) {
  return createHash("sha256").update(payload).digest("hex");
}
export class ProviderError extends Error {
  readonly code:
    | "seller"
    | "recipient"
    | "invalid"
    | "unavailable"
    | "mismatch";
  constructor(code: ProviderError["code"]) {
    super(code);
    this.code = code;
  }
}

const credentials = z.object({
  PIXEA_ENVIRONMENT: z.literal("production"),
  PIXEA_INVOICES: z.literal("1"),
  PIXEA_VERTECO_MODE: z.literal("send"),
  PIXEA_VERTECO_CLIENT_ID: z.uuid(),
  PIXEA_VERTECO_CLIENT_SECRET: z.string().regex(/^vpt_[A-Za-z0-9_-]{16,512}$/),
});
type Config = z.infer<typeof credentials>;
export function configured(env: unknown) {
  return credentials.safeParse(env).success;
}

async function request(
  fetcher: typeof fetch,
  path: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  try {
    const response = await fetcher(origin + path, {
      method: body ? "POST" : "GET",
      headers: body
        ? { ...headers, "Content-Type": "application/json" }
        : headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: "manual",
      signal: AbortSignal.timeout(20000),
    });
    const result: unknown = await response.json().catch(() => null);
    return { code: response.status, result };
  } catch {
    throw new ProviderError("unavailable");
  }
}
function read<T>(schema: z.ZodType<T>, input: unknown) {
  const data = schema.safeParse(input);
  if (!data.success) throw new ProviderError("unavailable");
  return data.data;
}

const access = z.object({
  access_token: z.string().min(1),
  token_type: z.literal("Bearer"),
  expires_in: z.int().positive(),
});
const discovery = z.object({
  registered: z.boolean(),
  participantId: z.string(),
  documentTypes: z.array(z.string()),
  documentTypesSource: z.string(),
});
const validation = z.object({
  valid: z.boolean(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
});
const verdict = z.object({
  providerDocumentId: id,
  status: z.enum(["ACCEPTED", "REJECTED"]),
  undeliverable: z.boolean().nullish(),
  peppolMessageId: id.nullish(),
});
const refusal = z.object({
  error: z.object({
    details: z.array(
      z.object({ field: z.string().nullish(), issue: z.string().nullish() }),
    ),
  }),
});

function connect(config: Config, fetcher: typeof fetch) {
  let cached: { token: string; expires: number } | undefined;
  async function token() {
    if (cached && cached.expires > Date.now()) return cached.token;
    const reply = await request(
      fetcher,
      "/auth/token",
      {},
      {
        grant_type: "client_credentials",
        client_id: config.PIXEA_VERTECO_CLIENT_ID,
        client_secret: config.PIXEA_VERTECO_CLIENT_SECRET,
      },
    );
    if (reply.code !== 200) throw new ProviderError("unavailable");
    const value = read(access, reply.result);
    cached = {
      token: value.access_token,
      expires: Date.now() + 1000 * (value.expires_in - 60),
    };
    return cached.token;
  }
  async function call(
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = await token();
      const reply = await request(
        fetcher,
        path,
        {
          Authorization: "Bearer " + auth,
          "X-Peppol-Participant-Id": sender,
          ...headers,
        },
        body,
      );
      if (reply.code === 401) {
        cached = undefined;
        continue;
      }
      if (
        reply.code === 200 ||
        (path === "/document/send" &&
          (reply.code === 202 || reply.code === 422))
      )
        return reply;
      throw new ProviderError("unavailable");
    }
    throw new ProviderError("unavailable");
  }
  async function discover(participant: string) {
    const response = await call(
      "/discovery?receiverId=" + encodeURIComponent(participant),
    );
    const result = read(discovery, response.result);
    if (!result.registered || result.participantId !== participant)
      throw new ProviderError(participant === sender ? "seller" : "recipient");
    return result;
  }
  return {
    async validate(packet: Packet) {
      await discover(sender);
      const found = await discover(packet.receiver);
      const label =
        packet.documentTypeId === documentType(true)
          ? "Peppol BIS Billing UBL Credit Note V3"
          : "Peppol BIS Billing UBL Invoice V3";
      if (
        found.documentTypesSource !== "smp" ||
        !found.documentTypes.some(
          (type) => type === label || type === packet.documentTypeId,
        )
      )
        throw new ProviderError("recipient");
      const result = read(
        validation,
        (
          await call("/document/validate", {
            payload: packet.payload,
            payloadFormat: "XML",
          })
        ).result,
      );
      if (!result.valid || result.errors.length || result.warnings.length)
        throw new ProviderError("invalid");
    },
    async send(packet: Packet) {
      if (
        packet.sender !== sender ||
        checksum(packet.payload) !== packet.checksum
      )
        throw new ProviderError("mismatch");
      const reply = await call(
        "/document/send",
        {
          metadata: {
            documentId: packet.invoiceId,
            documentTypeId: packet.documentTypeId,
            senderParticipantId: sender,
            receiverParticipantId: packet.receiver,
            creationDateTime: packet.issuedAt,
          },
          payload: packet.payload,
          payloadFormat: "XML",
          checksum: packet.checksum,
        },
        { "Idempotency-Key": packet.idempotencyKey, Prefer: "handling=strict" },
      );
      if (reply.code === 422) {
        const error = refusal.safeParse(reply.result);
        const refused = id.safeParse(
          error.data?.error.details.find(
            (d) => d.field === "providerDocumentId",
          )?.issue,
        );
        return {
          status: "REJECTED" as const,
          providerDocumentId: refused.data,
          peppolMessageId: undefined,
        };
      }
      if (reply.code !== 202) throw new ProviderError("unavailable");
      return read(verdict, reply.result);
    },
    async lookup(packet: Packet, providerId: string | null) {
      let doc: Sent;
      if (providerId) {
        const reply = await call(
          "/document/sent/" + encodeURIComponent(read(id, providerId)),
        );
        doc = read(z.object({ document: status }), reply.result).document;
      } else {
        const reply = await call(
          "/document/sent?invoiceNumber=" + encodeURIComponent(packet.number),
        );
        const list = read(
          z.object({
            documents: z.array(status),
            nextPageToken: z.string().nullish(),
          }),
          reply.result,
        );
        if (list.nextPageToken || list.documents.length > 1)
          throw new ProviderError("mismatch");
        if (!list.documents.length) return null;
        doc = list.documents[0];
      }
      if (
        (providerId && doc.documentId !== providerId) ||
        doc.senderParticipantId !== packet.sender ||
        doc.receiverParticipantId !== packet.receiver ||
        doc.invoiceNumber !== packet.number ||
        doc.documentTypeId !== packet.documentTypeId ||
        doc.xmlSha256.toLowerCase() !== packet.checksum ||
        (doc.status === "delivered" && !doc.deliveredAt)
      )
        throw new ProviderError("mismatch");
      return doc;
    },
  };
}
export type Provider = ReturnType<typeof connect>;
let current: { key: string; client: Provider } | undefined;
export function provider(env: unknown, fetcher?: typeof fetch) {
  const result = credentials.safeParse(env);
  if (!result.success) return;
  if (fetcher) return connect(result.data, fetcher);
  const key = checksum(
    result.data.PIXEA_VERTECO_CLIENT_ID +
      result.data.PIXEA_VERTECO_CLIENT_SECRET,
  );
  if (current?.key !== key)
    current = { key, client: connect(result.data, fetch) };
  return current.client;
}
