"use client";

import { Button } from "@radix-ui/themes";
import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { review } from "@/shop/moderation";

export default function Form({
  id,
  revision,
  response,
  excerpt,
}: {
  id: string;
  revision: number;
  response: string;
  excerpt: string | null;
}) {
  const [error, action, pending] = useActionState(
    review.bind(null, id, revision),
    null,
  );
  const sk = useLocale() === "sk";
  const t = useTranslations("Feedback");
  return (
    <form action={action} className="space-y-3">
      {excerpt ? (
        <blockquote className="border-l-2 border-blue-8 pl-4 [overflow-wrap:anywhere]">
          {excerpt}
        </blockquote>
      ) : (
        <label className="grid gap-1">
          <span className="text-sm text-gray-11">
            {t("excerpt")} ·{" "}
            {sk ? "povinné pri zverejnení" : "required to publish"}
          </span>
          <textarea
            name="excerpt"
            defaultValue={response}
            rows={3}
            className="rounded-3 border border-gray-7 px-3 py-2 text-base"
          />
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-11">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {!excerpt && (
          <Button
            disabled={pending}
            size="3"
            type="submit"
            name="action"
            value="publish"
          >
            {t("publish")}
          </Button>
        )}
        <Button
          disabled={pending}
          size="3"
          type="submit"
          variant="soft"
          color="gray"
          name="action"
          value="hide"
        >
          {t(excerpt ? "hide" : "skip")}
        </Button>
      </div>
    </form>
  );
}
