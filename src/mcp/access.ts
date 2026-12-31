import { createRemoteJWKSet, jwtVerify } from "jose";

// Pin the public issuer and application identifier of the private storefront.
// Never derive an issuer, audience or key URL from an incoming request.
const issuer = "https://black-firefly-94bf.cloudflareaccess.com";
const audience =
  "4ea2bfecdba42f8ae6f564fb754d18024a7a9e84cacd488ad5d517e726f89746";
const keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer), {
  timeoutDuration: 5000,
});

// Cloudflare Access authorizes the browser. The Pixea session and individual
// grant still determine the principal, audience, role and object permissions.
export async function approvedBrowser(req: Request) {
  const assertion = req.headers.get("cf-access-jwt-assertion");
  if (!assertion) return false;
  try {
    const { payload } = await jwtVerify(assertion, keys, {
      issuer,
      audience,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "sub", "email"],
    });
    return (
      typeof payload.email === "string" && !!payload.email && !!payload.sub
    );
  } catch {
    return false;
  }
}
