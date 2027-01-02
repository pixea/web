"use client";

import { accountRoles, type AccountRole } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import { startTransition, useActionState, useState } from "react";
import { Action } from "@/components/workspace-ui";
import { TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { User } from "@/db/schema";
import { saveUserAction } from "../actions";

type Profile = Omit<
  User,
  "cart" | "created" | "emailVerified" | "role" | "roles"
> & {
  roles: AccountRole[];
};

export default function UserForm({
  user,
  verified,
  mcpBeta,
}: {
  user: Profile;
  verified: boolean;
  mcpBeta: boolean;
}) {
  const t = useTranslations("Users");
  const role = useTranslations("Header.role");
  const [selected, setSelected] = useState(user.roles);
  const [invited, setInvited] = useState(mcpBeta);
  const [email, setEmail] = useState(user.email);
  const removing =
    user.roles.includes("photographer") && !selected.includes("photographer");
  const available = !!verified && user.email === email;
  const auth = useTranslations("Auth");
  const countries = auth.raw("address.country") as Record<string, string>;
  const [state, action, pending] = useActionState(saveUserAction, {
    message: "",
  });
  const [changed, setChanged] = useState(false);
  const saved = !changed && !pending && state.result === "success";
  const field = (
    name: string,
    label: string,
    value?: string | null,
    type: "text" | "email" | "tel" = "text",
  ) => (
    <label className="grid min-w-0 gap-1.5">
      <FieldLabel required={type === "email"}>{label}</FieldLabel>
      <TextField.Root
        size="3"
        name={name}
        type={type}
        required={type === "email"}
        defaultValue={value ?? ""}
        onChange={
          type === "email"
            ? (event) => setEmail(event.target.value.trim())
            : undefined
        }
      />
    </label>
  );
  return (
    <form
      className="mt-7 space-y-6 text-sm font-medium [&_input]:font-normal"
      autoComplete="off"
      onChange={() => setChanged(true)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        if (
          data.get("email") !== user.email &&
          !window.confirm(t("changeEmail"))
        )
          return;
        if (removing && !window.confirm(t("revoke"))) return;
        if (
          mcpBeta &&
          !(available && invited) &&
          !window.confirm(t("removeBeta"))
        )
          return;
        setChanged(false);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="updated" value={user.updated} />
      <fieldset disabled={pending} className="card !gap-4">
        <legend>{t("role")}</legend>
        <input type="hidden" name="roles" value="customer" />
        <div className="grid gap-3 md:grid-cols-3">
          {accountRoles.map((key) => {
            const active = selected.includes(key);
            const locked = key === "customer" || (!available && !active);
            return (
              <label
                key={key}
                className={`rounded-2xl border p-4 has-[:focus-visible]:outline ${locked ? "" : "cursor-pointer"} ${active ? "border-blue-9 bg-[var(--tint)]" : "border-gray-6 hover:bg-gray-2"}`}
              >
                <span className="flex items-center gap-2 text-base font-semibold">
                  {role(key)}
                  <input
                    type="checkbox"
                    className="ml-auto size-5 accent-[var(--action)]"
                    aria-label={role(key)}
                    name="roles"
                    value={key}
                    disabled={locked}
                    checked={active}
                    onChange={() =>
                      setSelected(
                        active
                          ? selected.filter((r) => r !== key)
                          : [...selected, key],
                      )
                    }
                  />
                </span>
                <span className="mt-2 block font-normal text-gray-11">
                  {t("permissions." + key)}
                </span>
                {key !== "customer" && !available && (
                  <span className="mt-1 block text-red-11">
                    {t("verifiedRequired")}
                  </span>
                )}
              </label>
            );
          })}
        </div>
        {removing && (
          <p role="alert" className="mt-3 text-red-11">
            {t("revoke")}
          </p>
        )}
      </fieldset>
      <fieldset disabled={pending} className="card">
        <legend>{t("beta")}</legend>
        <input
          type="hidden"
          name="mcpBeta"
          value={String(available && invited)}
        />
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-[var(--action)]"
            disabled={!available}
            checked={available && invited}
            onChange={(e) => setInvited(e.target.checked)}
          />
          {t("inviteBeta")}
        </label>
        <p className="ml-8 mt-1 font-normal text-[var(--muted)]">
          {available ? t("betaHint") : t("betaVerified")}
        </p>
        {mcpBeta && !(available && invited) && (
          <p className="ml-8 mt-2 text-[var(--danger)]" role="alert">
            {t("removeBeta")}
          </p>
        )}
      </fieldset>
      <fieldset disabled={pending} className="card !gap-4 xs:grid-cols-2">
        <legend>{auth("basic")}</legend>
        {field("name", auth("name"), user.name)}
        {field("email", t("email"), user.email, "email")}
        {field("phone", auth("phone"), user.phone, "tel")}
      </fieldset>
      <fieldset disabled={pending} className="card !gap-4 xs:grid-cols-2">
        <legend>{auth("address.title")}</legend>
        {field("street", auth("address.street"), user.address?.street)}
        {field(
          "additional",
          auth("address.additional"),
          user.address?.additional,
        )}
        {field("city", auth("address.city"), user.address?.city)}
        {field("zip", auth("address.zip"), user.address?.zip)}
        <label className="grid gap-1.5">
          <FieldLabel required={false}>
            {auth("address.country.title")}
          </FieldLabel>
          <select
            name="country"
            defaultValue={user.address?.country ?? ""}
            className="input font-normal"
          >
            <option value="">{auth("address.country.none")}</option>
            {user.address?.country &&
              !Object.hasOwn(countries, user.address.country) && (
                <option>{user.address.country}</option>
              )}
            {Object.keys(countries)
              .filter((code) => code.length === 2)
              .map((code) => (
                <option key={code} value={code}>
                  {auth("address.country." + code)}
                </option>
              ))}
          </select>
        </label>
      </fieldset>
      <fieldset disabled={pending} className="card !gap-4 xs:grid-cols-2">
        <legend>{t("company")}</legend>
        {field("company", auth("company.name"), user.company)}
        {field("companyId", auth("company.id"), user.companyId)}
        {field("taxId", auth("company.taxId"), user.taxId)}
        {field("vatId", auth("company.vatId"), user.vatId)}
      </fieldset>
      <details className="px-5">
        <summary className="mb-3 cursor-pointer text-blue-11">
          {t("image")}
        </summary>
        {field("image", "URL", user.image)}
      </details>
      {/* Stays above the phone's bottom menu. */}
      <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-[1] flex items-center justify-between gap-4 border-t border-[var(--line)] bg-[var(--page)] py-3 lg:bottom-0">
        <span
          role={state.result === "error" ? "alert" : "status"}
          className="text-red-12"
        >
          {!changed && !pending && state.result === "error" && t(state.message)}
        </span>
        <Action
          kind="main"
          type="submit"
          disabled={saved || (!available && selected.length > 1)}
          loading={pending}
        >
          {t(saved ? "saved" : "save")}
        </Action>
      </div>
    </form>
  );
}
