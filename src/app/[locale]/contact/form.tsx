"use client";

import { ArrowRightIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { Link } from "@/i18n/navigation";
import { sendInquiry } from "./actions";

const fields = ["email", "order", "message"] as const;
type Field = (typeof fields)[number];
type Result = Awaited<ReturnType<typeof sendInquiry>>;

export default function ContactForm({ preview }: { preview: boolean }) {
  const t = useTranslations("Contact");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<Result>();
  const [errors, setErrors] = useState<Field[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const requestId = useRef<string | null>(null);
  const sent = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = form.current;
    if (!element) return;
    const key = "pixea:contact";
    try {
      const draft = sessionStorage.getItem(key);
      if (draft) {
        sessionStorage.removeItem(key);
        const { time, values, id } = JSON.parse(draft);
        if (Date.now() - time < 60000) {
          for (const name of fields)
            (element.elements.namedItem(name) as HTMLInputElement).value =
              values[name];
          requestId.current = id;
        }
      }
    } catch {}
    function remember(event: MouseEvent) {
      if (
        !element?.isConnected ||
        !(event.target instanceof Element) ||
        !event.target.closest("a[lang]") ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      const values = Object.fromEntries(new FormData(element));
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({ time: Date.now(), values, id: requestId.current }),
        );
      } catch {}
    }
    document.addEventListener("click", remember);
    return () => document.removeEventListener("click", remember);
  }, []);

  useEffect(() => {
    if (result === "sent") sent.current?.focus();
  }, [result]);

  if (result === "sent")
    return (
      <div
        ref={sent}
        tabIndex={-1}
        role="status"
        className="flex flex-col items-start gap-4"
      >
        <CheckCircleIcon className="size-10 text-[var(--ok)]" aria-hidden />
        <h2>{t("sent")}</h2>
        <p>{t("reply")}</p>
        <Link href="/" className="btn btn-quiet">
          {t("home")}
        </Link>
      </div>
    );

  function input(name: Field) {
    return {
      name,
      id: name,
      className: "input",
      required: name !== "order",
      readOnly: pending,
      "aria-invalid": errors.includes(name) || undefined,
      "aria-describedby": errors.includes(name) ? name + "-error" : undefined,
    };
  }

  return (
    <>
      <h2 className="mb-6">{t("write")}</h2>
      <form
        ref={form}
        method="post"
        noValidate
        className="grid gap-5 sm:grid-cols-2"
        onInput={(event) => {
          const name = (event.target as HTMLInputElement).name;
          requestId.current = null;
          setErrors((current) => current.filter((key) => key !== name));
          setResult(undefined);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const element = event.currentTarget;
          const invalid = fields.filter((name) => {
            const field = element.elements.namedItem(name) as HTMLInputElement;
            return (
              !field.validity.valid || (field.required && !field.value.trim())
            );
          });
          setErrors(invalid);
          if (invalid.length) {
            (
              element.elements.namedItem(invalid[0]) as HTMLInputElement
            ).focus();
            return;
          }
          const data = new FormData(element);
          requestId.current ??= crypto.randomUUID();
          data.set("id", requestId.current);
          setResult(undefined);
          start(async () => {
            try {
              setResult(await sendInquiry(data));
            } catch {
              setResult("failed");
            }
          });
        }}
      >
        {fields.map((name) => (
          <div
            key={name}
            className={name === "message" ? "sm:col-span-2" : undefined}
          >
            <label htmlFor={name} className="mb-1.5 block font-semibold">
              {t(name)}
              {name === "order" && (
                <span className="font-normal text-sm text-gray-11">
                  {" "}
                  {t("optional")}
                </span>
              )}
            </label>
            {name === "message" ? (
              <textarea {...input(name)} maxLength={3000} rows={7} />
            ) : name === "order" ? (
              <input
                {...input(name)}
                inputMode="numeric"
                pattern="[0-9]{1,10}"
                maxLength={10}
              />
            ) : (
              <input
                {...input(name)}
                type="email"
                autoComplete="email"
                maxLength={254}
              />
            )}
            {errors.includes(name) && (
              <p
                role="alert"
                className="mt-1 text-sm font-medium text-[var(--danger)]"
                id={name + "-error"}
              >
                {t("errors." + name)}
              </p>
            )}
          </div>
        ))}
        {result && (
          <p
            role="alert"
            className={
              "sm:col-span-2 " +
              (result === "preview" ? "text-gray-11" : "text-[var(--danger)]")
            }
          >
            {t(result)}
          </p>
        )}
        <button
          className="btn btn-main sm:justify-self-start"
          type="submit"
          disabled={pending}
        >
          {pending
            ? t("sending")
            : result === "failed"
              ? t("retry")
              : t("send")}
          <ArrowRightIcon className="size-5" aria-hidden />
        </button>
        {preview && !result && (
          <p className="text-sm text-gray-11 sm:col-span-2">{t("preview")}</p>
        )}
      </form>
    </>
  );
}
