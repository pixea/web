import { AsyncLocalStorage } from "node:async_hooks";
import type { Session } from "next-auth";

// Only a validated grant can enter this request-local context. Never construct it
// from cookies, tool arguments, forwarded headers or an arbitrary client ID.
export const caller = new AsyncLocalStorage<{
  session: Session | null;
  guest?: string;
  guestConnection?: string;
}>();
