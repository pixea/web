import type { Gap } from "@/shop/products/prices";

export const gapNames = (sk: boolean): Record<Gap, string> =>
  sk
    ? {
        price: "cena niektorého rozmeru",
        names: "názov alebo adresa v jednom z jazykov",
        text: "popis v slovenčine alebo angličtine",
        image: "obrázok",
        cost: "náklad na materiál, preto nevidíte maržu",
      }
    : {
        price: "the price of a size",
        names: "the name or address in one language",
        text: "the description in Slovak or English",
        image: "the picture",
        cost: "the material cost, so there’s no margin",
      };
