"use client";

import { Dialog } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import { FieldLabel } from "@/components/field-label";
import { Action } from "@/components/workspace-ui";
import { useRouter } from "@/i18n/navigation";
import { addCustomerAction } from "./actions";

/** For customers who order by phone or in person. */
export default function AddCustomer({ sk }: { sk: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = (
    name: "name" | "email" | "phone",
    label: string,
    type: string,
    maxLength: number,
  ) => (
    <label className="grid gap-1.5 font-medium">
      <FieldLabel required={name !== "phone"}>{label}</FieldLabel>
      <input
        className="input font-normal"
        name={name}
        type={type}
        autoComplete="off"
        required={name !== "phone"}
        maxLength={maxLength}
      />
    </label>
  );
  return (
    <Dialog.Root onOpenChange={() => setError("")}>
      <Dialog.Trigger>
        <Action kind="main" type="button">
          {sk ? "Pridať zákazníka" : "Add customer"}
        </Action>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="28rem">
        <Dialog.Title>{sk ? "Nový zákazník" : "New customer"}</Dialog.Title>
        <Dialog.Description className="text-[var(--muted)]">
          {sk
            ? "Zatiaľ mu nič nepošleme. Účet bude jeho, keď sa prihlási rovnakým e-mailom."
            : "We won’t send anything yet. The account becomes theirs when they sign in with the same email."}
        </Dialog.Description>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const read = (key: string) => String(data.get(key) ?? "");
            start(async () => {
              const result = await addCustomerAction({
                name: read("name"),
                email: read("email"),
                phone: read("phone"),
              }).catch(() => "invalid" as const);
              if (typeof result === "object")
                return router.push({
                  pathname: "/users/[id]",
                  params: { id: result.id },
                });
              setError(
                result === "exists"
                  ? sk
                    ? "Zákazník s týmto e-mailom už existuje."
                    : "There already is a customer with this email."
                  : sk
                    ? "Skontrolujte meno, e-mail a telefón."
                    : "Check the name, email and phone.",
              );
            });
          }}
        >
          {field("name", sk ? "Meno" : "Name", "text", 160)}
          {field("email", "E-mail", "email", 254)}
          {field("phone", sk ? "Telefón" : "Phone", "tel", 32)}
          {error && (
            <p role="alert" className="text-[var(--danger)]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Dialog.Close>
              <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
            </Dialog.Close>
            <Action kind="main" type="submit" loading={pending}>
              {sk ? "Pridať" : "Add"}
            </Action>
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
