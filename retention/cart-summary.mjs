function clean(value) {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, 100)
    : "";
}

function lineFor(item, product, locale) {
  const sk = locale === "sk";
  const name = clean(product?.name?.[locale]);
  const files = item.files.items;
  if (!name || item.needsConfirmation) return;
  const copies = item.files.pieces ?? 1;
  const quantity =
    product.files.piecePerFile === false
      ? copies
      : files.reduce((total, file) => total + (file.pieces ?? copies), 0);
  const dimensions = item.size?.dimensions;
  const size =
    dimensions?.length === 2 &&
    dimensions.every((n) => Number.isFinite(n) && n > 0)
      ? dimensions.map((n) => (n / 10).toLocaleString(locale)).join(" × ") +
        " cm"
      : "";
  const options = product.configuration.flatMap((group) => {
    if (group.type !== "radio-card") return [];
    const selected = item.configuration?.find(
      (option) => option.id === group.id,
    )?.value;
    return (
      clean(
        group.options.find((option) => option.id === selected)?.name?.[locale],
      ) || []
    );
  });
  const units =
    Number.isSafeInteger(quantity) && quantity > 0
      ? sk
        ? quantity + " ks"
        : "× " + quantity
      : "";
  const n = files.length;
  const originals =
    n === quantity
      ? ""
      : sk
        ? n === 1
          ? "1 fotka"
          : n < 5
            ? n + " fotky"
            : n + " fotiek"
        : n === 1
          ? "1 photo"
          : n + " photos";
  return {
    name,
    units,
    detail: [originals, size, ...options].filter(Boolean).join(" · "),
  };
}

export async function selection(db, bag, locale) {
  const sk = locale === "sk";
  const items = bag.items.filter((i) => i.files?.items?.length);
  const count = new Set(items.flatMap((i) => i.files.items.map((f) => f.s3Key)))
    .size;
  const ids = [...new Set(items.map((i) => i.productId).filter(Boolean))];
  const rows = ids.length
    ? (
        await db
          .prepare(
            "SELECT id,name,files,configuration,pricing,size,materialRules FROM product WHERE status='active' AND id IN (SELECT value FROM json_each(?))",
          )
          .bind(JSON.stringify(ids))
          .all()
      ).results
    : [];
  const products = new Map(
    rows.map((p) => [
      p.id,
      {
        id: p.id,
        status: "active",
        pricing: JSON.parse(p.pricing),
        size: JSON.parse(p.size),
        materialRules: p.materialRules && JSON.parse(p.materialRules),
        name: JSON.parse(p.name),
        files: JSON.parse(p.files),
        configuration: JSON.parse(p.configuration),
      },
    ]),
  );
  const lines = items
    .map((i) => lineFor(i, products.get(i.productId), locale))
    .filter(Boolean);
  const title = sk ? "Nedokončená objednávka" : "Your unfinished order";
  const waiting = sk
    ? count === 1
      ? "V košíku na vás čaká jedna fotka."
      : count < 5
        ? "V košíku na vás čakajú " + count + " fotky."
        : "V košíku na vás čaká " + count + " fotiek."
    : count === 1
      ? "Your photo is waiting in your cart."
      : "Your " + count + " photos are waiting in your cart.";
  const next =
    !lines.length || items.some((i) => i.needsConfirmation)
      ? sk
        ? "Vyberte si spôsob tlače."
        : "Choose your print settings."
      : "";
  const intro = [waiting, next].filter(Boolean).join(" ");
  return { title, intro, lines, catalog: Array.from(products.values()) };
}
