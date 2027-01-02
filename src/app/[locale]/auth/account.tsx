"use client";

import Connections, { type Endpoint } from "./connections";
import { can } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import { Tabs, Switch } from "@radix-ui/themes";
import type { Session } from "next-auth";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeftEndOnRectangleIcon,
  ShoppingBagIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { useActionState, useState } from "react";
import { Field } from "@/components/shop/field";
import { useToastAfter } from "@/components/toast/toast";
import { Link, useRouter } from "@/i18n/navigation";
import { useSearchParams } from "next/navigation";
import type { ActionState } from "@/lib/utils";
import { Reminders } from "./reminders";
import { logoutAction, saveAccountAction } from "./actions";

const countries = [
  "at",
  "be",
  "bg",
  "hr",
  "cy",
  "dk",
  "ee",
  "fi",
  "fr",
  "de",
  "gr",
  "hu",
  "ie",
  "im",
  "it",
  "lv",
  "lt",
  "lu",
  "mt",
  "mc",
  "nl",
  "pl",
  "pt",
  "ro",
  "si",
  "es",
  "se",
];

const Account = ({
  session,
  reminders,
  alerts,
  connections,
  children,
}: {
  session: Session;
  reminders: boolean;
  /** Shop alerts, for staff only. */
  alerts?: React.ReactNode;
  connections: Endpoint[];
  children: React.ReactNode;
}) => {
  const searchParams = useSearchParams();
  const router = useRouter();

  const t = useTranslations("Auth");

  const requested = searchParams.get("tab");
  const tab =
    requested === "account" || (requested === "mcp" && connections.length)
      ? requested
      : "orders";
  const handleTab = (next: string) => {
    router.push({ pathname: "/auth", query: { tab: next } }, { scroll: false });
  };

  const locale = useLocale();
  const user = session.user;
  const { address } = user;
  const [company, setCompany] = useState(
    Boolean(user.company || user.companyId || user.taxId || user.vatId),
  );
  const [state, save, pending] = useActionState(
    saveAccountAction,
    {} as ActionState,
  );
  const [edited, setEdited] = useState(false);
  useToastAfter(pending, () => {
    if (edited || !state.result) return null;
    return state.result === "success"
      ? { type: "success", message: t("saved") }
      : { type: "error", message: t("saveFailed") };
  });
  const options = countries
    .map((code) => ({ code, label: t(`address.country.${code}`) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  const savedCountry = address?.country;
  const knownCountry = ["sk", "cz", ...countries].includes(savedCountry ?? "");

  function field(
    name: string,
    label: string,
    value?: string | null,
    autoComplete?: string,
  ) {
    return (
      <Field
        label={label}
        name={name}
        type={name === "phone" ? "tel" : "text"}
        required={name === "name"}
        autoComplete={autoComplete}
        defaultValue={value ?? ""}
      />
    );
  }

  return (
    <Tabs.Root value={tab} onValueChange={handleTab}>
      <Tabs.List>
        <Tabs.Trigger value="orders">
          <ShoppingBagIcon className="mr-2 size-4" /> {t("orders.tab")}
        </Tabs.Trigger>
        <Tabs.Trigger value="account">
          <UserIcon className="mr-2 size-4" /> {t("account")}
        </Tabs.Trigger>
        {connections.length > 0 && <Tabs.Trigger value="mcp">MCP</Tabs.Trigger>}
      </Tabs.List>
      {connections.length > 0 && (
        <Tabs.Content value="mcp">
          <Connections endpoints={connections} />
        </Tabs.Content>
      )}
      <Tabs.Content value="orders">
        {can(user, "backOffice") && (
          <Link href="/orders" className="text-link mt-3">
            {t("orders.manage")} →
          </Link>
        )}
        {children}
      </Tabs.Content>
      <Tabs.Content value="account">
        {alerts}
        <form
          action={save}
          onSubmit={() => setEdited(false)}
          onChange={() => setEdited(true)}
          className="grid gap-8 py-7"
        >
          <fieldset>
            <legend className="mb-3 text-xl font-bold">{t("contact")}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {field("name", t("name"), user.name, "name")}
              {field("phone", t("phone"), user.phone, "tel")}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-3 text-xl font-bold">
              {t("address.title")}
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {field(
                "street",
                t("address.street"),
                address?.street,
                "address-line1",
              )}
              {field(
                "additional",
                t("address.additional"),
                address?.additional,
                "address-line2",
              )}
              <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-3">
                {field("zip", t("address.zip"), address?.zip, "postal-code")}
                {field(
                  "city",
                  t("address.city"),
                  address?.city,
                  "address-level2",
                )}
              </div>
              <label className="grid content-start gap-1.5 text-sm font-semibold">
                <FieldLabel required={false}>
                  {t("address.country.title")}
                </FieldLabel>
                <select
                  className="input font-normal"
                  name="country"
                  autoComplete="country"
                  defaultValue={savedCountry || "none"}
                >
                  <option value="none">{t("address.selectCountry")}</option>
                  {savedCountry && !knownCountry && (
                    <option value={savedCountry}>{savedCountry}</option>
                  )}
                  <option value="sk">{t("address.country.sk")}</option>
                  <option value="cz">{t("address.country.cz")}</option>
                  {options.map(({ code, label }) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
          <div>
            <label className="inline-flex items-center gap-3 font-medium">
              <Switch
                checked={company}
                onCheckedChange={(checked) => {
                  setCompany(checked);
                  setEdited(true);
                }}
              />
              {t("company.switch")}
            </label>
            <fieldset disabled={!company} hidden={!company}>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {field(
                  "company",
                  t("company.name"),
                  user.company,
                  "organization",
                )}
                {field("companyId", t("company.id"), user.companyId)}
                {field("taxId", t("company.taxId"), user.taxId)}
                {field("vatId", t("company.vatId"), user.vatId)}
              </div>
            </fieldset>
          </div>
          <fieldset>
            <legend className="mb-1 text-xl font-bold">{t("emails")}</legend>
            {reminders && (
              <input type="hidden" name="remindersBefore" value="on" />
            )}
            <Reminders key={String(reminders)} agreed={reminders} />
          </fieldset>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              className="btn btn-main w-full sm:w-auto sm:px-8"
              disabled={pending}
              aria-busy={pending}
            >
              {t("save")}
            </button>
          </div>
        </form>
        <form
          action={logoutAction}
          className="border-t border-[var(--line)] pt-4"
        >
          <button
            type="submit"
            className="text-link gap-1.5 !text-[var(--muted)]"
          >
            <ArrowLeftEndOnRectangleIcon aria-hidden className="size-4" />
            {t("logout")}
          </button>
        </form>
      </Tabs.Content>
    </Tabs.Root>
  );
};

export default Account;
