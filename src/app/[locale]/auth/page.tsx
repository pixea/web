import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Container } from "@radix-ui/themes";

import { getLocale, getTranslations } from "next-intl/server";

import { auth } from "@/auth";
import { accountRoles, RoleBadges } from "@/components/account-role";
import getDb from "@/db";
import { subscribed } from "@/shop/consent";
import { photographer } from "@/studios/server";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { googleClient } from "@/lib/google";
import LogIn from "./login";
import Profile from "./account";
import History from "./history";
import OrderLink from "./order-link";
import { uuidV4 } from "@/utils/uuid";
import Access from "./access";
import Alerts from "./alerts";
import { destination } from "./destination";
import { wantsAlerts } from "@/shop/staff-alerts";

const AuthPage = async ({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    order?: string;
    conversation?: string;
    redirect?: string;
  }>;
}) => {
  const { tab, order, conversation, redirect: target } = await searchParams;
  const t = await getTranslations("Auth");

  const cookieStore = await cookies();

  const session = await auth();

  if (typeof order === "string" && uuidV4.test(order))
    return (
      <OrderLink
        id={order}
        signedIn={!!session}
        conversation={conversation === "1"}
      />
    );

  const locale = (await getLocale()) as Locales;
  const cart = getPathname({ locale, href: "/order" });
  if (session?.user.verified && target === cart) redirect(cart);

  // Staff start at the dashboard. Their own account stays one click away.
  if (session?.user.role === "admin" && tab !== "account" && tab !== "orders") {
    const path = destination(target, locale);
    redirect(
      path === `/${locale}/auth`
        ? getPathname({ locale, href: "/dashboard" })
        : path,
    );
  }

  if (!session)
    return (
      <Access>
        <LogIn
          google={(await googleClient())?.client}
          email={cookieStore.get("email")?.value}
        />
      </Access>
    );

  const { id, name, email, role } = session.user;
  const reminders = !!(await getDb()
    .$client.prepare(`SELECT 1 FROM user WHERE id=? AND ${subscribed}`)
    .bind(id)
    .first());
  const studio = !!(await photographer());

  return (
    <Container className="w-full">
      <section className="my-5 sm:my-10">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h1>
              {name || t("my") + " Pixea"}
              <RoleBadges
                roles={accountRoles(role, studio)}
                className="ml-3 align-middle"
              />
            </h1>
            <p className="mt-1 text-[var(--muted)]">{email}</p>
          </div>
          {studio && (
            <Link href="/gallery/manage" className="text-link">
              {locale === "sk" ? "Moje galérie" : "My galleries"} →
            </Link>
          )}
        </header>
        <Profile
          session={session}
          reminders={reminders}
          alerts={
            role === "admin" &&
            id &&
            email && (
              <Alerts
                email={email}
                on={await wantsAlerts(getDb().$client, id)}
              />
            )
          }
        >
          {tab !== "account" && <History user={session.user} />}
        </Profile>
      </section>
    </Container>
  );
};

export default AuthPage;
