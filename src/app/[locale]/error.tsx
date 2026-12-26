"use client";

import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";

export default function ErrorPage({ retry }: { retry: () => void }) {
  const t = useTranslations("ErrorPage");
  return (
    <section className="my-auto max-w-md py-16 text-center">
      <h1>{t("title")}</h1>
      <div className="mt-6 flex items-center justify-center gap-6">
        <button type="button" className="btn btn-main" onClick={retry}>
          {t("retry")}
        </button>
        <Link className="text-link" href="/">
          {t("home")}
        </Link>
      </div>
    </section>
  );
}
