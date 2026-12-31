"use client";

import { FieldLabel } from "@/components/field-label";
import { startTransition, useActionState, useState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { useTranslations } from "next-intl";
import type { User } from "@/db/schema";
import { saveUserAction } from "../actions";

type Profile = Omit<User, "cart" | "created" | "emailVerified">;

export default function UserForm({
  user,
  professional,
  verified,
}: {
  user: Profile;
  professional: boolean;
  verified: boolean;
}) {
  const t = useTranslations("Users");
  const auth = useTranslations("Auth");
  const countries = auth.raw("address.country") as Record<string, string>;
  const [state, action, pending] = useActionState(saveUserAction, {
    message: "",
  });
  const [changed, setChanged] = useState(false);
  const [role, setRole] = useState<"customer" | "professional" | "admin">(
    user.role === "admin"
      ? "admin"
      : professional
        ? "professional"
        : "customer",
  );
  const [benefits, setBenefits] = useState(professional);
  const access = role === "professional" || (role === "admin" && benefits);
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
        // The account keeps being a customer or admin. The professional
        // access travels next to it.
        data.set("role", role === "admin" ? "admin" : "customer");
        data.set("access", "1");
        if (access) data.set("professional", "yes");
        if (professional && !access && !window.confirm(t("downgrade"))) return;
        if (
          data.get("email") !== user.email &&
          !window.confirm(t("changeEmail"))
        )
          return;
        setChanged(false);
        startTransition(() => action(data));
      }}
    >
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="updated" value={user.updated} />
      <fieldset disabled={pending} className="grid gap-4 xs:grid-cols-2">
        <legend className="mb-3 text-lg font-semibold">{auth("basic")}</legend>
        {field("name", auth("name"), user.name)}
        <div className="grid content-start gap-1.5">
          <label className="contents" htmlFor="role">
            <FieldLabel required>{t("role")}</FieldLabel>
          </label>
          <select
            id="role"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
            className="h-10 rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal"
          >
            <option value="customer">{t("customer")}</option>
            <option value="professional" disabled={!verified && !professional}>
              {t("professional")}
            </option>
            <option value="admin">{t("admin")}</option>
          </select>
          <span className="font-normal text-gray-11">
            {!verified && !professional
              ? t("professionalUnverified")
              : role === "professional"
                ? t("professionalHint")
                : null}
          </span>
          {role === "admin" && (verified || professional) && (
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={benefits}
                onChange={(event) => setBenefits(event.target.checked)}
              />
              {t("alsoProfessional")}
            </label>
          )}
        </div>
        {field("email", t("email"), user.email, "email")}
        {field("phone", auth("phone"), user.phone, "tel")}
      </fieldset>
      <fieldset disabled={pending} className="grid gap-4 xs:grid-cols-2">
        <legend className="mb-3 w-full border-t border-gray-6 pt-5 text-lg font-semibold">
          {auth("address.title")}
        </legend>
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
            className="h-10 rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal"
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
      <fieldset disabled={pending} className="grid gap-4 xs:grid-cols-2">
        <legend className="mb-3 w-full border-t border-gray-6 pt-5 text-lg font-semibold">
          {t("company")}
        </legend>
        {field("company", auth("company.name"), user.company)}
        {field("companyId", auth("company.id"), user.companyId)}
        {field("taxId", auth("company.taxId"), user.taxId)}
        {field("vatId", auth("company.vatId"), user.vatId)}
      </fieldset>
      <details className="border-t border-gray-6 pt-4">
        <summary className="mb-3 cursor-pointer text-blue-11">
          {t("image")}
        </summary>
        {field("image", "URL", user.image)}
      </details>
      <div className="flex items-center justify-between gap-4 border-t border-gray-6 pt-5">
        <span
          role={state.result === "error" ? "alert" : "status"}
          className="text-red-12"
        >
          {!changed && !pending && state.result === "error" && t(state.message)}
        </span>
        <Button type="submit" size="3" disabled={saved} loading={pending}>
          {t(saved ? "saved" : "save")}
        </Button>
      </div>
    </form>
  );
}
