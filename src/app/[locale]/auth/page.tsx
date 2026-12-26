import { cookies } from "next/headers";
import { Card, Container, Flex, Heading, Text, Badge } from "@radix-ui/themes";

import { getLocale, getTranslations } from "next-intl/server";

import { auth } from "@/auth";
import { photographer } from "@/studios/server";
import { Link } from "@/i18n/routing";
import LogIn from "./login";
import Profile from "./account";
import History from "./history";
import OrderLink from "./order-link";
import { uuidV4 } from "@/utils/uuid";
import Access from "./access";

const AuthPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; order?: string }>;
}) => {
  const { tab, order } = await searchParams;
  const t = await getTranslations("Auth");

  const cookieStore = await cookies();

  const session = await auth();

  if (typeof order === "string" && uuidV4.test(order))
    return <OrderLink id={order} signedIn={!!session} />;

  if (!session)
    return (
      <Access>
        <LogIn email={cookieStore.get("email")?.value} />
      </Access>
    );

  const name = session.user.name;
  const role = session.user.role;

  return (
    <Container className="w-full mt-7">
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
        <Heading size="7" className="break-all">
          {name || session.user.email}
        </Heading>
        {(await photographer()) && (
          <Link
            href="/gallery/manage"
            className="self-start mt-3 text-blue-11 hover:underline"
          >
            {(await getLocale()) === "sk" ? "Moje galérie" : "My galleries"} →
          </Link>
        )}
      </Flex>
      <Card className="w-full mt-10" style={{ contain: "none" }}>
        <Flex direction="column" gap="4" className="pb-3.5 px-3">
          <Profile session={session}>
            {tab === "orders" && <History user={session.user} />}
          </Profile>
        </Flex>
      </Card>
    </Container>
  );
};

export default AuthPage;
