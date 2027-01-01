"use client";

import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import Image from "next/image";
import { Button, TextField } from "@radix-ui/themes";
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ArrowUpRightIcon,
  GlobeAltIcon,
  SparklesIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { useToastAfter } from "@/components/toast/toast";
import { saveStudio, suggestBrand } from "@/studios/brand";
import {
  colour,
  fonts,
  homepage,
  logoColours,
  theme,
  type Identity,
  type Suggestions,
} from "@/studios/identity";

type Props = Identity & {
  sk: boolean;
  slug: string | null;
  root: string;
  name: string | null;
  logo: boolean;
};

function samples(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return [];
  context.drawImage(image, 0, 0, 96, 96);
  return logoColours(context.getImageData(0, 0, 96, 96).data);
}

function Colour({
  label,
  name,
  value,
  change,
}: {
  label: string;
  name: string;
  value: string;
  change: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      <div className="mt-1 flex min-h-11 items-center gap-2 rounded-xl border border-gray-7 px-2 focus-within:ring-2">
        <input
          type="color"
          aria-label={label}
          value={colour.test(value) ? value : "#ffffff"}
          className="size-8 shrink-0 cursor-pointer rounded-lg"
          onChange={(event) => change(event.target.value)}
        />
        <input
          id={name}
          name={name}
          required
          pattern="#[a-fA-F0-9]{6}"
          maxLength={7}
          spellCheck={false}
          className="min-w-0 w-full bg-transparent font-mono text-sm uppercase outline-none"
          value={value}
          onChange={(event) => change(event.target.value)}
        />
      </div>
    </div>
  );
}

export default function Studio(props: Props) {
  const { sk, slug, root, logo } = props;
  const [status, submit, pending] = useActionState(saveStudio, "");
  const [, save] = useTransition();
  const [studio, setStudio] = useState(props.name ?? "");
  const [address, setAddress] = useState(slug ?? "");
  const [tagline, setTagline] = useState(props.tagline ?? "");
  const [website, setWebsite] = useState(props.website ?? "");
  const [accent, setAccent] = useState(props.accent ?? "#224db9");
  const [background, setBackground] = useState(props.background ?? "#f5f7fc");
  const [type, setType] = useState(props.typography ?? "modern");
  const [logoUrl, setLogoUrl] = useState("");
  const [remove, setRemove] = useState(false);
  const [palette, setPalette] = useState<string[]>([]);
  const [badLogo, setBadLogo] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestions | null>();
  const [reading, setReading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const [shop, setShop] = useState(false);
  const image = logoUrl || (logo && !remove ? "/api/studio/logo?mine" : "");
  const url = homepage(website);
  const styles = theme({ accent, background, typography: type });
  const names = {
    modern: sk ? "Moderné" : "Modern",
    classic: sk ? "Klasické" : "Classic",
    minimal: sk ? "Jednoduché" : "Minimal",
  };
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
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <legend className="mb-4 text-xl font-bold">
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
        {slug ? (
          <div>
            <p className="mb-1 font-medium">
              {sk ? "Adresa štúdia" : "Studio address"}
            </p>
            <a
              className="text-link break-all"
              href={`//${slug}.${root}/${sk ? "sk" : "en"}`}
            >
              {slug}.{root}{" "}
              <ArrowUpRightIcon className="inline size-4" aria-hidden />
            </a>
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
              ? "Vyberte farbu z loga alebo použite údaje z webu. Zmeny sa prejavia až po uložení."
              : "Pick a colour from your logo or use details from your site. Changes are private until you save."}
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
            <Button
              type="button"
              variant="soft"
              disabled={!url}
              loading={reading}
              onClick={inspect}
            >
              <SparklesIcon className="size-5" aria-hidden />
              {sk ? "Načítať" : "Find styles"}
            </Button>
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
                    {sk ? "Písmo" : "Type"} · {names[suggestions.typography]}
                  </span>
                )}
                <Button
                  className="justify-self-start"
                  variant="outline"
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
                </Button>
              </div>
            )}
          </div>
        </div>
      </fieldset>
      <div className="min-w-0">
        <div className="grid gap-5 md:sticky md:top-24">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2>{sk ? "Živý náhľad" : "Live preview"}</h2>
            <div className="flex rounded-xl bg-gray-2 p-1 text-sm font-medium">
              {[false, true].map((value) => (
                <button
                  type="button"
                  key={String(value)}
                  aria-pressed={shop === value}
                  onClick={() => setShop(value)}
                  className="min-h-9 rounded-lg px-3 aria-pressed:bg-gray-1 aria-pressed:shadow-sm"
                >
                  {value
                    ? sk
                      ? "Obchod"
                      : "Storefront"
                    : sk
                      ? "Galéria"
                      : "Gallery"}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-gray-6 shadow-sm">
            <div className="flex items-center justify-center gap-1.5 bg-gray-2 px-4 py-2 text-sm text-gray-11">
              <span className="truncate">
                {address ? address + "." : ""}
                {root}
              </span>
            </div>
            <div
              style={styles}
              className="studio-preview px-5 pb-6 text-center"
            >
              <div className="flex min-h-20 items-center justify-center gap-3 py-3">
                {image && !badLogo && (
                  <Image
                    unoptimized
                    width={60}
                    height={44}
                    className="h-11 w-14 object-contain"
                    src={image}
                    alt=""
                  />
                )}
                <div className="min-w-0 break-words">
                  <div className="studio-title text-2xl leading-tight">
                    {studio || (sk ? "Vaše štúdio" : "Your studio")}
                  </div>
                  {tagline && <div className="mt-1 text-sm">{tagline}</div>}
                </div>
              </div>
              <Image
                unoptimized
                width={600}
                height={270}
                src={shop ? "/products/photo.jpg" : "/family.jpg"}
                className="aspect-[2.4] w-full rounded-xl object-cover"
                alt=""
              />
              <p className="studio-title mt-4 text-3xl">
                {shop
                  ? sk
                    ? "Vytlačte si spomienky"
                    : "Print your memories"
                  : sk
                    ? "Rodina Nováková"
                    : "The Novák family"}
              </p>
              <span className="btn btn-main mt-3">
                {!shop && <ArrowDownTrayIcon className="size-5" aria-hidden />}
                {shop
                  ? sk
                    ? "Objednať"
                    : "Start an order"
                  : sk
                    ? "Stiahnuť všetko"
                    : "Download all"}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Colour
              label={sk ? "Farba značky" : "Accent colour"}
              name="accent"
              value={accent}
              change={setAccent}
            />
            <Colour
              label={sk ? "Odtieň pozadia" : "Background tint"}
              name="background"
              value={background}
              change={setBackground}
            />
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">
              {sk ? "Písmo nadpisov" : "Heading style"}
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {fonts.map((key) => (
                <label
                  key={key}
                  className="cursor-pointer rounded-xl border border-gray-6 p-2 text-center has-[:checked]:border-blue-9 has-[:checked]:bg-[var(--tint)] has-[:focus-visible]:outline"
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name="typography"
                    value={key}
                    checked={type === key}
                    onChange={() => setType(key)}
                  />
                  <span
                    aria-hidden
                    style={theme({ accent, background, typography: key })}
                    className="studio-title block text-2xl"
                  >
                    Aa
                  </span>
                  <span className="text-sm">{names[key]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button
            size="3"
            type="submit"
            loading={pending}
            disabled={badLogo || !!(website && !url)}
          >
            {sk ? "Uložiť" : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
}
