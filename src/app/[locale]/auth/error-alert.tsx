"use client";

import { ExclamationCircleIcon } from "@heroicons/react/24/solid";
import { Callout } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";

const ErrorAlert = ({ code }: { code?: string }) => {
  const t = useTranslations("Auth");
  const searchParams = useSearchParams();

  const errorCode = code || searchParams.get("error");
  if (!errorCode) return null;

  return (
    <Callout.Root variant="surface" color="red" role="alert">
      <Callout.Icon>
        <ExclamationCircleIcon className="size-4" />
      </Callout.Icon>
      <Callout.Text>
        {t(
          t.has(`error.${errorCode}`) ? `error.${errorCode}` : "error.Default"
        )}
      </Callout.Text>
    </Callout.Root>
  );
};

export default ErrorAlert;
