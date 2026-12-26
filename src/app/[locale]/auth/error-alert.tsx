"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Alert } from "@/components/shop/alert";

const known = ["Configuration", "AccessDenied", "Verification"] as const;

export default function ErrorAlert({ code }: { code?: "Default" }) {
  const t = useTranslations("Auth");
  const fromUrl = useSearchParams().get("error");
  if (!code && !fromUrl) return null;
  const key = known.find((name) => name === fromUrl) ?? "Default";
  return <Alert>{t(`error.${code ?? key}`)}</Alert>;
}
