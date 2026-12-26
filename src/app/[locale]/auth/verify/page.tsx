import { cookies } from "next/headers";
import { Button, Flex, Heading, Text } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { ArrowLeftIcon } from "@heroicons/react/24/solid";
import Access from "../access";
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
    <Access>
      <Heading as="h1" size="8">
        {t("title")}
      </Heading>
      <Text className="break-words" color="gray" size="4">
        {t("description", { email })}
      </Text>
      <VerifyForm email={email} lastPath={path} />
      <Flex justify="center">
        <Button size="3" color="gray" variant="ghost" className="w-20" asChild>
          <Link href={{ pathname: "/auth", query: { redirect: path } }}>
            <ArrowLeftIcon className="size-4" /> {t("back")}
          </Link>
        </Button>
      </Flex>
    </Access>
  );
};

export default AuthVerifyPage;
