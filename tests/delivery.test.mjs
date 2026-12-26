import { test } from "node:test";
import assert from "node:assert/strict";
import { shipping, shippingQuote } from "../src/shop/delivery.ts";
import { payCode } from "../src/shop/payment.ts";
import { decode } from "bysquare/pay";

test("delivery and collection depend on the enabled method, including a zero fee", () => {
  delete process.env.PIXEA_IBAN;
  delete process.env.PIXEA_SHIPPING;
  assert.equal(shipping(), undefined);
  process.env.PIXEA_SHIPPING = JSON.stringify({
    courier: { fee: 333, collection: 0 },
    zbox: { fee: 225 },
    points: [{ id: "A", label: "Box A" }],
  });
  const config = shipping();
  assert.equal(config.zbox, undefined);
  const input = {
    email: "a@example.invalid",
    phone: "+421 900 000 000",
    delivery: "courier",
    address: { street: "A", zip: "811 01", city: "B" },
    payment: "collection",
    point: "A",
    paymentFee: 999,
  };
  const quote = shippingQuote(config, input);
  assert.equal(quote.deliveryFee, 333);
  assert.equal(quote.paymentFee, 0);
  assert.equal(quote.checkout.point, "");
  assert.equal(
    shippingQuote(config, { ...input, payment: "transfer" }),
    undefined,
  );
  assert.equal(
    shippingQuote(config, { ...input, delivery: "zbox" }),
    undefined,
  );
  process.env.PIXEA_BENEFICIARY = "Test Print";
  process.env.PIXEA_IBAN = "SK5000000000000000000001";
  const pickup = { ...input, delivery: "zbox", payment: "transfer" };
  assert.equal(
    shippingQuote(shipping(), { ...pickup, point: "missing" }),
    undefined,
  );
  assert.equal(
    shippingQuote(shipping(), { ...pickup, payment: "collection" }),
    undefined,
  );
  const confirmed = shippingQuote(shipping(), pickup);
  assert.equal(confirmed.destination, "Box A");
  assert.equal(confirmed.checkout.address.street, "");
  const [payment] = decode(
    payCode(confirmed.bank, 1905, "0000123456"),
  ).payments;
  assert.equal(payment.amount, 19.05);
  assert.equal(payment.variableSymbol, "0000123456");
  assert.equal(payment.currencyCode, "EUR");
  assert.equal(payment.beneficiary.name, "Test Print");
  assert.equal(payment.bankAccounts[0].iban, process.env.PIXEA_IBAN);
});
