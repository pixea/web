"use client";

import { Action } from "@/components/workspace-ui";
import { AlertDialog } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition, type ComponentProps } from "react";
import { Field } from "@/components/shop/field";
import { useToast } from "@/components/toast/toast";
import { useRouter } from "@/i18n/navigation";
import { checkDetails, saveDetails } from "@/shop/settings/actions";
import {
  fields,
  label,
  word,
  type FieldName,
  type Values,
} from "@/shop/settings/fields";

const identity: FieldName[] = [
  "seller.companyId",
  "seller.taxId",
  "seller.vatId",
];

export default function DetailsForm({
  section,
  current,
  revision,
  locked,
  available,
}: {
  section: "contact" | "company";
  current: Values;
  revision: number;
  /** Invoices exist, so the company has to stay the same one. */
  locked: boolean;
  available: boolean;
}) {
  const t = useTranslations("ShopDetails");
  const router = useRouter();
  const { show } = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<readonly string[]>([]);
  const [message, setMessage] = useState("");
  const [review, setReview] = useState<Values>();
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();

  const changes = fields.filter(
    (name) => review && review[name] !== current[name],
  );
  const input = (
    name: FieldName,
    text: ComponentProps<typeof Field>["label"],
    props?: Partial<ComponentProps<typeof Field>>,
  ) => (
    <Field
      key={name}
      name={name}
      label={text}
      defaultValue={current[name]}
      required
      maxLength={100}
      readOnly={!available || (locked && identity.includes(name))}
      error={wrong.includes(name) ? t("invalid") : undefined}
      {...props}
    />
  );
  const group = "card !gap-4 sm:!p-6";

  return (
    <>
      <form
        ref={form}
        noValidate
        className="grid gap-5"
        onChange={() => {
          setWrong([]);
          setMessage("");
        }}
        onSubmit={(event) => {
          event.preventDefault();
          const values = {
            ...current,
            ...Object.fromEntries(new FormData(event.currentTarget)),
          };
          setMessage("");
          start(async () => {
            const result = await checkDetails(values).catch(
              () => ({ error: "retry" }) as const,
            );
            if ("values" in result && result.values) {
              if (fields.every((n) => result.values[n] === current[n]))
                return setMessage("unchanged");
              setTyped("");
              return setReview(result.values);
            }
            if (!("fields" in result) || !result.fields)
              return setMessage("retry");
            setWrong(result.fields);
            const first = form.current?.elements.namedItem(result.fields[0]);
            if (first instanceof HTMLElement) first.focus();
          });
        }}
      >
        {!available && (
          <p role="status" className="panel font-medium">
            {t("unavailable")}
          </p>
        )}
        {section === "contact" && (
          <div className="grid gap-5">
            <section className={group}>
              <h2>{t("contact")}</h2>
              {input("email", t("email"), {
                type: "email",
                maxLength: 254,
              })}
              {input("phone", t("phone"), { type: "tel", maxLength: 24 })}
            </section>
            <section className={group}>
              <h2>{t("store")}</h2>
              {input("shop.street", t("street"))}
              <div className="grid grid-cols-[7rem_1fr] gap-3">
                {input("shop.zip", t("zip"), { inputMode: "numeric" })}
                {input("shop.city", t("city"), { maxLength: 60 })}
              </div>
            </section>
          </div>
        )}
        {section === "company" && (
          <section className={group}>
            <div className="grid gap-4">
              <div className="grid content-start gap-4">
                {input("seller.name", t("name"))}
                {input("seller.street", t("sellerStreet"))}
                <div className="grid grid-cols-[7rem_1fr] items-end gap-3">
                  {input("seller.zip", t("zip"), { inputMode: "numeric" })}
                  {input("seller.city", t("city"), { maxLength: 60 })}
                </div>
              </div>
              <div className="grid content-start gap-4">
                <div className="grid items-end gap-3 sm:grid-cols-3">
                  {input("seller.companyId", t("companyId"))}
                  {input("seller.taxId", t("taxId"))}
                  {input("seller.vatId", t("vatId"))}
                </div>
                <p className="text-sm text-[var(--muted)]">
                  {t(locked ? "locked" : "taxNote")}
                </p>
                {input("seller.register", t("register"), { maxLength: 160 })}
                {input("registerUrl", t("registerUrl"), {
                  type: "url",
                  required: false,
                  maxLength: 300,
                })}
              </div>
            </div>
          </section>
        )}
        <div className="flex flex-row-reverse flex-wrap items-center gap-4">
          <Action type="submit" kind="main" disabled={pending || !available}>
            {t("review")}
          </Action>
          {message && (
            <p role="status" className="font-medium">
              {t(message as "unchanged" | "retry")}
            </p>
          )}
        </div>
      </form>
      <AlertDialog.Root
        open={!!review}
        onOpenChange={(open) => {
          if (open || pending) return;
          setReview(undefined);
          setMessage("");
        }}
      >
        <AlertDialog.Content maxWidth="560px">
          <AlertDialog.Title>{t("confirmTitle")}</AlertDialog.Title>
          <AlertDialog.Description>{t("confirmText")}</AlertDialog.Description>
          <dl className="mt-4 divide-y divide-[var(--line)] border-y border-[var(--line)] [overflow-wrap:anywhere]">
            {changes.map((name) => (
              <div key={name} className="py-3">
                <dt className="font-semibold">{t(label(name))}</dt>
                <dd className="mt-1 text-[var(--muted)]">
                  {t("before")}: {current[name] || t("empty")}
                </dd>
                <dd className="mt-0.5 font-medium">
                  {t("after")}: {review?.[name] || t("empty")}
                </dd>
              </div>
            ))}
          </dl>
          <form
            className="mt-5 grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!review) return;
              setMessage("");
              start(async () => {
                const result = await saveDetails(review, revision, typed).catch(
                  () => "retry" as const,
                );
                if (result !== "saved") return setMessage(result);
                setReview(undefined);
                show({ type: "success", message: t("saved") });
                router.refresh();
              });
            }}
          >
            <Field
              label={t("type", { word })}
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
            {message && (
              <p role="alert" className="font-medium text-[var(--danger)]">
                {t(message as "changed" | "retry")}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <AlertDialog.Cancel>
                <Action type="button" disabled={pending}>
                  {t("cancel")}
                </Action>
              </AlertDialog.Cancel>
              <Action
                type="submit"
                kind="main"
                disabled={pending || typed.trim().toLowerCase() !== word}
              >
                {t("save")}
              </Action>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </>
  );
}
