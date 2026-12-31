"use client";

import { Container } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { usePathname } from "@/i18n/routing";
import { products } from "./sample";
import { useCopy, useDesign } from "./state";

const screens = [
  ["library", "/design"],
  ["home", "/design/home"],
  ["product", "/design/product"],
  ["photos", "/design/photos"],
  ["order", "/design/order"],
] as const;

const useScreen = () => {
  const pathname = usePathname();
  return screens.find(([, href]) => href === pathname) ?? screens[0];
};

/** Moves between preview screens. Not part of the shop's own design. */
export function DesignHeader() {
  const { t } = useCopy();
  const locale = useLocale();
  const [current, path] = useScreen();
  return (
    <div className="design-header">
      <Container px="4">
        <div className="flex items-center justify-between gap-4 pt-2">
          <p className="min-w-0 py-1 leading-snug">
            <strong>{t.frame.title}</strong>
            <span className="ml-3 hidden text-sm text-[var(--tool-muted)] sm:inline">
              {t.bar}
            </span>
          </p>
          <div className="flex shrink-0 text-sm font-semibold">
            {(["sk", "en"] as const).map((code) => (
              <Link
                key={code}
                href={path}
                locale={code}
                lang={code}
                aria-current={code === locale || undefined}
                aria-label={code === "en" ? "EN · English" : "SK · Slovenčina"}
                className="flex min-h-11 min-w-9 items-center justify-center text-[var(--tool-muted)] hover:underline aria-[current]:text-white aria-[current]:underline aria-[current]:underline-offset-4"
              >
                {code.toUpperCase()}
              </Link>
            ))}
            <Link
              href="/"
              className="flex min-h-11 items-center pl-3 hover:underline"
            >
              {t.frame.leave}
            </Link>
          </div>
        </div>
        <nav
          aria-label={t.frame.title}
          className="-mx-4 mt-1 flex overflow-x-auto px-4 [scrollbar-width:none]"
        >
          {screens.map(([id, href]) => (
            <Link
              key={id}
              href={href}
              className="design-tab"
              aria-current={id === current ? "page" : undefined}
            >
              {t.screens[id]}
            </Link>
          ))}
        </nav>
      </Container>
    </div>
  );
}

/** A dotted border around anything that is a picture of the future shop. */
export function Mockup({
  name,
  children,
}: {
  name?: string;
  children: ReactNode;
}) {
  const { t } = useCopy();
  return (
    <div className="mockup">
      <span className="mockup-label">
        {t.frame.mockup}
        {name && ": " + name}
      </span>
      {children}
    </div>
  );
}

/** Changes which example product the mockup below shows. */
function ProductSwitch() {
  const { t } = useCopy();
  const { draft, other, startProduct, showOther } = useDesign();
  const choice = (name: string, on: boolean, show: () => void) => (
    <button
      key={name}
      type="button"
      aria-pressed={on}
      onClick={show}
      className="design-choice"
    >
      {name}
    </button>
  );
  return (
    <div role="group" aria-label={t.frame.show} className="design-switch">
      <span aria-hidden>{t.frame.show}</span>
      {products.map(({ id }) =>
        choice(t.products[id][0], !other && id === draft.product, () =>
          startProduct(id),
        ),
      )}
      {choice(t.other, other, showOther)}
    </div>
  );
}

export function Screen({ children }: { children: ReactNode }) {
  const { t } = useCopy();
  const [id] = useScreen();
  return (
    <Container px={{ initial: "3", sm: "4" }} py="7">
      <p className="mb-5 px-1 text-sm text-[var(--muted)] sm:hidden">{t.bar}</p>
      {id === "product" && <ProductSwitch />}
      {id === "library" ? (
        children
      ) : (
        <Mockup name={t.screens[id]}>{children}</Mockup>
      )}
    </Container>
  );
}
