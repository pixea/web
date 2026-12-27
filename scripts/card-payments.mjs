export const sumUp = { basisPoints: 250, fixed: 0 };
export const stripe = { basisPoints: 150, fixed: 25, minimum: 50 };
export const stripePremium = { basisPoints: 280, fixed: 25, minimum: 50 };

function integer(amount) {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError("Expected a non-negative integer");
  }
  return amount;
}

function percentage(cents, basisPoints) {
  return Math.floor(integer(integer(cents) * basisPoints + 5000) / 10000);
}

export function fee(rate, cents) {
  if (cents < (rate.minimum ?? 1)) throw new RangeError("Charge below minimum");
  return percentage(cents, rate.basisPoints) + rate.fixed;
}

export function month(rate, cents, paid) {
  if (!integer(paid)) return { perOrder: null, total: 0 };
  const perOrder = fee(rate, cents);
  return { perOrder, total: integer(paid * perOrder) };
}

export function crossover(premiumShare) {
  if (!Number.isFinite(premiumShare) || premiumShare < 0 || premiumShare > 1) {
    throw new RangeError("Expected a share between zero and one");
  }
  const spread =
    sumUp.basisPoints -
    stripe.basisPoints -
    premiumShare * (stripePremium.basisPoints - stripe.basisPoints);
  return spread <= 0 ? null : ((stripe.fixed - sumUp.fixed) * 10000) / spread;
}

export function transfer(rate, cents, recipients, switched) {
  if (cents < 300) throw new RangeError("Orders must include €3 delivery");
  if (integer(switched) > integer(recipients)) {
    throw new RangeError("More switches than transfers");
  }
  const saved = month(rate, cents, switched).total;
  return {
    onePercent: saved - integer(percentage(cents, 100) * recipients),
    delivery: saved - integer(300 * recipients),
  };
}

function euro(cents) {
  return (cents < 0 ? "−€" : "€") + (Math.abs(cents) / 100).toFixed(2);
}

function cost(rate, cents, paid) {
  const { perOrder, total } = month(rate, cents, paid);
  if (!paid) return "€0.00 / —";
  return `${euro(total)} / ${euro(perOrder)} (${((100 * perOrder) / cents).toFixed(2)}%)`;
}

function table(headings, entries) {
  return [headings, headings.map(() => "---:"), ...entries]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

export function tables() {
  const cards = [
    [0, 0],
    [1, 500],
    [5, 1000],
    [10, 2500],
    [10, 5000],
  ];
  return [
    table(
      [
        "Monthly orders",
        "SumUp online",
        "Stripe standard EEA",
        "Stripe premium EEA",
      ],
      cards.map(([paid, cents]) => [
        paid ? `${paid} × ${euro(cents)}` : "0",
        ...[sumUp, stripe, stripePremium].map((rate) =>
          cost(rate, cents, paid),
        ),
      ]),
    ),
    table(
      [
        "Order",
        "1% cost",
        "1% vs SumUp",
        "1% vs standard Stripe",
        "€3 vs SumUp",
        "€3 vs standard Stripe",
      ],
      [1000, 2500, 5000].map((cents) => {
        const sumUpImpact = transfer(sumUp, cents, 1, 1);
        const stripeImpact = transfer(stripe, cents, 1, 1);
        return [
          cents,
          percentage(cents, 100),
          sumUpImpact.onePercent,
          stripeImpact.onePercent,
          sumUpImpact.delivery,
          stripeImpact.delivery,
        ].map(euro);
      }),
    ),
  ];
}

if (import.meta.main) console.log(tables().join("\n\n"));
