"use client";
import { Button } from "@radix-ui/themes";
import { useLocale } from "next-intl";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const sk = useLocale() === "sk";
  return (
    <section className="shop max-w-2xl">
      <h1>
        {sk ? "Stránku sa nepodarilo načítať" : "We couldn’t load this page"}
      </h1>
      <Button onClick={reset}>{sk ? "Skúsiť znova" : "Try again"}</Button>
    </section>
  );
}
