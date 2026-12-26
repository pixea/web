import { Container, Heading } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { Link, getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { staff } from "../orders/labels";
import { rewardTestsEnabled } from "@/shop/rewards";
import Calculator from "./calculator";
import PolicyForm from "./form";

export default async function RewardsPage() {
  if (!rewardTestsEnabled()) notFound();
  const locale = (await getLocale()) as Locales;
  if ((await auth())?.user.role !== "admin") {
    const path = getPathname({ locale, href: "/rewards" });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const policy = await getDb().query.feedbackPolicy.findFirst();
  const t = await getTranslations("Rewards");
  return (
    <Container className="w-full" size="2" mt="5">
      <Link href="/orders" className="text-sm text-blue-11 hover:underline">
        ← {staff[locale].title}
      </Link>
      <Heading size="7" mt="2">
        {t("title")}
      </Heading>
      <PolicyForm
        revision={policy?.revision ?? 0}
        rates={policy?.rates ?? []}
        minimum={policy?.minimum ?? 0}
      />
      <Calculator />
    </Container>
  );
}
