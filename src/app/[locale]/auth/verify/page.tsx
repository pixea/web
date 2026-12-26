import { cookies } from "next/headers";
import { Button, Card, Container, Flex, Heading, Text } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { ArrowLeftIcon } from "@heroicons/react/24/solid";
import VerifyForm from "./form";
import { destination } from "../destination";
import { redirect } from "next/navigation";

const AuthVerifyPage = async ({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) => {
  const t = await getTranslations("AuthVerify");
  const email = (await cookies()).get("email")?.value;
  const locale = await getLocale();
  const path = destination((await searchParams).redirect, locale);
  if (!email)
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));

  return (
    <Container size="1" className="w-full justify-center" mt="8">
      <Card>
        <Flex direction="column" gap="4" className="p-6 px-2.5 xs:px-4 sm:px-6">
          <Heading size="7">{t("title")}</Heading>

          <Text>{t("description", { email })}</Text>

          <VerifyForm email={email} lastPath={path} />
        </Flex>
      </Card>

      <Flex justify="center">
        <Button
          size="3"
          color="gray"
          variant="ghost"
          className="mt-4 w-20"
          asChild
        >
          <Link href={{ pathname: "/auth", query: { redirect: path } }}>
            <ArrowLeftIcon className="size-4" /> {t("back")}
          </Link>
        </Button>
      </Flex>
    </Container>
  );
};

export default AuthVerifyPage;
