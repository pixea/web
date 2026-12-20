export const money = (amount: number, locale = "sk") =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(
    amount / 100,
  );
