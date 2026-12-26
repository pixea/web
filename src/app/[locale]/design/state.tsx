"use client";

import { useFormatter, useLocale } from "next-intl";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Locales } from "@/i18n/locales";
import { copy } from "./copy";
import { samplePhotos, sampleLine, type Line, type ProductId } from "./sample";

export type Method = "point" | "courier" | "shop";
export type Details = {
  method: Method;
  name: string;
  email: string;
  phone: string;
  address: string;
  complete: boolean;
};
type Draft = Omit<Line, "id"> & { id?: string };

const newDraft = (product: ProductId): Draft => ({
  product,
  photos: samplePhotos,
  size: "10x15",
  copies: 1,
});
const noDetails: Details = {
  method: "point",
  name: "",
  email: "",
  phone: "",
  address: "",
  complete: false,
};

function useDesignState() {
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState<Draft>(() => newDraft("prints"));
  const [details, setDetails] = useState(noDetails);
  return {
    lines,
    draft,
    details,
    setDraft: (change: Partial<Draft>) =>
      setDraft((current) => ({ ...current, ...change })),
    setDetails: (change: Partial<Details>) =>
      setDetails((current) => ({ ...current, ...change })),
    startProduct: (product: ProductId) => setDraft(newDraft(product)),
    editLine: (line: Line) => setDraft(line),
    removeLine: (id: string) =>
      setLines((current) => current.filter((line) => line.id !== id)),
    saveDraft: () => {
      const line = { ...draft, id: draft.id ?? crypto.randomUUID() };
      setLines((current) =>
        current.some(({ id }) => id === line.id)
          ? current.map((item) => (item.id === line.id ? line : item))
          : [...current, line],
      );
      setDraft(newDraft("prints"));
    },
    fillSample: () => setLines([sampleLine]),
    reset: () => {
      setLines([]);
      setDraft(newDraft("prints"));
      setDetails(noDetails);
    },
  };
}

const DesignContext = createContext<ReturnType<typeof useDesignState> | null>(
  null,
);

export function DesignProvider({ children }: { children: ReactNode }) {
  return <DesignContext value={useDesignState()}>{children}</DesignContext>;
}

export function useDesign() {
  const state = useContext(DesignContext);
  if (!state) throw new Error("useDesign needs DesignProvider");
  return state;
}

export function useCopy() {
  const locale = useLocale() as Locales;
  const format = useFormatter();
  const rules = new Intl.PluralRules(locale);
  const t = copy[locale];
  const count = (forms: Record<string, string>) => (n: number) =>
    `${n} ${forms[rules.select(n)] ?? forms.other}`;
  return {
    t,
    money: (value: number) =>
      format.number(value, { style: "currency", currency: "EUR" }),
    prints: count(t.prints),
    photos: count(t.photoCount),
    copies: count(t.copyCount),
  };
}
