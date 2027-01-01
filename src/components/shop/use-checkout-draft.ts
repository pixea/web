import { useState } from "react";
import { EMAIL, PHONE, POSTCODE, whole } from "@/shop/contact";
import type { Address, Details } from "@/shop/model";
import type { Draft } from "@/components/invoices/billing";
import type { CheckoutProps } from "./checkout-form";

export const limits = {
  email: 254,
  phone: 32,
  additional: 100,
  street: 160,
  zip: 6,
  city: 160,
};

export const patterns = {
  email: EMAIL,
  phone: PHONE,
  zip: POSTCODE,
  street: ".*\\S.*",
  city: ".*\\S.*",
  additional: undefined,
};

function summarizedFields({
  email,
  phone,
  address,
}: Details): Partial<Record<keyof Address | "phone", boolean>> {
  if (!email) return {};
  const valid = (key: keyof Address | "phone") => {
    const value = key === "phone" ? phone : address[key];
    const pattern = patterns[key];
    return (
      typeof value === "string" &&
      value.length <= limits[key] &&
      (!pattern || whole(pattern).test(value))
    );
  };
  const street = valid("street");
  return {
    phone: valid("phone"),
    street,
    additional: street && valid("additional"),
    zip: valid("zip"),
    city: valid("city"),
  };
}

export function useCheckoutDraft(
  {
    config,
    email,
    phone,
    saved,
    cartKey,
    firstItem,
    revision,
    bankRevision,
    storageKey = "pixea.checkout",
  }: CheckoutProps,
  clearError: () => void,
) {
  const [values, setValues] = useState<Draft>({
    email,
    phone,
    delivery: config.zbox ? "zbox" : "courier",
    payment: config.transfer ? "transfer" : "collection",
    point: "",
    address: {
      street: saved?.street ?? "",
      additional: saved?.additional ?? "",
      city: saved?.city ?? "",
      zip: saved?.zip ?? "",
    },
  });
  const [ready, setReady] = useState(false);
  const [compact, setCompact] = useState(() => summarizedFields(values));
  const [pointRemoved, setPointRemoved] = useState(false);
  const [changed, setChanged] = useState(false);
  function persist(next: Details) {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        owner: email,
        cartKey,
        firstItem,
        values: next,
        revision,
        bankRevision,
      }),
    );
  }

  const [restore] = useState(() => (element: HTMLFormElement | null) => {
    if (!element) return;
    setReady(true);
    try {
      const draft = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (!draft) return;
      const claimed =
        draft.owner === "" && !!email && draft.firstItem === firstItem;
      if (!claimed && (draft.cartKey !== cartKey || draft.owner !== email))
        return;
      setChanged(
        draft.revision !== revision || draft.bankRevision !== bankRevision,
      );
      const data: Details = draft.values;
      if (!data?.address) return;
      const delivery =
        (data.delivery === "personal" ||
          data.delivery === "zbox" ||
          data.delivery === "courier") &&
        config[data.delivery]
          ? data.delivery
          : values.delivery;
      const collection = config[delivery]?.collection !== undefined;
      const restored: Details = {
        ...data,
        delivery,
        payment:
          collection && (data.payment === "collection" || !config.transfer)
            ? "collection"
            : "transfer",
        point:
          delivery !== "courier" &&
          data.delivery === delivery &&
          (delivery === "personal" ? config.locations : config.points)?.some(
            (p) => p.id === data.point,
          )
            ? data.point
            : "",
        email: email || data.email,
        phone: claimed && !data.phone ? phone : data.phone,
        address:
          claimed && !Object.values(data.address).some(Boolean)
            ? values.address
            : data.address,
      };
      setPointRemoved(
        data.delivery === "zbox" && !!data.point && !restored.point,
      );
      setValues(restored);
      if (email) setCompact(summarizedFields(restored));
      if (claimed) persist(restored);
    } catch {
      return;
    }
  });
  function update(patch: Partial<Draft>) {
    if ("point" in patch) setPointRemoved(false);
    const next = { ...values, ...patch };
    setValues(next);
    clearError();
    try {
      persist(next);
    } catch {
      return;
    }
  }
  return {
    values,
    ready,
    compact,
    setCompact,
    pointRemoved,
    changed,
    setChanged,
    restore,
    update,
  };
}
