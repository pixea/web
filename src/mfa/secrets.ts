import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { TOTP, Secret } from "otpauth";

// Keep the key outside D1. A dedicated stable key permits independent Auth.js rotation.
function key(use: string) {
  const secret = process.env.PIXEA_MFA_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw Error("Missing MFA key");
  return Buffer.from(hkdfSync("sha256", secret, "pixea-mfa-v1", use, 32));
}

export function digest(value: string) {
  return createHmac("sha256", key("digest")).update(value).digest("base64url");
}

export function seal(context: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key("factor"), iv);
  cipher.setAAD(Buffer.from(context));
  const content = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString(
    "base64url",
  );
}

export function open(context: string, data: string) {
  const bytes = Buffer.from(data, "base64url");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key("factor"),
    bytes.subarray(0, 12),
  );
  cipher.setAuthTag(bytes.subarray(12, 28));
  cipher.setAAD(Buffer.from(context));
  return Buffer.concat([
    cipher.update(bytes.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}

export function newTotp(email: string) {
  return new TOTP({
    issuer: "Pixea",
    label: email,
    secret: new Secret({ size: 20 }),
  });
}

export function step(secret: string, token: string, timestamp: number) {
  const delta = new TOTP({ secret }).validate({ token, timestamp, window: 1 });
  return delta === null ? -1 : Math.floor(timestamp / 30000) + delta;
}

export function recoveryCodes() {
  return Array.from({ length: 8 }, () =>
    randomBytes(10).toString("hex").toUpperCase().match(/.{4}/g)!.join("-"),
  );
}
