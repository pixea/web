"use client";

import { Alert } from "@/components/shop/alert";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";

const ErrorAlert = ({ code }: { code?: string }) => {
  const t = useTranslations("Auth");
  const searchParams = useSearchParams();

  const errorCode = code || searchParams.get("error");
  if (!errorCode) return null;

  return (
    <Alert>
      {t(t.has(`error.${errorCode}`) ? `error.${errorCode}` : "error.Default")}
    </Alert>
  );
};

export default ErrorAlert;
