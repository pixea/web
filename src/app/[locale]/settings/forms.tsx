"use client";

import { Switch } from "@radix-ui/themes";
import { useState, useTransition, type ReactNode } from "react";
import { FieldLabel } from "@/components/field-label";
import { levelName } from "@/components/margin-level";
import { useToast } from "@/components/toast/toast";
import { Action, IconAction } from "@/components/workspace-ui";
import { TrashIcon } from "@heroicons/react/24/outline";
import { useRouter } from "@/i18n/navigation";
import { savePreferenceAction } from "@/shop/settings/preference-actions";
import {
  mailStages,
  marginLevel,
  preferences,
  type PreferenceKey,
  type Preferences,
} from "@/shop/settings/preferences";

type Props<K extends PreferenceKey> = {
  value: Preferences[K];
  revision: number;
  sk: boolean;
};

/** One setting with its own save button, which wakes up on a change. */
export function Setting<K extends PreferenceKey>({
  name,
  saved,
  value,
  revision,
  problem,
  sk,
  children,
}: {
  name: K;
  saved: Preferences[K];
  value: unknown;
  revision: number;
  /** What to fix before saving. */
  problem: string;
  sk: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const changed = JSON.stringify(saved) !== JSON.stringify(value);
  const valid = preferences[name].safeParse(value).success;
  return (
    <form
      noValidate
      className="grid gap-5"
      onChange={() => setError("")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return setError(problem);
        start(async () => {
          const result = await savePreferenceAction(
            name,
            value,
            revision,
          ).catch(() => "retry" as const);
          if (result === "saved") {
            show({ type: "success", message: sk ? "Uložené" : "Saved" });
            return router.refresh();
          }
          setError(
            result === "invalid"
              ? problem
              : result === "changed"
                ? sk
                  ? "Medzitým to zmenil niekto iný. Načítajte stránku znova."
                  : "Somebody else has changed this. Reload the page."
                : sk
                  ? "Uloženie sa nepodarilo. Skúste to znova."
                  : "Saving failed. Try again.",
          );
        });
      }}
    >
      {children}
      <div className="flex flex-wrap items-center justify-end gap-4">
        {error && (
          <p role="alert" className="font-medium text-[var(--danger)]">
            {error}
          </p>
        )}
        <Action type="submit" kind="main" loading={pending} disabled={!changed}>
          {sk ? "Uložiť" : "Save"}
        </Action>
      </div>
    </form>
  );
}

const clock = (minutes: number) =>
  String(Math.floor(minutes / 60)).padStart(2, "0") +
  ":" +
  String(minutes % 60).padStart(2, "0");
const minutes = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};

export function HoursForm({ value, revision, sk }: Props<"hours">) {
  const [hours, setHours] = useState(value);
  const time = (key: "opens" | "closes", label: string) => (
    <label className="grid gap-1.5 font-semibold">
      {label}
      <input
        type="time"
        className="input w-36 font-normal"
        value={Number.isFinite(hours[key]) ? clock(hours[key]) : ""}
        onChange={({ target }) =>
          setHours({ ...hours, [key]: minutes(target.value) })
        }
      />
    </label>
  );
  const edit = (index: number, change: Partial<(typeof hours.closed)[0]>) =>
    setHours({
      ...hours,
      closed: hours.closed.map((entry, i) =>
        i === index ? { ...entry, ...change } : entry,
      ),
    });
  return (
    <Setting
      name="hours"
      saved={value}
      value={hours}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Skontrolujte časy a dátumy. Koniec musí byť po začiatku."
          : "Check the times and dates. The end has to follow the start."
      }
    >
      <div className="card">
        <h3 className="text-lg font-semibold">
          {sk ? "Pondelok až piatok" : "Monday to Friday"}
        </h3>
        <div className="flex flex-wrap gap-4">
          {time("opens", sk ? "Od" : "From")}
          {time("closes", sk ? "Do" : "To")}
        </div>
        <p className="text-[var(--muted)]">
          {sk
            ? "Cez víkendy a štátne sviatky je zatvorené automaticky."
            : "Weekends and public holidays are closed automatically."}
        </p>
      </div>
      <div className="card">
        <h3 className="text-lg font-semibold">
          {sk ? "Ďalšie voľno" : "Other days off"}
        </h3>
        {hours.closed.length ? (
          <ul className="divide-y divide-[var(--line)]">
            {hours.closed.map((entry, index) => (
              <li
                key={index}
                className="flex flex-wrap items-end gap-3 py-3 first:pt-0"
              >
                {(["from", "to"] as const).map((key) => (
                  <label key={key} className="grid gap-1.5 font-semibold">
                    {key === "from" ? (sk ? "Od" : "From") : sk ? "Do" : "To"}
                    <input
                      type="date"
                      className="input w-40 font-normal"
                      value={entry[key]}
                      onChange={({ target }) =>
                        edit(index, {
                          [key]: target.value,
                          ...(key === "from" &&
                            entry.to < target.value && { to: target.value }),
                        })
                      }
                    />
                  </label>
                ))}
                <label className="grid min-w-0 flex-1 basis-40 gap-1.5 font-semibold">
                  <FieldLabel required={false}>
                    {sk ? "Prečo" : "Reason"}
                  </FieldLabel>
                  <input
                    className="input min-w-0 font-normal"
                    maxLength={60}
                    value={entry.note}
                    onChange={({ target }) =>
                      edit(index, { note: target.value })
                    }
                  />
                </label>
                <IconAction
                  type="button"
                  danger
                  label={sk ? "Odstrániť voľno" : "Remove days off"}
                  onClick={() =>
                    setHours({
                      ...hours,
                      closed: hours.closed.filter((_, i) => i !== index),
                    })
                  }
                >
                  <TrashIcon aria-hidden className="size-5" />
                </IconAction>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--muted)]">
            {sk ? "Žiadne nie je naplánované." : "None planned."}
          </p>
        )}
        <Action
          type="button"
          className="justify-self-start"
          disabled={hours.closed.length >= 40}
          onClick={() => {
            const today = new Date().toLocaleDateString("sv");
            setHours({
              ...hours,
              closed: [...hours.closed, { from: today, to: today, note: "" }],
            });
          }}
        >
          {sk ? "Pridať voľno" : "Add days off"}
        </Action>
      </div>
    </Setting>
  );
}

export function LimitsForm({ value, revision, sk }: Props<"limits">) {
  const [limits, setLimits] = useState(value);
  const rows = {
    new: sk ? "Skontrolovať do" : "Check within",
    processed: sk ? "Vyrobiť do" : "Produce within",
    prepared: sk ? "Odoslať do" : "Send within",
    delivery: sk ? "Doručiť do" : "Deliver within",
  };
  return (
    <Setting
      name="limits"
      saved={value}
      value={limits}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Zadajte celé hodiny od 1 do 240, alebo nechajte pole prázdne."
          : "Enter whole hours from 1 to 240, or leave the field empty."
      }
    >
      <div className="card !gap-0 divide-y divide-[var(--line)]">
        {(Object.keys(rows) as (keyof typeof rows)[]).map((key) => (
          <label
            key={key}
            className="flex flex-wrap items-center justify-between gap-3 py-3 font-semibold first:pt-0 last:pb-0"
          >
            {rows[key]}
            <span className="flex items-center gap-2 font-normal">
              <input
                type="number"
                min={1}
                max={240}
                className="input w-24 text-right"
                placeholder="–"
                value={limits[key] ?? ""}
                onChange={({ target }) =>
                  setLimits({
                    ...limits,
                    [key]: target.value === "" ? null : Number(target.value),
                  })
                }
              />
              {sk ? "hodín" : "hours"}
            </span>
          </label>
        ))}
      </div>
      <p className="text-[var(--muted)]">
        {sk
          ? "Počítajú sa len otváracie hodiny. Prázdne pole znamená bez limitu."
          : "Only opening hours count. An empty field means no limit."}
      </p>
    </Setting>
  );
}

export function MarginForm({ value, revision, sk }: Props<"margin">) {
  const [margin, setMargin] = useState(value);
  const valid = preferences.margin.safeParse(margin).success;
  const names = levelName(sk);
  const rows = {
    good: sk ? "Dobrá od" : "Good from",
    low: sk ? "Nízka pod" : "Low under",
  };
  return (
    <Setting
      name="margin"
      saved={value}
      value={margin}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Nízka marža musí mať menšie číslo ako dobrá."
          : "The low limit has to be smaller than the good one."
      }
    >
      <div className="card !gap-5">
        {(["good", "low"] as const).map((key) => (
          <div
            key={key}
            className="grid grid-cols-[1fr_auto] items-center gap-x-5 gap-y-1 sm:grid-cols-[6.5rem_1fr_auto]"
          >
            <span className="text-lg font-semibold">{rows[key]}</span>
            <input
              type="range"
              min={0}
              max={100}
              aria-label={rows[key] + (sk ? ", posuvník" : ", slider")}
              className="h-11 w-full cursor-pointer max-sm:col-span-2 max-sm:row-start-2"
              style={{
                accentColor: key === "good" ? "var(--ok)" : "var(--danger)",
              }}
              value={Number.isFinite(margin[key]) ? margin[key] : 0}
              onChange={({ target }) =>
                setMargin({ ...margin, [key]: Number(target.value) })
              }
            />
            <label className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={100}
                aria-label={rows[key] + (sk ? ", percent" : ", percent")}
                className="input w-20 text-right"
                value={Number.isFinite(margin[key]) ? margin[key] : ""}
                onChange={({ target }) =>
                  setMargin({
                    ...margin,
                    [key]: target.value === "" ? NaN : Number(target.value),
                  })
                }
              />
              %
            </label>
          </div>
        ))}
        {valid ? (
          <div className="flex h-9 overflow-hidden rounded-xl text-center text-sm font-semibold leading-9">
            {(
              [
                ["low", margin.low],
                ["middle", margin.good - margin.low],
                ["good", 100 - margin.good],
              ] as const
            ).map(([level, width]) => (
              <span
                key={level}
                className="margin-level !block !min-h-0 overflow-hidden !rounded-none !px-0"
                data-level={level}
                style={{ width: width + "%" }}
              >
                {width >= 12 && names[level]}
              </span>
            ))}
          </div>
        ) : (
          <p role="alert" className="font-semibold text-[var(--danger)]">
            {sk
              ? "Nízka marža musí mať menšie číslo ako dobrá."
              : "The low limit has to be smaller than the good one."}
          </p>
        )}
        {valid && (
          <ul
            aria-label={sk ? "Príklady" : "Examples"}
            className="flex flex-wrap gap-x-5 gap-y-2"
          >
            {[20, 50, 70].map((percent) => {
              const level = marginLevel(percent / 100, margin);
              return (
                <li key={percent} className="flex items-center gap-2">
                  <span className="margin-level" data-level={level}>
                    {percent} %
                  </span>
                  {names[level]}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Setting>
  );
}

export function PaymentsForm({
  value,
  revision,
  sk,
  account,
}: Props<"payments"> & { account: boolean }) {
  const [payments, setPayments] = useState(value);
  const rows = {
    transfer: [
      sk ? "Prevod na účet" : "Bank transfer",
      account
        ? sk
          ? "Platby sa párujú podľa variabilného symbolu."
          : "Payments are matched by their reference."
        : sk
          ? "Účet pre platby zatiaľ nie je nastavený."
          : "No bank account is set up yet.",
    ],
    collection: [
      sk ? "Dobierka a platba pri prevzatí" : "Cash on delivery and at pickup",
      sk
        ? "Zákazník zaplatí pri doručení alebo osobnom odbere."
        : "The customer pays on delivery or when collecting the order.",
    ],
  };
  return (
    <Setting
      name="payments"
      saved={value}
      value={payments}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Aspoň jeden funkčný spôsob platby musí zostať zapnutý."
          : "At least one working payment method has to stay on."
      }
    >
      <div className="card !gap-0 divide-y divide-[var(--line)]">
        {(["transfer", "collection"] as const).map((key) => (
          <label
            key={key}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <span>
              <span className="block font-semibold">{rows[key][0]}</span>
              <span className="text-[var(--muted)]">{rows[key][1]}</span>
            </span>
            <Switch
              size="3"
              checked={payments[key]}
              onCheckedChange={(on) => setPayments({ ...payments, [key]: on })}
            />
          </label>
        ))}
      </div>
    </Setting>
  );
}

export function MailsForm({
  value,
  revision,
  sk,
  usual,
  names,
}: Props<"mails"> & {
  /** What the emails say without a text of your own. */
  usual: Record<(typeof mailStages)[number], { sk: string; en: string }>;
  names: Record<(typeof mailStages)[number], string>;
}) {
  const [mails, setMails] = useState(value);
  return (
    <Setting
      name="mails"
      saved={value}
      value={mails}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Text môže mať najviac 400 znakov."
          : "A text can have at most 400 characters."
      }
    >
      {mailStages.map((stage) => (
        <fieldset key={stage} className="card">
          <legend className="sr-only">{names[stage]}</legend>
          <h3 aria-hidden className="text-lg font-semibold">
            {names[stage]}
          </h3>
          <div className="grid gap-4 md:grid-cols-2">
            {(["sk", "en"] as const).map((language) => (
              <label key={language} className="grid gap-1.5 font-semibold">
                {language === "sk"
                  ? sk
                    ? "Slovensky"
                    : "Slovak"
                  : sk
                    ? "Anglicky"
                    : "English"}
                <textarea
                  lang={language}
                  rows={4}
                  maxLength={400}
                  className="input h-auto py-2 font-normal"
                  placeholder={usual[stage][language]}
                  value={mails[stage][language]}
                  onChange={({ target }) =>
                    setMails({
                      ...mails,
                      [stage]: { ...mails[stage], [language]: target.value },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </Setting>
  );
}

export function RepliesForm({ value, revision, sk }: Props<"replies">) {
  const [replies, setReplies] = useState(value);
  const change = (i: number, next: Partial<(typeof replies)[number]>) =>
    setReplies(
      replies.map((reply, k) => (k === i ? { ...reply, ...next } : reply)),
    );
  return (
    <Setting
      name="replies"
      saved={value}
      value={replies}
      revision={revision}
      sk={sk}
      problem={
        sk
          ? "Každá odpoveď potrebuje názov a slovenský text."
          : "Every answer needs a name and a Slovak text."
      }
    >
      {replies.map((reply, i) => (
        <fieldset key={i} className="card">
          <legend className="sr-only">
            {reply.name || (sk ? "Nová odpoveď" : "New answer")}
          </legend>
          <div className="flex items-end gap-3">
            <label className="grid min-w-0 flex-1 gap-1.5 font-semibold">
              {sk ? "Názov" : "Name"}
              <input
                className="input font-normal"
                maxLength={60}
                value={reply.name}
                onChange={({ target }) => change(i, { name: target.value })}
              />
            </label>
            <IconAction
              type="button"
              label={
                (sk ? "Odstrániť odpoveď " : "Remove answer ") + reply.name
              }
              onClick={() => setReplies(replies.filter((_, k) => k !== i))}
            >
              <TrashIcon aria-hidden className="size-5" />
            </IconAction>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(["sk", "en"] as const).map((language) => (
              <label key={language} className="grid gap-1.5 font-semibold">
                <FieldLabel required={language === "sk"}>
                  {language === "sk"
                    ? sk
                      ? "Slovensky"
                      : "Slovak"
                    : sk
                      ? "Anglicky"
                      : "English"}
                </FieldLabel>
                <textarea
                  lang={language}
                  rows={5}
                  maxLength={1500}
                  className="input h-auto py-2 font-normal"
                  value={reply[language]}
                  onChange={({ target }) =>
                    change(i, { [language]: target.value })
                  }
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {replies.length < 20 && (
        <Action
          type="button"
          className="justify-self-start"
          onClick={() => setReplies([...replies, { name: "", sk: "", en: "" }])}
        >
          {sk ? "Pridať odpoveď" : "Add an answer"}
        </Action>
      )}
    </Setting>
  );
}
