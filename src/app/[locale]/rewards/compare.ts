export function comparePrices(
  price: number,
  cost: number | null,
  reduction: number,
  gallery: number,
) {
  if (
    cost === null ||
    ![price, cost, reduction, gallery].every(Number.isSafeInteger) ||
    price <= 0 ||
    cost < 0 ||
    reduction < 0 ||
    reduction > 100 ||
    gallery < 0 ||
    gallery > 99
  )
    return null;
  const markup = Math.max(0, price - cost);
  const reduceAmount = price - Math.round((markup * reduction) / 100);
  const reduceRate =
    !markup || !reduction
      ? price
      : cost === 0
        ? null
        : Math.round(
            (cost * price * 100) / (price * 100 - markup * (100 - reduction)),
          );
  const prices = (customer: number | null) =>
    customer === null
      ? null
      : {
          customer,
          gallery: customer - Math.round((customer * gallery) / 100),
        };
  return { amount: prices(reduceAmount), rate: prices(reduceRate) };
}
