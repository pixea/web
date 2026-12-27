import { createHmac } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";

function key(secret) {
  return createHmac("sha256", secret).update("pixea/resume-cart/v1").digest();
}

export async function returnToken(secret, account, email, bag, now) {
  const issued = Math.floor(now / 1000);
  return new EncryptJWT({ account, email, cart: bag.id, saved: bag.saved })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setJti(crypto.randomUUID())
    .setIssuedAt(issued)
    .setExpirationTime(issued + 48 * 60 * 60)
    .encrypt(key(secret));
}

export async function readReturnToken(secret, token) {
  const { payload } = await jwtDecrypt(token, key(secret), {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
    requiredClaims: ["jti", "account", "cart", "email", "saved", "exp", "iat"],
    maxTokenAge: "48 hours",
  });
  return payload;
}
