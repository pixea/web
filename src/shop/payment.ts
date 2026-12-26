import { CurrencyCode, encode, PaymentOptions } from "bysquare/pay";
import type { Bank } from "./model";

export function payCode(bank: Bank, cents: number, reference: string) {
  return encode({
    payments: [
      {
        type: PaymentOptions.PaymentOrder,
        amount: cents / 100,
        variableSymbol: reference,
        currencyCode: CurrencyCode.EUR,
        beneficiary: { name: bank.name },
        bankAccounts: [{ iban: bank.iban }],
      },
    ],
  });
}
