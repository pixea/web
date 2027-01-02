import { estimateMaterials } from "../shop/materials.ts";
import type { Product } from "@/db/schema";
import type { OrderItemPayload, ShoppingCartItem } from "@/db/validation";
import * as ohm from "ohm-js";

const grammar = ohm.grammar(String.raw`
PriceFormula {
  Expr = AddExp

  AddExp
    = AddExp "+" MulExp  -- plus
    | AddExp "-" MulExp  -- minus
    | MulExp

  MulExp
    = MulExp "*" PowExp  -- times
    | MulExp "/" PowExp  -- divide
    | PowExp

  PowExp
    = PriExp "^" PowExp  -- pow
    | PriExp

  PriExp
    = "(" Expr ")"       -- parens
    | "-" PriExp         -- neg
    | number             -- number
    | identPath          -- variable

  identPath = ident ("." ident)*
  ident = identStart identContinue*
  identStart = letter | "_"
  identContinue = alnum | "_"
  number = digit+ ("." digit+)?
}
`);

const semantics = grammar.createSemantics();

const sanitizePathSegment = (segment: string) => {
  const sanitized = segment.replace(/[^A-Za-z0-9_]/g, "_");
  if (!sanitized) return "_";
  if (/^[0-9]/.test(sanitized)) return `_${sanitized}`;
  return sanitized;
};

const toPath = (path: string) =>
  path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .map((segment) => segment.trim())
    .filter(Boolean);

const getByPath = (
  input: unknown,
  path: string,
  fallback: unknown = undefined,
): unknown => {
  const result = toPath(path).reduce<unknown>((current, segment) => {
    if (current == null || typeof current !== "object") return undefined;
    return Object.hasOwn(current, segment)
      ? (current as Record<string, unknown>)[segment]
      : undefined;
  }, input);

  return result === undefined ? fallback : result;
};

const toFiniteNumber = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim().length) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

semantics.addOperation<number>("eval(ctx)", {
  Expr(exp) {
    return exp.eval(this.args.ctx);
  },
  AddExp_plus(left, _op, right) {
    return left.eval(this.args.ctx) + right.eval(this.args.ctx);
  },
  AddExp_minus(left, _op, right) {
    return left.eval(this.args.ctx) - right.eval(this.args.ctx);
  },
  MulExp_times(left, _op, right) {
    return left.eval(this.args.ctx) * right.eval(this.args.ctx);
  },
  MulExp_divide(left, _op, right) {
    return left.eval(this.args.ctx) / right.eval(this.args.ctx);
  },
  PowExp_pow(base, _op, exponent) {
    return Math.pow(base.eval(this.args.ctx), exponent.eval(this.args.ctx));
  },
  PriExp_parens(_open, expression, closeToken) {
    void closeToken;
    return expression.eval(this.args.ctx);
  },
  PriExp_neg(_minus, value) {
    return -value.eval(this.args.ctx);
  },
  PriExp_number(numberNode) {
    return Number(numberNode.sourceString);
  },
  PriExp_variable(pathNode) {
    const value = getByPath(this.args.ctx, pathNode.sourceString);
    if (value === undefined) throw new Error("Unknown pricing variable");
    return toFiniteNumber(value);
  },
  _terminal() {
    return 0;
  },
});

const getSelectedRadioOption = (
  product: Product,
  item: Partial<OrderItemPayload>,
  configId: string,
) => {
  const selectedId = item.configuration?.find((c) => c.id === configId)?.value;
  if (!selectedId) return undefined;

  const definition = product.configuration.find(
    (c) => c.id === configId && c.type === "radio-card",
  );

  if (!definition || definition.type !== "radio-card") return undefined;
  return definition.options.find((option) => option.id === selectedId);
};

function priceSize(
  dimensions?: number[],
  options: Product["size"]["options"] = [],
) {
  const width = toFiniteNumber(dimensions?.[0]);
  const height = toFiniteNumber(dimensions?.[1]);
  const price = options.find(
    (size) => size.dimensions[0] === width && size.dimensions[1] === height,
  )?.price;
  return {
    width,
    height,
    area: (width * height) / 10000,
    // A formula that needs a price nobody has set has to fail, not give zero.
    ...(price !== undefined && { price }),
  };
}

export const buildPriceContext = (
  product: Product,
  item: Partial<OrderItemPayload>,
) => {
  const filesCount = item.files?.items?.length ?? 0;
  const pieces = item.files?.pieces ?? 1;
  const totalPieces =
    product.files.piecePerFile === false
      ? pieces
      : (item.files?.items.reduce(
          (sum, file) => sum + (file.pieces ?? pieces),
          0,
        ) ?? 0);

  const config = Object.fromEntries(
    product.configuration.map((definition) => {
      const key = sanitizePathSegment(definition.id);
      const selected = item.configuration?.find((c) => c.id === definition.id);
      const selectedOption = getSelectedRadioOption(
        product,
        item,
        definition.id,
      );
      return [
        key,
        {
          id: definition.id,
          value: selected?.value ?? null,
          priceCost: selectedOption?.price.cost ?? 0,
          priceMargin: selectedOption?.price.margin ?? 0,
        },
      ];
    }),
  );

  const configTotals = Object.values(config).reduce(
    (acc, entry) => ({
      cost: acc.cost + toFiniteNumber(entry.priceCost),
      margin: acc.margin + toFiniteNumber(entry.priceMargin),
    }),
    { cost: 0, margin: 0 },
  );

  return {
    product: { ...product, materialRules: undefined },
    item,
    size: priceSize(item.size?.dimensions, product.size.options),
    files: { count: filesCount, pieces, totalPieces },
    config,
    configTotals,
  };
};

export const evaluatePriceFormula = (formula: string, context: unknown) => {
  const trimmed = formula.trim();
  if (!trimmed) return 0;

  const match = grammar.match(trimmed, "Expr");
  if (match.failed()) {
    throw new Error(`Invalid pricing formula: ${match.message}`);
  }

  return semantics(match).eval(context);
};

export type Quote =
  | {
      ok: true;
      item: OrderItemPayload;
      cents: number;
      quantity: number;
      perPhoto: boolean;
    }
  | {
      ok: false;
      error:
        | "product"
        | "size"
        | "configuration"
        | "photos"
        | "copies"
        | "price"
        | "upload";
    };

export function resolveOptions(product: Product, item: ShoppingCartItem) {
  const sizes = product.size.options ?? [];
  const recommended =
    sizes.find((size) => size.common) ??
    (sizes.length === 1 ? sizes[0] : undefined);
  const size =
    item.size ??
    (recommended && {
      dimensions: [recommended.dimensions[0], recommended.dimensions[1]] as [
        number,
        number,
      ],
    });
  const configuration = product.configuration.map((option) => ({
    id: option.id,
    value:
      item.configuration?.find((entry) => entry.id === option.id)?.value ??
      option.default ??
      "",
  }));
  return { size, configuration };
}

const validCopies = (value: number) =>
  Number.isInteger(value) && value >= 1 && value <= 999;

export function quoteItem(
  product: Product | undefined,
  input: ShoppingCartItem,
): Quote {
  if (
    !input.id ||
    !product ||
    input.productId !== product.id ||
    product.status !== "active"
  )
    return { ok: false, error: "product" };
  if (input.pendingUploads?.length) return { ok: false, error: "upload" };
  const photos = input.files?.items ?? [];
  if (
    photos.length < (product.files.min ?? 1) ||
    photos.length > (product.files.max ?? Infinity)
  )
    return { ok: false, error: "photos" };
  const pieces = input.files?.pieces ?? 1;
  if (
    !validCopies(pieces) ||
    photos.some((photo) => !validCopies(photo.pieces ?? pieces))
  )
    return { ok: false, error: "copies" };

  const { size, configuration } = resolveOptions(product, input);
  if (
    !size ||
    !size.dimensions.every((n) => Number.isFinite(n) && n > 0) ||
    !product.size.options.some(
      ({ dimensions }) =>
        dimensions[0] === size.dimensions[0] &&
        dimensions[1] === size.dimensions[1],
    )
  )
    return { ok: false, error: "size" };

  if (
    input.configuration?.some(
      ({ id }) => !configuration.some((entry) => entry.id === id),
    ) ||
    product.configuration.some((option, i) => {
      const { value } = configuration[i];
      if (!value.trim()) return option.required;
      return (
        option.type === "radio-card" &&
        !option.options.some(({ id }) => id === value)
      );
    })
  )
    return { ok: false, error: "configuration" };

  const perPhoto = product.files.piecePerFile !== false;
  const item: OrderItemPayload = {
    ...(input.comment && { comment: input.comment }),
    id: input.id,
    productId: product.id,
    size,
    configuration,
    files: {
      pieces,
      items: photos.map((file) => ({
        ...file,
        pieces: perPhoto ? (file.pieces ?? pieces) : undefined,
      })),
    },
  };
  const formula = product.pricing.formula;
  if (!formula?.trim()) return { ok: false, error: "price" };
  const context = buildPriceContext(product, item);
  const materials = /\bmaterialCost\b/.test(formula)
    ? estimateMaterials(product.materialRules, item, context.files.totalPieces)
    : null;
  try {
    const euros = evaluatePriceFormula(formula, {
      ...context,
      materialCost: materials ? materials.cents / 100 : undefined,
    });
    const cents = Math.round(
      euros * 100 + Math.abs(euros * 100) * Number.EPSILON,
    );
    if (!Number.isSafeInteger(cents) || cents <= 0)
      return { ok: false, error: "price" };
    item.price = cents / 100;
    return {
      ok: true,
      item,
      cents,
      quantity: context.files.totalPieces,
      perPhoto,
    };
  } catch {
    return { ok: false, error: "price" };
  }
}

/** Price of a single print in cents, when every print really costs the same. */
export function pricePerPrint(
  product: Product,
  dimensions: number[],
  configuration: OrderItemPayload["configuration"],
) {
  if (product.files.piecePerFile === false) return null;
  const price = (count: number, pieces: number) => {
    const quote = quoteItem(
      { ...product, files: { ...product.files, min: 1, max: undefined } },
      {
        id: "price",
        productId: product.id,
        size: { dimensions: [dimensions[0], dimensions[1]] },
        configuration,
        files: {
          pieces,
          items: Array.from({ length: count }, (_, index) => ({
            id: String(index),
            name: "",
            size: 1,
            s3Key: "",
            hasThumbnail: false,
          })),
        },
      },
    );
    return quote.ok ? quote.cents : null;
  };
  const one = price(1, 1);
  return one && price(1, 20) === one * 20 && price(20, 1) === one * 20
    ? one
    : null;
}

export function startingPrice(
  product: Pick<Product, "files" | "size" | "pricing">,
) {
  const formula = product.pricing.formula?.trim();
  if (!formula || (product.files.min ?? 1) > 1 || !product.size.options.length)
    return null;

  const increasingFormula =
    /^(?:[\d.()+*\s]|size\.(?:width|height|area|price)\b|files\.(?:count|pieces|totalPieces)\b)+$/;
  if (!increasingFormula.test(formula)) return null;

  let minimum = Infinity;
  try {
    for (const { dimensions } of product.size.options) {
      const price = evaluatePriceFormula(formula, {
        size: priceSize(dimensions, product.size.options),
        files: { count: 1, pieces: 1, totalPieces: 1 },
      });
      if (!Number.isFinite(price) || price < 0.005) return null;
      minimum = Math.min(minimum, price);
    }
    return minimum;
  } catch {
    return null;
  }
}
