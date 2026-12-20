"use client";

import { useActionState, useState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { useTranslations, useLocale } from "next-intl";
import { ZodStandardJSONSchemaPayload } from "zod/v4/core";

import { money, reducedPrice } from "@/shop/pricing";
import BottomBar from "@/components/bottomBar";
import { ActionToasts } from "@/components/actionToasts";
import MonacoInput from "@/components/monaco";
import { userSchema } from "@/db/validation";

import { saveUserAction } from "../actions";

const UserForm = ({
  id,
  schema,
  photographer,
  galleryDiscount,
  reduction,
  value,
}: {
  id: string;
  photographer: boolean;
  galleryDiscount: number;
  reduction: number;
  schema: ZodStandardJSONSchemaPayload<typeof userSchema>;
  value: string;
}) => {
  const [percent, setPercent] = useState<number>(reduction);
  const [cost, setCost] = useState(60);
  const [standard, setStandard] = useState(100);
  const t = useTranslations("Users");
  const sk = useLocale() === "sk";

  const [actionState, action, actionPending] = useActionState(saveUserAction, {
    message: "",
  });

  return (
    <form action={action}>
      <TextField.Root
        type="hidden"
        name="id"
        className="hidden"
        value={id === "new" ? "" : id}
      />

      <section className="shop shop-panel">
        <label className="shop-radio">
          <input
            type="checkbox"
            name="photographer"
            defaultChecked={photographer}
          />
          {sk
            ? "Partnerský fotograf · povoliť galérie"
            : "Partner photographer · allow client galleries"}
        </label>
        <label>
          {sk ? "Zľava na tlač z galérií (%)" : "Gallery print discount (%)"}
          <input
            type="number"
            name="galleryDiscount"
            min={0}
            max={90}
            required
            defaultValue={galleryDiscount}
          />
        </label>
        <p>
          {sk
            ? "Platí len pre fotografie objednané z galérií tohto fotografa. Zadajte 0 na vypnutie zľavy."
            : "Applies only to photos ordered from this photographer’s galleries. Set to 0 to turn it off."}
        </p>
        <h2>Customer pricing</h2>
        <div className="shop-fields">
          <label>
            Margin reduction (%)
            <input
              type="number"
              name="reduction"
              value={percent}
              min={0}
              max={100}
              onChange={(e) => setPercent(Number(e.target.value))}
            />
          </label>
          <label>
            Example cost (€)
            <input
              type="number"
              value={cost}
              step="0.01"
              min={0}
              onChange={(e) => setCost(Number(e.target.value))}
            />
          </label>
          <label>
            Standard price (€)
            <input
              type="number"
              value={standard}
              step="0.01"
              min={0}
              onChange={(e) => setStandard(Number(e.target.value))}
            />
          </label>
        </div>
        <strong>
          Customer price ·{" "}
          {money(
            reducedPrice(
              Math.round(standard * 100),
              Math.round(cost * 100),
              percent,
            ),
          )}
        </strong>
        <p>
          Applies to positive margin on future purchases with a known cost. Set
          to zero to restore standard prices.
        </p>
      </section>
      <MonacoInput name="values" defaultValue={value} schema={schema} />

      <BottomBar justify="end">
        <Button
          type="submit"
          variant="solid"
          size="3"
          className="font-semibold"
          loading={actionPending}
        >
          {t("save")}
        </Button>
      </BottomBar>

      <ActionToasts state={actionState} />
    </form>
  );
};

export default UserForm;
