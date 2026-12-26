"use client";

import { Button, RadioCards } from "@radix-ui/themes";
import {
  BuildingStorefrontIcon,
  HomeIcon,
  MapPinIcon,
} from "@heroicons/react/24/outline";
import { useState, type FormEvent } from "react";
import { Link, useRouter } from "@/i18n/routing";
import { Field } from "../field";
import { EmptyOrder, h1, h2, mainButton, Steps, textLink } from "../parts";
import { useCopy, useDesign, type Method } from "../state";

const methods = [
  ["point", MapPinIcon],
  ["courier", HomeIcon],
  ["shop", BuildingStorefrontIcon],
] as const;
type FieldName = "name" | "email" | "phone" | "address";

export default function DeliveryScreen() {
  const { t } = useCopy();
  const { lines, details, setDetails } = useDesign();
  const router = useRouter();
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Same order as on screen, so focus lands on the first gap.
    const required: FieldName[] = ["name", "email", "phone"];
    if (details.method !== "shop") required.unshift("address");
    const next: typeof errors = {};
    for (const name of required)
      if (!details[name].trim()) next[name] = t.delivery.required;
    if (!next.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.email.trim()))
      next.email = t.delivery.invalidEmail;
    setErrors(next);
    const first = required.find((name) => next[name]);
    if (first) {
      event.currentTarget.querySelector<HTMLElement>(`[name=${first}]`)?.focus();
      return;
    }
    setDetails({ complete: true });
    router.push("/design/check");
  };

  const field = (name: FieldName) => ({
    name,
    value: details[name],
    error: errors[name],
    onChange: (event: { target: { value: string } }) => {
      setDetails({ [name]: event.target.value, complete: false });
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  return (
    <>
      <Steps current={1} />
      <h1 className={h1 + " mb-6"}>{t.delivery.title}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : (
        <form noValidate onSubmit={submit} className="flex max-w-2xl flex-col gap-8">
          <RadioCards.Root
            aria-label={t.delivery.title}
            columns="1"
            gap="3"
            value={details.method}
            onValueChange={(method) => {
              // An address and a pickup point are different answers.
              setDetails({ method: method as Method, address: "", complete: false });
              setErrors({});
            }}
          >
            {methods.map(([id, Icon]) => (
              <RadioCards.Item
                key={id}
                value={id}
                className="justify-start gap-4 text-left data-[state=checked]:bg-blue-3"
              >
                <Icon aria-hidden className="size-7 shrink-0 text-blue-11" />
                <span className="flex flex-1 flex-col">
                  <strong className="text-lg">{t.delivery.methods[id][0]}</strong>
                  <span className="text-base">{t.delivery.methods[id][1]}</span>
                  <span className="text-base text-gray-11">{t.delivery.price}</span>
                </span>
              </RadioCards.Item>
            ))}
          </RadioCards.Root>
          {details.method === "point" && (
            <Field
              label={t.delivery.point}
              hint={t.delivery.pointHint}
              {...field("address")}
            />
          )}
          {details.method === "courier" && (
            <Field
              label={t.delivery.address}
              autoComplete="street-address"
              {...field("address")}
            />
          )}
          <section className="flex flex-col gap-5">
            <h2 className={h2}>{t.delivery.contact}</h2>
            <Field label={t.delivery.name} autoComplete="name" {...field("name")} />
            <Field
              label={t.delivery.email}
              type="email"
              autoComplete="email"
              {...field("email")}
            />
            <Field
              label={t.delivery.phone}
              type="tel"
              autoComplete="tel"
              {...field("phone")}
            />
          </section>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button type="submit" size="4" className={mainButton}>
              {t.delivery.next}
            </Button>
            <Link href="/design/order" className={textLink}>
              {t.delivery.back}
            </Link>
          </div>
        </form>
      )}
    </>
  );
}
