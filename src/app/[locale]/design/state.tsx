"use client";

import { useFormatter, useLocale } from "next-intl";
import { createContext, useContext, useState, type ReactNode } from "react";
import type { Locales } from "@/i18n/locales";
import { copy } from "./copy";
import { samplePhotos, sampleLine, type Line, type ProductId } from "./sample";

type Draft = Omit<Line, "id"> & { id?: string };

const newDraft = (product: ProductId): Draft => ({
  product,
  photos: samplePhotos,
  size: "10x15",
});

function useDesignState() {
  const [lines, setLines] = useState<Line[]>([]);
  /** A product whose picture says nothing about its material. */
  const [other, setOther] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => newDraft("prints"));
  return {
    lines,
    draft,
    other,
    showOther: () => setOther(true),
    setDraft: (change: Partial<Draft>) =>
      setDraft((current) => ({ ...current, ...change })),
    startProduct: (product: ProductId) => {
      setOther(false);
      setDraft(newDraft(product));
    },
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
  return {
    t: copy[locale],
    money: (value: number) =>
      format.number(value, { style: "currency", currency: "EUR" }),
  };
}
