"use client";
import { useState, useTransition } from "react";
import { Button } from "@radix-ui/themes";
import type { Material } from "@/db/validation";
import { money, materialCost } from "@/shop/pricing";
import { recordCosts } from "../actions";

export default function Materials({
  items,
  order,
  line,
  revision,
}: {
  items: Material[];
  order: string;
  line: string;
  revision: number;
}) {
  const [rows, setRows] = useState(items);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  return (
    <form
      className="space-y-3"
      action={() => {
        start(async () => {
          const saved = await recordCosts(order, line, revision, rows);
          setMessage(saved ? "Saved" : "Check inputs or refresh this order.");
        });
      }}
    >
      {rows.map((row, i) => (
        <div className="grid gap-3 sm:grid-cols-5 items-end" key={i}>
          {(["name", "quantity", "unit", "unitCost"] as const).map((field) => {
            const numeric = field === "quantity" || field === "unitCost";
            return (
              <label key={field}>
                {
                  {
                    name: "Material",
                    quantity: "Quantity",
                    unit: "Unit",
                    unitCost: "EUR per unit",
                  }[field]
                }
                <input
                  required
                  type={numeric ? "number" : "text"}
                  min={field === "quantity" ? 0.000001 : 0}
                  step="any"
                  value={Number.isNaN(row[field]) ? "" : row[field]}
                  onChange={(e) =>
                    setRows(
                      rows.map((r, j) =>
                        i === j
                          ? {
                              ...row,
                              [field]: numeric
                                ? e.target.valueAsNumber
                                : e.target.value,
                            }
                          : r,
                      ),
                    )
                  }
                />
              </label>
            );
          })}
          <Button
            type="button"
            color="red"
            variant="soft"
            onClick={() => setRows(rows.filter((_, j) => i !== j))}
          >
            Remove
          </Button>
        </div>
      ))}
      <div className="shop-row">
        <Button
          type="button"
          variant="soft"
          onClick={() =>
            setRows([
              ...rows,
              { name: "", quantity: 1, unit: "pcs", unitCost: 0 },
            ])
          }
        >
          Add material
        </Button>
        <Button disabled={!rows.length} loading={pending}>
          Confirm actual cost · {money(materialCost(rows))}
        </Button>
      </div>
      <p role="status">{message}</p>
    </form>
  );
}
