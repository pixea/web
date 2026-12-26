"use client";

import { Link } from "@/i18n/routing";
import { Button, Heading } from "@radix-ui/themes";
import { useTranslations } from "next-intl";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations("ErrorPage");
  return (
    <section className="my-auto max-w-md py-16 text-center">
      <Heading as="h1" size="8">
        {t("title")}
      </Heading>
      <div className="mt-6 flex items-center justify-center gap-6">
        <Button size="3" onClick={reset}>
          {t("retry")}
        </Button>
        <Link className="underline" href="/">
          {t("home")}
        </Link>
      </div>
    </section>
  );
}
