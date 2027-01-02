import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "webauthn-server";

export async function passkeyOptions(
  origin: URL,
  register: boolean,
  user: { id: string; email: string },
  keys: { id: string }[],
) {
  const rpID = origin.hostname;
  const credentials = keys.map(({ id }) => ({ id }));
  return register
    ? generateRegistrationOptions({
        rpID,
        rpName: "Pixea",
        userName: user.email,
        userID: new TextEncoder().encode(user.id),
        excludeCredentials: credentials,
        attestationType: "none",
        authenticatorSelection: {
          residentKey: "preferred",
          userVerification: "required",
        },
      })
    : generateAuthenticationOptions({
        rpID,
        allowCredentials: credentials,
        userVerification: "required",
      });
}

export async function validatePasskey(
  origin: URL,
  expectedChallenge: string,
  response: unknown,
  key?: { id: string; value: string; counter: number },
) {
  const expected = {
    expectedChallenge,
    expectedOrigin: origin.origin,
    expectedRPID: origin.hostname,
    requireUserVerification: true,
  };
  if (!key) {
    const result = await verifyRegistrationResponse({
      ...expected,
      response: response as RegistrationResponseJSON,
    });
    if (!result.verified) return;
    const { id, publicKey, counter } = result.registrationInfo.credential;
    return { id, value: Buffer.from(publicKey).toString("base64url"), counter };
  }
  const result = await verifyAuthenticationResponse({
    ...expected,
    response: response as AuthenticationResponseJSON,
    credential: {
      id: key.id,
      publicKey: new Uint8Array(Buffer.from(key.value, "base64url")),
      counter: key.counter,
    },
  });
  if (result.verified)
    return { ...key, counter: result.authenticationInfo.newCounter };
}
