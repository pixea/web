import { Product } from "@/db/schema";
import { OrderItemPayload } from "@/db/validation";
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
    return (current as Record<string, unknown>)[segment];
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
    return toFiniteNumber(getByPath(this.args.ctx, pathNode.sourceString));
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

function priceSize(dimensions?: number[]) {
  const width = toFiniteNumber(dimensions?.[0]);
  const height = toFiniteNumber(dimensions?.[1]);
  return { width, height, area: (width * height) / 10000 };
}

export const buildPriceContext = (
  product: Product,
  item: Partial<OrderItemPayload>,
) => {
  const filesCount = item.files?.items?.length ?? 0;
  const pieces = item.files?.pieces ?? 1;
  const totalPieces = filesCount * pieces;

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
    product,
    item,
    size: priceSize(item.size?.dimensions),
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

export const calculateItemPrice = (
  product: Product,
  item: Partial<OrderItemPayload>,
) => {
  const formula = product.pricing?.formula;
  if (!formula) return 0;

  const context = buildPriceContext(product, item);

  try {
    const result = evaluatePriceFormula(formula, context);
    if (!Number.isFinite(result)) return 0;
    return Math.max(0, result);
  } catch {
    return 0;
  }
};

export function startingPrice(
  product: Pick<Product, "files" | "size" | "pricing">,
) {
  const formula = product.pricing.formula?.trim();
  if (!formula || (product.files.min ?? 1) > 1 || !product.size.options.length)
    return null;

  const increasingFormula =
    /^(?:[\d.()+*\s]|size\.(?:width|height|area)\b|files\.(?:count|pieces|totalPieces)\b)+$/;
  if (!increasingFormula.test(formula)) return null;

  let minimum = Infinity;
  try {
    for (const { dimensions } of product.size.options) {
      const price = evaluatePriceFormula(formula, {
        size: priceSize(dimensions),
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
