"use client";

import {
  ArrowLeftEndOnRectangleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { Select, Switch, Tabs } from "@radix-ui/themes";
import type { Session } from "next-auth";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ActionToasts } from "@/components/actionToasts";
import { Field } from "@/components/shop/field";
import { Link } from "@/i18n/routing";
import type { ActionState } from "@/lib/utils";
import { logoutAction, saveAccountAction } from "./actions";

const countries = [
  "at", "be", "bg", "hr", "cy", "dk", "ee", "fi", "fr", "de", "gr", "hu",
  "ie", "im", "it", "lv", "lt", "lu", "mt", "mc", "nl", "pl", "pt", "ro",
  "si", "es", "se",
] as const;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
const grid = "grid gap-4 sm:grid-cols-2";

export default function Account({ session }: { session: Session }) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const tab = useSearchParams().get("tab") || "account";
  const { user } = session;
  const { name, address } = user;

  // New accounts start at the one field we need.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!name)
      form.current?.querySelector<HTMLElement>("[name=name]")?.focus();
  }, [name]);

  const [company, setCompany] = useState(
    Boolean(user.company || user.companyId || user.taxId || user.vatId),
  );
  const options = countries
    .map((code) => ({ code, label: t(`address.country.${code}`) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const [saveState, saveAction, saving] = useActionState(
    saveAccountAction,
    {} as ActionState,
  );

  return (
    <>
      <Tabs.Root
        value={tab}
        onValueChange={(next) => router.push(`/auth/?tab=${next}`)}
      >
        <Tabs.List size="2">
          <Tabs.Trigger value="orders">{t("orders.tab")}</Tabs.Trigger>
          <Tabs.Trigger value="account">{t("account")}</Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="orders" className="pt-6">
          {user.role === "admin" && (
            <div className="mb-4 flex gap-2.5 rounded-[0.875rem] bg-[var(--tint)] px-4 py-3">
              <ExclamationTriangleIcon
                aria-hidden
                className="mt-0.5 size-5 shrink-0"
              />
              <p>
                <strong>{t("orders.adminWarning.bold")}</strong>{" "}
                {t("orders.adminWarning.desc")}{" "}
                <Link href="/orders" className="text-link">
                  {t("orders.adminWarning.link")}
                </Link>
              </p>
            </div>
          )}
          <p className="panel">{t("orders.empty")}</p>
        </Tabs.Content>

        <Tabs.Content value="account" className="pt-6">
          <form ref={form} action={saveAction} className="flex flex-col gap-8">
            <Group title={t("basic")}>
              <div className={grid}>
                <Field
                  label={t("name")}
                  name="name"
                  autoComplete="name"
                  required
                  defaultValue={name ?? ""}
                  error={name ? undefined : t("nameHint")}
                />
              </div>
              <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3">
                <Switch
                  size="3"
                  checked={company}
                  onCheckedChange={setCompany}
                />
                {t("company.switch")}
              </label>
              {company && (
                <div className={grid}>
                  <Field
                    label={t("company.name")}
                    name="company"
                    autoComplete="organization"
                    defaultValue={user.company}
                  />
                  <Field
                    label={t("company.id")}
                    name="companyId"
                    defaultValue={user.companyId}
                  />
                  <Field
                    label={t("company.taxId")}
                    name="taxId"
                    defaultValue={user.taxId}
                  />
                  <Field
                    label={t("company.vatId")}
                    name="vatId"
                    defaultValue={user.vatId}
                  />
                </div>
              )}
            </Group>

            <Group title={t("contact")}>
              <div className={grid}>
                <Field
                  label={t("phone")}
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  defaultValue={user.phone}
                />
                <Field
                  label={t("email")}
                  type="email"
                  readOnly
                  defaultValue={user.email ?? ""}
                />
              </div>
            </Group>

            <Group title={t("address.title")}>
              <div className={grid}>
                <Field
                  label={t("address.street")}
                  name="street"
                  autoComplete="address-line1"
                  defaultValue={address?.street}
                />
                <Field
                  label={`${t("address.additional")} (${t("optional")})`}
                  name="additional"
                  autoComplete="address-line2"
                  defaultValue={address?.additional}
                />
                <Field
                  label={t("address.zip")}
                  name="zip"
                  autoComplete="postal-code"
                  defaultValue={address?.zip}
                />
                <Field
                  label={t("address.city")}
                  name="city"
                  autoComplete="address-level2"
                  defaultValue={address?.city}
                />
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="country" className="text-sm font-semibold">
                    {t("address.country.title")}
                  </label>
                  <Select.Root
                    size="3"
                    defaultValue={address?.country || undefined}
                    name="country"
                  >
                    <Select.Trigger
                      id="country"
                      placeholder={t("address.selectCountry")}
                    />
                    <Select.Content>
                      <Select.Item value="none">
                        {t("address.country.none")}
                      </Select.Item>
                      <Select.Separator />
                      <Select.Item value="sk">
                        {t("address.country.sk")}
                      </Select.Item>
                      <Select.Item value="cz">
                        {t("address.country.cz")}
                      </Select.Item>
                      <Select.Separator />
                      {options.map(({ code, label }) => (
                        <Select.Item key={code} value={label}>
                          {label}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </div>
              </div>
            </Group>

            <button
              type="submit"
              className="btn btn-main sm:self-start"
              disabled={saving}
            >
              {t("save")}
            </button>
          </form>

          <form
            action={logoutAction}
            className="mt-8 border-t border-[var(--line)] pt-4"
          >
            <button type="submit" className="text-link gap-2 !text-[var(--danger)]">
              <ArrowLeftEndOnRectangleIcon aria-hidden className="size-5" />
              {t("logout")}
            </button>
          </form>
        </Tabs.Content>
      </Tabs.Root>
      <ActionToasts state={saveState} />
    </>
  );
}
