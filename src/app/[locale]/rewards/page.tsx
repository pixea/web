import { can } from "@/lib/acl";
import StaffHeading from "../orders/heading";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { staff } from "@/shop/staff-labels";
import { rewardTestsEnabled } from "@/shop/rewards";
import Calculator from "./calculator";
import PolicyForm from "./form";

export default async function RewardsPage() {
  if (!rewardTestsEnabled()) notFound();
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/rewards" });
    redirect("/" + locale + "/auth?" + new URLSearchParams({ redirect: path }));
  }
  const policy = await getDb().query.feedbackPolicy.findFirst();
  const t = await getTranslations("Rewards");
  return (
    <Container className="w-full" mt="5">
      <StaffHeading
        back={{ href: "/orders", label: staff[locale].title }}
        title={t("title")}
      />
      <PolicyForm
        revision={policy?.revision ?? 0}
        rates={policy?.rates ?? []}
        minimum={policy?.minimum ?? 0}
      />
      <Calculator />
    </Container>
  );
}
