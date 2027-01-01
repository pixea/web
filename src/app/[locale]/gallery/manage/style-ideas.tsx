"use client";

import { useRef, useState, type RefObject } from "react";
import {
  CheckIcon,
  SparklesIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Button, Dialog, TextField } from "@radix-ui/themes";
import { suggestStyles } from "@/studios/brand";
import { colour, theme } from "@/studios/identity";
import type { StyleOption, StyleResult } from "@/studios/style-options";
import {
  LivePreview,
  StyleFields,
  typeName,
  type Draft,
  type PreviewContext,
} from "./style-fields";

type Failure = Extract<StyleResult, { error: string }>["error"];
type Props = PreviewContext & {
  name: string;
  website: string;
  file: RefObject<HTMLInputElement | null>;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  disabled: boolean;
  apply: (draft: Draft) => void;
};

function errorText(error: Failure, sk: boolean) {
  switch (error) {
    case "limited":
      return sk
        ? "Príliš veľa žiadostí. Skúste to o minútu."
        : "Too many requests. Try again in a minute.";
    case "logo":
      return sk
        ? "Logo sa nepodarilo prečítať. Skúste iný súbor."
        : "We couldn’t read the logo. Try another image.";
    case "website":
      return sk
        ? "Web sa nepodarilo prečítať. Skontrolujte adresu alebo nahrajte logo."
        : "We couldn’t read the homepage. Check the address or add a logo.";
    case "source":
      return sk
        ? "Pridajte logo alebo web štúdia."
        : "Add a logo or studio website first.";
    case "unavailable":
      return sk
        ? "AI teraz nie je dostupná. Skúste to znova alebo upravte vzhľad ručne."
        : "AI styles are unavailable right now. Try again or continue with the manual controls.";
  }
}

export default function StyleIdeas({
  name,
  website,
  file,
  busy,
  setBusy,
  disabled,
  apply,
  ...context
}: Props) {
  const { sk, image } = context;
  const [original, setOriginal] =
    useState<Extract<StyleResult, { options: StyleOption[] }>>();
  const [ideas, setIdeas] = useState<StyleOption[]>([]);
  const [selected, select] = useState(0);
  const [error, setError] = useState<Failure>();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = ideas[selected];

  async function generate() {
    if (busy) return;
    const input = new FormData();
    input.set("website", website);
    input.set("name", name);
    const upload = file.current?.files?.[0];
    if (upload) input.set("logo", upload);
    else if (image) input.set("savedLogo", "1");
    setBusy(true);
    setError(undefined);
    try {
      const result = await suggestStyles(input);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setOriginal(result);
      setIdeas(result.options);
      select(0);
      setOpen(true);
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  }
  function change(update: Partial<Draft>) {
    setIdeas((existing) =>
      existing.map((option, i) =>
        i === selected ? { ...option, ...update } : option,
      ),
    );
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-2xl border border-gray-6 bg-gray-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          ref={trigger}
          type="button"
          size="3"
          variant="outline"
          disabled={disabled || (!website && !image)}
          loading={busy}
          onClick={() => (original ? setOpen(true) : generate())}
        >
          <SparklesIcon className="size-5" aria-hidden />
          {original
            ? sk
              ? "Porovnať štýly"
              : "Compare styles"
            : sk
              ? "Navrhnúť 3 štýly s AI"
              : "Suggest 3 styles with AI"}
        </Button>
        {original && (
          <Button
            type="button"
            disabled={busy || disabled}
            variant="soft"
            onClick={generate}
          >
            {sk ? "Nové návrhy" : "New ideas"}
          </Button>
        )}
      </div>
      <p className="text-sm text-gray-11">
        {sk
          ? "Na požiadanie odošleme do OpenAI názov štúdia, zmenšené logo a vybrané texty a štýly z verejnej stránky, ak ich zadáte. Fotografie z galérií neodosielame."
          : "On request, we send OpenAI the studio name, a resized logo and selected text and styles from the public homepage, where provided. Gallery photos stay private."}
      </p>
      {busy && (
        <p role="status" className="text-sm">
          {sk ? "Pripravujeme tri štýly…" : "Preparing three studio styles…"}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-11">
          {errorText(error, sk)}
        </p>
      )}
      {original && current && (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Content
            className="shop"
            maxWidth="1120px"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus();
            }}
          >
            <div className="flex items-start gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                <Dialog.Title size={{ initial: "5", sm: "7" }} mb="0">
                  {sk ? "Vyberte si štýl štúdia" : "Choose a studio style"}
                </Dialog.Title>
                <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-[var(--tint)] px-3 py-1.5 text-sm font-medium text-blue-11">
                  <SparklesIcon aria-hidden className="size-4 shrink-0" />
                  <span className="break-all">
                    {[original.logo ? "Logo" : null, original.website]
                      .filter(Boolean)
                      .join(" + ")}
                  </span>
                </span>
              </div>
              <Dialog.Close>
                <button
                  type="button"
                  className="grid size-10 shrink-0 place-items-center rounded-full text-gray-11 hover:bg-gray-3"
                  aria-label={sk ? "Zavrieť" : "Close"}
                >
                  <XMarkIcon aria-hidden className="size-6" />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description size="2" className="mt-2 text-gray-11">
              {sk
                ? "Porovnajte tri návrhy. Každý si pri prepínaní zachová vaše úpravy."
                : "Compare three ideas. Your edits stay with each option as you switch."}
            </Dialog.Description>
            {website && !original.website && (
              <p role="status" className="mt-2 text-sm text-gray-11">
                {sk
                  ? "Web sa nepodarilo načítať. Návrhy vychádzajú len z loga."
                  : "We couldn’t read the homepage. These ideas use only the logo."}
              </p>
            )}
            <div className="my-4 grid gap-2 md:my-6 md:grid-cols-3 md:gap-4">
              {ideas.map((idea, i) => (
                <button
                  type="button"
                  key={i}
                  style={theme(idea)}
                  aria-pressed={i === selected}
                  onClick={() => select(i)}
                  className="studio-preview relative flex min-h-12 min-w-0 items-center justify-between gap-2 rounded-xl border border-gray-6 px-3 py-2 pr-9 text-left hover:shadow-sm aria-pressed:ring-2 aria-pressed:ring-[var(--action)] md:grid md:p-4 md:pr-10"
                >
                  <span className="studio-title min-w-0 break-words text-base leading-tight text-[var(--link)] md:text-2xl">
                    {idea.title}
                  </span>
                  <span className="flex min-w-0 max-w-[55%] items-center gap-1.5 text-xs text-gray-11 md:max-w-none md:text-sm">
                    {[idea.accent, idea.background].map((c, index) => (
                      <span
                        key={index}
                        aria-hidden
                        className="size-4 shrink-0 rounded-full border border-gray-7 md:size-5"
                        style={{
                          backgroundColor: colour.test(c) ? c : undefined,
                        }}
                      />
                    ))}
                    <span className="min-w-0">
                      {typeName(idea.typography, sk)}
                    </span>
                  </span>
                  <span
                    className={`absolute right-2 grid size-5 place-items-center rounded-full border md:right-3 md:top-3 ${i === selected ? "border-transparent bg-[var(--action)] text-[var(--on-action)]" : "border-gray-7 bg-gray-1"}`}
                  >
                    {i === selected && (
                      <CheckIcon aria-hidden className="size-4" />
                    )}
                  </span>
                </button>
              ))}
            </div>
            <div className="grid items-start gap-4 md:grid-cols-[1.25fr_1fr] md:gap-8">
              <LivePreview {...context} draft={current} />
              <div className="grid min-w-0 gap-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2>{sk ? "Doladiť štýl" : "Fine-tune this style"}</h2>
                  <button
                    type="button"
                    className="min-h-9 text-sm font-medium text-blue-11 hover:underline"
                    onClick={() => change(original.options[selected])}
                  >
                    {sk ? "Obnoviť štýl" : "Reset style"}
                  </button>
                </div>
                <p
                  aria-live="polite"
                  className="break-words text-sm text-gray-11"
                >
                  {current.reason}
                </p>
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                  {sk ? "Názov štúdia" : "Studio name"}
                  <TextField.Root
                    size="3"
                    maxLength={60}
                    value={current.name}
                    onChange={(e) => change({ name: e.target.value })}
                  />
                </label>
                <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                  {sk ? "Krátky popis" : "Tagline"}
                  <TextField.Root
                    size="3"
                    maxLength={100}
                    value={current.tagline}
                    onChange={(e) => change({ tagline: e.target.value })}
                  />
                </label>
                <StyleFields
                  key={selected}
                  sk={sk}
                  draft={current}
                  change={change}
                />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-6 pt-4">
              <p className="text-sm text-gray-11">
                {sk
                  ? "Zmeny sa zverejnia až po uložení."
                  : "Only Save publishes your changes."}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Dialog.Close>
                  <Button type="button" variant="soft" color="gray" size="3">
                    {sk ? "Zrušiť" : "Cancel"}
                  </Button>
                </Dialog.Close>
                <Button
                  type="button"
                  size="3"
                  disabled={
                    !colour.test(current.accent) ||
                    !colour.test(current.background)
                  }
                  onClick={() => {
                    apply(current);
                    setOpen(false);
                  }}
                >
                  {sk ? "Použiť v návrhu" : "Apply to draft"}
                </Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Root>
      )}
    </div>
  );
}
