"use client";
import { Button } from "@radix-ui/themes";
import { productSchema, type ProductPayload } from "@/db/validation";

export const template = {
  slug: { sk: "", en: "" },
  name: { sk: "", en: "" },
  description: { sk: "", en: "" },
  files: { piecePerFile: true },
  status: "draft",
  size: { options: [{ dimensions: [100, 150], common: true }] },
  configuration: [],
  pricing: {},
  materials: [],
};

function radio(product: ProductPayload, index: number) {
  const item = product.configuration[index];
  if (item.type !== "radio-card") throw new Error("Missing option");
  return item;
}

export function Settings({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  let product: ProductPayload;
  try {
    const data = JSON.parse(value);
    const parsed = productSchema.safeParse(data);
    if (
      !parsed.success &&
      !parsed.error.issues.every(
        (issue) => issue.path[0] === "materials" && issue.code === "too_small",
      )
    )
      throw new Error();
    product = parsed.success ? parsed.data : data;
  } catch {
    return <p role="alert">Check the advanced product definition.</p>;
  }
  function update(change: (draft: ProductPayload) => void) {
    const draft = structuredClone(product);
    change(draft);
    onChange(JSON.stringify(draft, null, 2));
  }
  function field(
    label: string,
    val: string | number,
    set: (draft: ProductPayload, v: string) => void,
  ) {
    return (
      <label key={label}>
        {label}
        <input
          type={typeof val === "number" ? "number" : "text"}
          min="0"
          step="any"
          value={val}
          onChange={(e) => update((d) => set(d, e.target.value))}
        />
      </label>
    );
  }
  function remove(action: (draft: ProductPayload) => void) {
    return (
      <Button
        type="button"
        variant="soft"
        color="red"
        onClick={() => update(action)}
      >
        Remove
      </Button>
    );
  }
  return (
    <div className="shop">
      <section className="shop-panel">
        <h2>Product</h2>
        {(["sk", "en"] as const).map((lang) => (
          <div key={lang} className="shop-fields">
            {field(
              "Name · " + lang,
              product.name[lang],
              (d, v) => (d.name[lang] = v),
            )}
            {field(
              "URL slug · " + lang,
              product.slug[lang],
              (d, v) => (d.slug[lang] = v),
            )}
            <label>
              Description · {lang}
              <textarea
                value={product.description[lang]}
                onChange={(e) =>
                  update((d) => {
                    d.description[lang] = e.target.value;
                  })
                }
              />
            </label>
          </div>
        ))}
        {field(
          "Example image URL",
          product.image ?? "",
          (d, v) => (d.image = v),
        )}
        <label className="shop-radio">
          <input
            type="checkbox"
            checked={product.status === "active"}
            onChange={(e) =>
              update((d) => {
                d.status = e.target.checked ? "active" : "draft";
              })
            }
          />
          Published
        </label>
        <label className="shop-radio">
          <input
            type="checkbox"
            checked={product.files.piecePerFile}
            onChange={(e) =>
              update((d) => {
                d.files.piecePerFile = e.target.checked;
              })
            }
          />
          One print per photo
        </label>
      </section>
      <section className="shop-panel">
        <h2>Sizes · mm</h2>
        {product.size.options.map((s, i) => (
          <div className="shop-fields items-end" key={i}>
            {field(
              "Width",
              s.dimensions[0],
              (d, v) => (d.size.options[i].dimensions[0] = Number(v) || 1),
            )}
            {field(
              "Height",
              s.dimensions[1],
              (d, v) => (d.size.options[i].dimensions[1] = Number(v) || 1),
            )}
            <label className="shop-radio">
              <input
                type="radio"
                name="common"
                checked={!!s.common}
                onChange={() =>
                  update((d) => {
                    d.size.options.forEach((o, j) => (o.common = j === i));
                  })
                }
              />
              Default
            </label>
            {product.size.options.length > 1 &&
              remove((d) => d.size.options.splice(i, 1))}
          </div>
        ))}
        <Button
          type="button"
          variant="soft"
          onClick={() =>
            update((d) => {
              d.size.options.push({ dimensions: [100, 150] });
            })
          }
        >
          Add size
        </Button>
      </section>
      <section className="shop-panel">
        <h2>Customer choices</h2>
        {product.configuration.map((c, i) => (
          <div key={i} className="space-y-3">
            <div className="shop-fields items-end">
              {field(
                "Question · sk",
                c.name.sk,
                (d, v) => (d.configuration[i].name.sk = v),
              )}
              {field(
                "Question · en",
                c.name.en,
                (d, v) => (d.configuration[i].name.en = v),
              )}
              <label className="shop-radio">
                <input
                  type="checkbox"
                  checked={!!c.required}
                  onChange={(e) =>
                    update((d) => {
                      d.configuration[i].required = e.target.checked;
                    })
                  }
                />
                Required
              </label>
              {remove((d) => d.configuration.splice(i, 1))}
            </div>
            {c.type === "radio-card" ? (
              <>
                {c.options.map((o, j) => (
                  <div className="shop-fields items-end" key={j}>
                    {field(
                      "Option · sk",
                      o.name.sk,
                      (d, v) => (radio(d, i).options[j].name.sk = v),
                    )}
                    {field(
                      "Option · en",
                      o.name.en,
                      (d, v) => (radio(d, i).options[j].name.en = v),
                    )}
                    {field(
                      "Cost €",
                      o.price.cost,
                      (d, v) => (radio(d, i).options[j].price.cost = Number(v)),
                    )}
                    {field(
                      "Margin €",
                      o.price.margin,
                      (d, v) =>
                        (radio(d, i).options[j].price.margin = Number(v)),
                    )}
                    <label className="shop-radio">
                      <input
                        type="radio"
                        name={c.id}
                        checked={c.default === o.id}
                        onChange={() =>
                          update((d) => {
                            d.configuration[i].default = o.id;
                          })
                        }
                      />
                      Default
                    </label>
                    {c.options.length > 1 &&
                      remove((d) => {
                        const target = radio(d, i);
                        if (target.default === o.id) delete target.default;
                        target.options.splice(j, 1);
                      })}
                  </div>
                ))}
                <Button
                  type="button"
                  variant="soft"
                  onClick={() =>
                    update((d) => {
                      radio(d, i).options.push({
                        id: crypto.randomUUID(),
                        name: { en: "", sk: "" },
                        price: { type: "per-piece", cost: 0, margin: 0 },
                      });
                    })
                  }
                >
                  Add option
                </Button>
              </>
            ) : (
              field(
                "Default text",
                c.default ?? "",
                (d, v) => (d.configuration[i].default = v),
              )
            )}
          </div>
        ))}
        <div className="shop-row">
          <Button
            type="button"
            variant="soft"
            onClick={() =>
              update((d) => {
                d.configuration.push({
                  id: crypto.randomUUID(),
                  type: "radio-card",
                  name: { en: "", sk: "" },
                  options: [
                    {
                      id: "first",
                      name: { en: "", sk: "" },
                      price: { type: "per-piece", cost: 0, margin: 0 },
                    },
                  ],
                  default: "first",
                });
              })
            }
          >
            Add multiple choice
          </Button>
          <Button
            type="button"
            variant="soft"
            onClick={() =>
              update((d) => {
                d.configuration.push({
                  id: crypto.randomUUID(),
                  type: "textarea",
                  name: { en: "", sk: "" },
                });
              })
            }
          >
            Add text question
          </Button>
        </div>
      </section>
      <section className="shop-panel">
        <h2>Materials</h2>
        {product.materials.map((m, i) => (
          <div key={i} className="shop-fields items-end">
            {field("Material", m.name, (d, v) => (d.materials[i].name = v))}
            {field("Unit", m.unit, (d, v) => (d.materials[i].unit = v))}
            {field(
              "Usage",
              m.quantity,
              (d, v) => (d.materials[i].quantity = Number(v) || 1),
            )}
            {field(
              "Cost per unit €",
              m.unitCost,
              (d, v) => (d.materials[i].unitCost = Number(v)),
            )}
            <label>
              Per
              <select
                value={m.basis}
                onChange={(e) =>
                  update((d) => {
                    d.materials[i].basis = e.target.value as typeof m.basis;
                  })
                }
              >
                {["piece", "file", "item", "m2"].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <label>
              Size
              <select
                value={m.size ?? ""}
                onChange={(e) =>
                  update((d) => {
                    d.materials[i].size = e.target.value;
                  })
                }
              >
                <option value="">All sizes</option>
                {product.size.options.map((s) => (
                  <option key={s.dimensions.join()}>
                    {s.dimensions.join("x")}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Option
              <select
                value={m.option ?? ""}
                onChange={(e) =>
                  update((d) => {
                    d.materials[i].option = e.target.value;
                  })
                }
              >
                <option value="">All options</option>
                {product.configuration.map(
                  (c) =>
                    c.type === "radio-card" &&
                    c.options.map((o) => (
                      <option key={c.id + o.id} value={c.id + "=" + o.id}>
                        {c.name.sk} · {o.name.sk}
                      </option>
                    )),
                )}
              </select>
            </label>
            {remove((d) => d.materials.splice(i, 1))}
          </div>
        ))}
        <Button
          type="button"
          variant="soft"
          onClick={() =>
            update((d) => {
              d.materials.push({
                name: "Material",
                unit: "pcs",
                quantity: 1,
                unitCost: 0,
                basis: "piece",
              });
            })
          }
        >
          Add material
        </Button>
        <h2>Pricing · EUR per line</h2>
        <p>
          Use a total formula or set a margin formula to add to base cost. Base
          cost defaults to estimated materials. Example · files.totalPieces *
          0.30
        </p>
        {field(
          "Total formula",
          product.pricing.formula ?? "",
          (d, v) => (d.pricing.formula = v),
        )}
        {field(
          "Base cost formula",
          product.pricing.baseCostFormula ?? "",
          (d, v) => (d.pricing.baseCostFormula = v),
        )}
        {field(
          "Margin formula",
          product.pricing.marginFormula ?? "",
          (d, v) => (d.pricing.marginFormula = v),
        )}
      </section>
    </div>
  );
}
