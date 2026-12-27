import { cookies } from "next/headers";
import { Badge } from "@radix-ui/themes";

import { getLocale, getTranslations } from "next-intl/server";

import { auth } from "@/auth";
import { photographer } from "@/studios/server";
import { Link } from "@/i18n/navigation";
import { googleClient } from "@/lib/google";
import LogIn from "./login";
import Profile from "./account";
import History from "./history";
import OrderLink from "./order-link";
import { uuidV4 } from "@/utils/uuid";
import Access from "./access";

const AuthPage = async ({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    order?: string;
    conversation?: string;
  }>;
}) => {
  const { tab, order, conversation } = await searchParams;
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

  if (!session)
    return (
      <Access>
        <LogIn
          google={(await googleClient())?.client}
          email={cookieStore.get("email")?.value}
        />
      </Access>
    );

  const { name, email, role } = session.user;

  return (
    <section className="my-5 w-full max-w-3xl sm:my-10">
      <header className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h1>
            {name || t("my") + " Pixea"}
            {role === "admin" && (
              <Badge color="yellow" className="ml-3 align-middle">
                Admin
              </Badge>
            )}
          </h1>
          <p className="mt-1 text-[var(--muted)]">{email}</p>
        </div>
        {(await photographer()) && (
          <Link href="/gallery/manage" className="text-link">
            {(await getLocale()) === "sk" ? "Moje galérie" : "My galleries"} →
          </Link>
        )}
      </header>
      <Profile session={session}>
        {tab === "orders" && <History user={session.user} />}
      </Profile>
    </section>
  );
};

export default AuthPage;
