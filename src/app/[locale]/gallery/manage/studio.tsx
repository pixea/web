"use client";

import { Action } from "@/components/workspace-ui";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import Image from "next/image";
import { TextField } from "@radix-ui/themes";
import {
  ArrowUpTrayIcon,
  ArrowUpRightIcon,
  GlobeAltIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { LivePreview, StyleFields, typeName, type Draft } from "./style-fields";
import StyleIdeas from "./style-ideas";
import { useToastAfter } from "@/components/toast/toast";
import { saveStudio, suggestBrand } from "@/studios/brand";
import {
  defaultStudioColours,
  homepage,
  logoColours,
  type Identity,
  type Suggestions,
} from "@/studios/identity";

type Props = Identity & {
  sk: boolean;
  slug: string | null;
  root: string;
  preview: boolean;
  name: string | null;
  logo: boolean;
  phone: string | null;
  signature: string | null;
};

function samples(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return [];
  context.drawImage(image, 0, 0, 96, 96);
  return logoColours(context.getImageData(0, 0, 96, 96).data);
}

export default function Studio(props: Props) {
  const { sk, slug, root, logo } = props;
  const [status, submit, pending] = useActionState(saveStudio, "");
  const [, save] = useTransition();
  const [studio, setStudio] = useState(props.name ?? "");
  const [address, setAddress] = useState(slug ?? "");
  const [tagline, setTagline] = useState(props.tagline ?? "");
  const [website, setWebsite] = useState(props.website ?? "");
  const [accent, setAccent] = useState(
    props.accent ?? defaultStudioColours.accent,
  );
  const [background, setBackground] = useState(
    props.background ?? defaultStudioColours.background,
  );
  const [type, setType] = useState(props.typography ?? "modern");
  const [logoUrl, setLogoUrl] = useState("");
  const [remove, setRemove] = useState(false);
  const [palette, setPalette] = useState<string[]>([]);
  const [badLogo, setBadLogo] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions | null>();
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [generating, setGenerating] = useState(false);
  const [applied, setApplied] = useState(false);
  const image = logoUrl || (logo && !remove ? "/api/studio/logo?mine" : "");
  const url = homepage(website);
  const context = { sk, image: badLogo ? "" : image, address, root };
  const draft = { name: studio, tagline, accent, background, typography: type };
  function changeDraft(next: Partial<Draft>) {
    if (next.name !== undefined) setStudio(next.name);
    if (next.tagline !== undefined) setTagline(next.tagline);
    if (next.accent !== undefined) setAccent(next.accent);
    if (next.background !== undefined) setBackground(next.background);
    if (next.typography !== undefined) setType(next.typography);
  }
  const uploadError = sk
    ? "Skontrolujte veľkosť a formát loga."
    : "Check the size and format of the logo.";
  useEffect(
    () => () => {
      if (logoUrl) URL.revokeObjectURL(logoUrl);
    },
    [logoUrl],
  );
  useToastAfter(pending, () => {
    if (!status) return null;
    if (status === "saved") {
      if (file.current) file.current.value = "";
      setRemove(false);
      setApplied(false);
      return { type: "success", message: sk ? "Uložené" : "Saved" };
    }
    return {
      type: "error",
      message:
        status === "taken"
          ? sk
            ? "Zvoľte inú adresu štúdia."
            : "Choose a different studio address."
          : status === "logo"
            ? uploadError
            : sk
              ? "Skontrolujte zadané údaje."
              : "Check the details and retry.",
    };
  });
  async function inspect() {
    if (!url) return;
    setReading(true);
    try {
      const hints = await suggestBrand(url);
      setSuggestions(
        hints &&
          (hints.name ||
            hints.tagline ||
            hints.colours.length ||
            hints.typography)
          ? hints
          : null,
      );
    } catch {
      setSuggestions(null);
    } finally {
      setReading(false);
    }
  }
  function swatches(colours: string[]) {
    return (
      <div className="flex flex-wrap gap-2">
        {colours.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={
              (sk ? "Použiť ako farbu značky " : "Use as accent ") + c
            }
            title={c}
            aria-pressed={accent.toLowerCase() === c}
            onClick={() => setAccent(c)}
            className="size-9 rounded-full border border-gray-7 aria-pressed:ring-2 aria-pressed:ring-offset-2 aria-pressed:ring-blue-9"
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    );
  }
  return (
    <form
      id="studio"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        save(() => submit(data));
      }}
      className="grid gap-8 md:grid-cols-2 md:gap-10"
    >
      <fieldset disabled={pending || generating} className="min-w-0 space-y-5">
        <legend className="mb-4 text-lg font-semibold">
          {sk ? "Značka štúdia" : "Studio identity"}
        </legend>
        <label className="grid gap-1.5 font-medium">
          {sk ? "Názov štúdia" : "Studio name"}
          <TextField.Root
            size="3"
            name="name"
            required
            maxLength={60}
            value={studio}
            onChange={(e) => setStudio(e.target.value)}
          />
        </label>
        <label className="grid gap-1.5 font-medium">
          {sk ? "Krátky popis" : "Tagline"}
          <TextField.Root
            size="3"
            name="tagline"
            maxLength={100}
            value={tagline}
            placeholder={
              sk ? "Rodinná fotografia · Košice" : "Family photography · Košice"
            }
            onChange={(e) => setTagline(e.target.value)}
          />
        </label>
        <label className="grid gap-1.5 font-medium">
          {sk
            ? "Telefón pre klientov (nepovinné)"
            : "Phone for clients (optional)"}
          <TextField.Root
            size="3"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={32}
            pattern="\+?[\d \(\)\/\-]{6,32}"
            defaultValue={props.phone ?? ""}
          />
          <span className="text-sm font-normal text-gray-11">
            {sk
              ? "Uvidia ho hore v galérii."
              : "Shown at the top of galleries."}
          </span>
        </label>
        <label className="grid gap-1.5 font-medium">
          {sk
            ? "Podpis v správach (nepovinné)"
            : "Message signature (optional)"}
          <textarea
            className="input min-h-20 font-normal"
            name="signature"
            maxLength={300}
            defaultValue={props.signature ?? ""}
          />
          <span className="text-sm font-normal text-gray-11">
            {sk
              ? "Pridá sa na koniec správy s odkazom na galériu."
              : "Added to the end of the message with a gallery link."}
          </span>
        </label>
        {slug ? (
          <div>
            <p className="mb-1 font-medium">
              {sk ? "Adresa štúdia" : "Studio address"}
            </p>
            {props.preview ? (
              <span className="break-all">
                {slug}.{root}
              </span>
            ) : (
              <a
                className="text-link break-all"
                href={`//${slug}.${root}/${sk ? "sk" : "en"}`}
              >
                {slug}.{root}{" "}
                <ArrowUpRightIcon className="inline size-4" aria-hidden />
              </a>
            )}
          </div>
        ) : (
          <label className="grid gap-1.5 font-medium">
            {sk
              ? "Verejná adresa štúdia (nepovinné)"
              : "Public studio address (optional)"}
            <TextField.Root
              size="3"
              name="slug"
              minLength={3}
              maxLength={30}
              value={address}
              placeholder="lipa"
              onChange={(e) => setAddress(e.target.value.toLowerCase())}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            >
              <TextField.Slot side="right">.{root}</TextField.Slot>
            </TextField.Root>
            <span className="text-sm font-normal text-gray-11">
              {sk
                ? "Adresa je trvalá. Galérie ostanú súkromné."
                : "This address is permanent. Galleries stay private."}
            </span>
          </label>
        )}
        <div className="border-t border-gray-6 pt-5">
          <h2>{sk ? "Návrhy vzhľadu" : "Brand suggestions"}</h2>
          <p className="mt-1 text-sm text-gray-11">
            {sk
              ? "Nahrajte logo alebo zadajte web. AI vám navrhne tri štýly. Zmeny sa prejavia až po uložení."
              : "Add a logo or website for three AI style ideas. You can also choose colours and type yourself."}
          </p>
        </div>
        <div className="rounded-2xl border border-dashed border-gray-7 p-4">
          <div className="flex items-center justify-between gap-2">
            <label className="flex min-w-0 cursor-pointer items-center gap-3 rounded-lg focus-within:ring-2">
              {image ? (
                <Image
                  unoptimized
                  key={image}
                  alt=""
                  width={68}
                  height={52}
                  src={image}
                  onLoad={(event) => setPalette(samples(event.currentTarget))}
                  onError={() => setBadLogo(true)}
                  className="h-14 w-16 rounded-lg bg-white object-contain p-1"
                />
              ) : (
                <ArrowUpTrayIcon
                  className="size-6 shrink-0 text-blue-11"
                  aria-hidden
                />
              )}
              <span className="min-w-0">
                <strong className="block text-blue-11">
                  {image
                    ? sk
                      ? "Zmeniť logo"
                      : "Replace logo"
                    : sk
                      ? "Nahrať logo"
                      : "Upload logo"}
                </strong>
                <span className="block text-sm text-gray-11">
                  PNG, JPEG · 500 kB
                </span>
              </span>
              <input
                ref={file}
                className="sr-only"
                type="file"
                name="logo"
                accept="image/png,image/jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const invalid =
                    f.size > 500000 ||
                    !["image/png", "image/jpeg"].includes(f.type);
                  setBadLogo(invalid);
                  setPalette([]);
                  setRemove(false);
                  setLogoUrl(invalid ? "" : URL.createObjectURL(f));
                }}
              />
            </label>
            {(image || badLogo) && (
              <button
                type="button"
                aria-label={sk ? "Odobrať logo" : "Remove logo"}
                className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-gray-3"
                onClick={() => {
                  if (file.current) file.current.value = "";
                  setRemove(true);
                  setLogoUrl("");
                  setPalette([]);
                  setBadLogo(false);
                }}
              >
                <XMarkIcon aria-hidden className="size-5" />
              </button>
            )}
            {remove && <input type="hidden" name="remove" value="1" />}
          </div>
          {badLogo && (
            <p role="alert" className="text-red-11">
              {uploadError}
            </p>
          )}
          {!!palette.length && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-sm">{sk ? "Z loga" : "From logo"}</span>
              {swatches(palette)}
            </div>
          )}
        </div>
        <div>
          <label htmlFor="website" className="font-medium">
            {sk ? "Web štúdia (nepovinné)" : "Studio website (optional)"}
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <TextField.Root
              size="3"
              id="website"
              name="website"
              className="min-w-0 flex-1 basis-44"
              value={website}
              inputMode="url"
              maxLength={255}
              autoCapitalize="none"
              placeholder="https://lipa.studio"
              readOnly={reading}
              onChange={(e) => {
                setWebsite(e.target.value);
                setSuggestions(undefined);
              }}
            >
              <TextField.Slot>
                <GlobeAltIcon className="size-5" aria-hidden />
              </TextField.Slot>
            </TextField.Root>
            <Action
              type="button"
              disabled={!url}
              loading={reading}
              onClick={inspect}
            >
              {sk ? "Načítať údaje" : "Read site details"}
            </Action>
          </div>
          <p className="mt-1.5 text-sm text-gray-11">
            {sk
              ? "Zadajte úvodnú stránku HTTPS. Odkaz bude verejný."
              : "Use an HTTPS homepage. This link will be public."}
          </p>
          {website && !url && (
            <p className="text-sm text-red-11">
              {sk
                ? "Zadajte iba doménu webu."
                : "Enter just the public domain."}
            </p>
          )}
          <div aria-live="polite">
            {suggestions === null && (
              <p className="mt-3 text-sm text-gray-11">
                {sk
                  ? "Nenašli sme použiteľné údaje. Vzhľad môžete nastaviť ručne."
                  : "No usable styles found. You can still set everything by hand."}
              </p>
            )}
            {suggestions && (
              <div className="mt-3 grid gap-3 rounded-2xl bg-gray-2 p-4 text-sm">
                <strong>{sk ? "Z webu" : "From website"}</strong>
                {!!suggestions.colours.length && swatches(suggestions.colours)}
                {suggestions.name && (
                  <span className="break-words font-semibold">
                    {suggestions.name}
                  </span>
                )}
                {suggestions.tagline && (
                  <span className="break-words">{suggestions.tagline}</span>
                )}
                {suggestions.typography && (
                  <span>
                    {sk ? "Písmo" : "Type"} ·{" "}
                    {typeName(suggestions.typography, sk)}
                  </span>
                )}
                <Action
                  className="justify-self-start"
                  type="button"
                  onClick={() => {
                    if (suggestions.name) setStudio(suggestions.name);
                    if (suggestions.tagline) setTagline(suggestions.tagline);
                    if (suggestions.typography) setType(suggestions.typography);
                    if (suggestions.colours[0])
                      setAccent(suggestions.colours[0]);
                    if (suggestions.colours[1])
                      setBackground(suggestions.colours[1]);
                  }}
                >
                  {sk ? "Použiť návrhy" : "Apply suggestions"}
                </Action>
              </div>
            )}
          </div>
        </div>
        <StyleIdeas
          key={image + "|" + website}
          {...context}
          name={studio}
          website={website}
          file={file}
          busy={generating}
          setBusy={setGenerating}
          disabled={reading || badLogo || !!(website && !url)}
          apply={(style) => {
            changeDraft(style);
            setApplied(true);
            setSuggestions(undefined);
          }}
        />
      </fieldset>
      <div className="min-w-0">
        <div className="grid gap-5 md:sticky md:top-24">
          <LivePreview {...context} draft={draft} />
          <StyleFields sk={sk} draft={draft} change={changeDraft} />
          {applied && (
            <p role="status" className="text-sm text-blue-11">
              {sk
                ? "Štýl je v návrhu. Zverejníte ho uložením."
                : "Style applied to your draft. Save to publish it."}
            </p>
          )}
          <Action
            kind="main"
            className="justify-self-end"
            type="submit"
            loading={pending}
            disabled={generating || reading || badLogo || !!(website && !url)}
          >
            {sk ? "Uložiť" : "Save"}
          </Action>
        </div>
      </div>
    </form>
  );
}
