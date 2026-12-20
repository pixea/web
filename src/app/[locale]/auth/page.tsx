import { cookies } from "next/headers";
import { Card, Container, Flex, Heading, Text, Badge } from "@radix-ui/themes";

import getDb from "@/db";
import { orders } from "@/db/schema";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { money } from "@/shop/pricing";
import { labels } from "@/shop/labels";
import type { Locales } from "@/i18n/locales";
import { getLocale, getTranslations } from "next-intl/server";

import { auth } from "@/auth";
import LogIn from "./login";
import Profile from "./account";
import { cn } from "@/lib/utils";

const AuthPage = async () => {
  const t = await getTranslations("Auth");

  const cookieStore = await cookies();

  const session = await auth();

  const locale = (await getLocale()) as Locales;
  const history =
    session?.user.verified && session.user.email
      ? await getDb()
          .select({
            id: orders.id,
            reference: orders.reference,
            total: orders.total,
            created: orders.created,
            status: orders.status,
          })
          .from(orders)
          .where(
            and(
              eq(orders.email, session.user.email.toLowerCase()),
              isNotNull(orders.reference),
            ),
          )
          .orderBy(desc(orders.created))
      : [];
  const providers = [
    ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET
      ? ["google"]
      : []),
    ...(process.env.AUTH_FACEBOOK_ID && process.env.AUTH_FACEBOOK_SECRET
      ? ["facebook"]
      : []),
  ];
  const name = session?.user?.name;
  const role = session?.user?.role;

  return (
    <Container
      size={session ? undefined : "1"}
      className={cn("w-full", session ? "mt-7" : "justify-center")}
    >
      {session ? (
        <Flex direction="column">
          <Text
            size="3"
            color="gray"
            className="flex items-center gap-1.5 uppercase"
          >
            {t("my")} Pixea{" "}
            {role === "admin" ? (
              <Badge variant="solid" size="1" color="yellow" radius="full">
                ADMIN
              </Badge>
            ) : undefined}
          </Text>
          <Heading size="7">{name}</Heading>
          {(role === "admin" || session?.user.photographer) && (
            <a className="text-blue-11" href={"/" + locale + "/gallery"}>
              {labels[locale].gallery}
            </a>
          )}
        </Flex>
      ) : undefined}

      <Card className="w-full mt-10" style={{ contain: "none" }}>
        <Flex
          direction="column"
          gap="4"
          className={session ? "pb-3.5 px-3" : "p-6 px-2.5 xs:px-4 sm:px-6"}
        >
          {session ? (
            <Profile
              session={session}
              history={
                history.length ? (
                  <div className="shop">
                    {history.map((o) => (
                      <a
                        href={"/" + locale + "/receipt/" + o.id}
                        key={o.id}
                        className="shop-row"
                      >
                        #{o.reference} · {o.created} ·{" "}
                        {labels[locale].status[o.status]}{" "}
                        <strong>{money(o.total, locale)}</strong>
                      </a>
                    ))}
                  </div>
                ) : null
              }
            />
          ) : (
            <LogIn
              providers={providers}
              email={cookieStore.get("email")?.value}
            />
          )}
        </Flex>
      </Card>
    </Container>
  );
};

export default AuthPage;
