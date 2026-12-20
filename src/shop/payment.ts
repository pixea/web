import { CurrencyCode, encode, PaymentOptions } from "bysquare/pay";
import type { Snapshot } from "./model";

export function payCode(
  bank: NonNullable<Snapshot["bank"]>,
  total: number,
  reference: string,
) {
  return encode({
    payments: [
      {
        type: PaymentOptions.PaymentOrder,
        amount: total / 100,
        variableSymbol: reference,
        currencyCode: CurrencyCode.EUR,
        beneficiary: { name: bank.name },
        bankAccounts: [{ iban: bank.iban }],
      },
    ],
  });
}

export function merchant() {
  const name = process.env.PIXEA_BENEFICIARY?.trim(),
    iban = process.env.PIXEA_IBAN?.replace(/\s/g, "").toUpperCase();
  if (!name || !iban || !/^SK\d{22}$/.test(iban)) return;
  const check = iban.slice(4) + "2820" + iban.slice(2, 4);
  if ([...check].reduce((r, n) => (r * 10 + Number(n)) % 97, 0) !== 1) return;
  return { name, iban };
}
