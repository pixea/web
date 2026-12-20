import NextAuth, { DefaultSession } from "next-auth";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import getDb from "@/db";
import Resend from "next-auth/providers/resend";
import { resendConfig } from "./emails/magic";
import {
  accounts,
  authenticators,
  sessions,
  users,
  verificationTokens,
} from "./db/schema";
import { Address } from "./db/address";
import { claimGuest } from "@/shop/identity";
import Google from "next-auth/providers/google";
import Facebook from "next-auth/providers/facebook";

declare module "next-auth" {
  interface Session {
    user: {
      role?: "customer" | "admin";
      company?: string;
      companyId?: string;
      taxId?: string;
      vatId?: string;
      phone?: string;
      address?: Partial<Address>;
      photographer?: boolean;
      verified?: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    role?: "customer" | "admin";
    company?: string;
    companyId?: string;
    taxId?: string;
    vatId?: string;
    phone?: string;
    address?: Partial<Address>;
    photographer?: boolean;
    verified?: boolean;
  }
}

export const { handlers, signIn, signOut, auth, unstable_update } = NextAuth(
  () => ({
    adapter: DrizzleAdapter(getDb(), {
      accountsTable: accounts,
      usersTable: users,
      authenticatorsTable: authenticators,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    providers: [
      Resend(resendConfig),
      ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
        ? [Google]
        : []),
      ...(process.env.AUTH_FACEBOOK_ID && process.env.AUTH_FACEBOOK_SECRET
        ? [Facebook]
        : []),
    ],
    events: {
      async signIn({ user }) {
        if (user.id) await claimGuest(user.id);
      },
    },
    pages: {
      signIn: "/auth",
      signOut: "/auth",
      error: "/auth",
      verifyRequest: "/auth/verify",
    },
    callbacks: {
      session({ session, user }) {
        session.user.role = user.role;
        session.user.company = user.company;
        session.user.companyId = user.companyId;
        session.user.taxId = user.taxId;
        session.user.vatId = user.vatId;
        session.user.phone = user.phone;
        session.user.address = user.address;
        session.user.photographer = user.photographer;
        session.user.verified = !!user.emailVerified;
        // Never serialize the cart or internal pricing settings into session responses.
        for (const key of ["cart", "reduction"])
          Reflect.deleteProperty(session.user, key);
        return session;
      },
    },
  }),
);
