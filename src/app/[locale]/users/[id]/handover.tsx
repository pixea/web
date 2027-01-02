"use client";

import { useState, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action, Card } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { handOverCart } from "@/shop/handover-actions";
import { plural } from "@/utils/plural";

/** Ordering for a customer on the phone: a colleague fills their own cart,
 *  hands it over, and the customer confirms and pays. */
export default function Handover({
  id,
  items,
  busy,
  locale,
}: {
  id: string;
  /** Products in the cart of whoever is signed in. */
  items: number;
  busy: boolean;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const { show } = useToast();
  const [language, setLanguage] = useState<Locales>("sk");
  const [pending, start] = useTransition();
  const texts = {
    sent: sk
      ? "Košík je u zákazníka a poslali sme mu e-mail."
      : "The customer has the cart and an email about it.",
    unsent: sk
      ? "Košík je u zákazníka. E-mail sa neodoslal, dajte mu vedieť sami."
      : "The customer has the cart. The email wasn’t sent, so let them know yourself.",
    empty: sk
      ? "Vo vašom košíku nie je nič s fotkami."
      : "Your cart has no products with photos.",
    busy: sk
      ? "Zákazník už má v košíku vlastné produkty."
      : "The customer already has products in the cart.",
    invalid: sk
      ? "Nepodarilo sa. Obnovte stránku."
      : "Not done. Reload the page.",
  };
  return (
    <Card title={sk ? "Objednať za zákazníka" : "Order for the customer"}>
      {busy ? (
        <p>{texts.busy}</p>
      ) : (
        <>
          <p>
            {items
              ? sk
                ? `Vo vašom košíku: ${plural(items, "produkt", "produkty", "produktov")}. Zákazník košík skontroluje, potvrdí a zaplatí sám.`
                : `In your cart: ${plural(items, "product", "products")}. The customer checks, confirms and pays.`
              : sk
                ? "Produkty a fotky si pridajte do svojho košíka. Potom ho tu odovzdáte zákazníkovi."
                : "Add the products and photos to your own cart. Then hand it over to the customer here."}
          </p>
          {items > 0 && (
            <label className="grid gap-1.5 font-medium">
              {sk ? "Jazyk e-mailu" : "Email language"}
              <select
                className="input font-normal"
                value={language}
                onChange={({ target }) => setLanguage(target.value as Locales)}
              >
                <option value="sk">Slovenčina</option>
                <option value="en">English</option>
              </select>
            </label>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Action asChild>
              <Link href={items ? "/order" : "/"}>
                {items
                  ? sk
                    ? "Otvoriť košík"
                    : "Open the cart"
                  : sk
                    ? "Vybrať produkty"
                    : "Choose products"}
              </Link>
            </Action>
            {items > 0 && (
              <Action
                kind="main"
                type="button"
                loading={pending}
                onClick={() =>
                  start(async () => {
                    const result = await handOverCart(id, language).catch(
                      () => "invalid" as const,
                    );
                    show({
                      type:
                        result === "sent" || result === "unsent"
                          ? "success"
                          : "error",
                      message: texts[result],
                    });
                  })
                }
              >
                {sk ? "Odovzdať košík" : "Hand over the cart"}
              </Action>
            )}
          </div>
        </>
      )}
    </Card>
  );
}
