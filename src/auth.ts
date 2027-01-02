import { assignedRoles, type AccountRole } from "@/lib/acl";
import { caller } from "@/lib/request-actor";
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
import { requiresProof } from "./mfa/policy";
import {
  createSession,
  createUser,
  localeCookie,
  sessionAge,
} from "./db/sign-in";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

declare module "next-auth" {
  interface Session {
    mfaPending?: boolean;
    mfaMethod?: string;
    user: {
      roles?: AccountRole[];
      company?: string;
      companyId?: string;
      taxId?: string;
      vatId?: string;
      phone?: string;
      address?: Partial<Address>;
      verified: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    roles?: AccountRole[] | null;
    company?: string;
    companyId?: string;
    taxId?: string;
    vatId?: string;
    phone?: string;
    address?: Partial<Address>;
  }
}

export const {
  handlers,
  signIn,
  signOut,
  auth: browserAuth,
  unstable_update,
} = NextAuth(() => ({
  adapter: {
    ...DrizzleAdapter(getDb(), {
      accountsTable: accounts,
      usersTable: users,
      authenticatorsTable: authenticators,
      sessionsTable: sessions,
      verificationTokensTable: verificationTokens,
    }),
    createSession,
    createUser,
  },
  session: { maxAge: sessionAge },
  providers: [Resend(resendConfig)],
  pages: {
    signIn: "/auth",
    signOut: "/auth",
    error: "/auth",
    verifyRequest: "/auth/verify",
  },
  callbacks: {
    async signIn({ user, email }) {
      if (!user.email) return false;
      const jar = await cookies();
      if (email?.verificationRequest) {
        const options = {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: 3600,
        } as const;
        jar.set("email", user.email, options);
        jar.set(localeCookie, await getLocale(), options);
        return true;
      }
      // Only a code requested here may transfer this browser's photos.
      if (jar.get("email")?.value !== user.email) return false;

      jar.delete("email");
      return true;
    },
    async session({ session, user }) {
      const roles = assignedRoles(user.roles);
      const { mfaMethod } = session as typeof session & { mfaMethod?: string };
      if (await requiresProof(user.id, roles.includes("admin"), mfaMethod)) {
        return {
          expires: session.expires,
          mfaPending: true,
          user: { id: "", roles: [], verified: false },
        };
      }
      return {
        ...(mfaMethod && { mfaMethod }),
        expires: session.expires,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          verified: !!user.emailVerified,
          roles,
          company: user.company,
          companyId: user.companyId,
          taxId: user.taxId,
          vatId: user.vatId,
          phone: user.phone,
          address: user.address,
        },
      };
    },
  },
}));

export async function auth() {
  const grant = caller.getStore();
  if (grant) return grant.session;
  const session = await browserAuth();
  return session?.mfaPending ? null : session;
}
