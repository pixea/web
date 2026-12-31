const labels: Record<string, [string, string]> = {
  partial: ["Partial payment", "Čiastočná úhrada"],
  excess: ["Overpayment", "Preplatok"],
  currency: ["Different currency", "Iná mena"],
  settled: ["Already settled", "Objednávka už bola uhradená"],
  reversal: ["Reversal or debit", "Storno alebo odpis"],
  method: ["Different payment method", "Iný spôsob platby"],
  changed: ["Check order details", "Skontrolujte údaje objednávky"],
  ambiguous: ["Another transfer needs review", "Ďalší prevod na kontrolu"],
  unknown: ["Unmatched transfer", "Nepriradený prevod"],
};
export function reason(value: string, sk: boolean) {
  return (labels[value] ?? labels.unknown)[sk ? 1 : 0];
}
