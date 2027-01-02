import { idleDays, reviewDays } from "./identity.ts";

const day = 86_400_000;
type Lifetime = {
  id: string;
  server: keyof typeof idleDays;
  created: number;
  expires: number;
};

// Older, fixed-term consents have opaque base64url IDs without a dot.
export function reviewAt(grant: Omit<Lifetime, "expires">) {
  return grant.id.startsWith("v2.")
    ? grant.created + reviewDays[grant.server] * day
    : undefined;
}

// Previously issued tokens can have a stored expiry beyond the review date.
// Check reads too, even if the client never requests another refresh.
export function activeUntil(grant: Lifetime) {
  return Math.min(grant.expires, reviewAt(grant) ?? grant.expires);
}

export function exchangeDeadline(
  grant: Lifetime,
  now: number,
  code: boolean,
  live: boolean,
) {
  if (!(activeUntil(grant) > now)) return;
  const review = reviewAt(grant);
  if (review !== undefined)
    return Math.min(review, now + idleDays[grant.server] * day);
  // A legacy authorization code has a short exchange window. Once exchanged,
  // keep the original fixed deadline on every subsequent refresh.
  return code ? grant.created + (live ? 1 : 7) * day : grant.expires;
}
