export const stages = ["new", "processed", "prepared", "delivery"] as const;
export type Stage = (typeof stages)[number];

export type AttentionItem = {
  reason:
    | "bank"
    | "invoice"
    | "verteco"
    | "customer"
    | "review"
    | "stage"
    | "reply"
    | "inbound"
    | "staffMail"
    | "customerMail";
  since: string;
  reference: string;
  href: string;
  orderId?: string;
  detail?: string;
};
export type Sources = Record<
  "orders" | "mail" | "bank" | "invoices" | "corrections" | "replies",
  AttentionItem[] | undefined
>;

export function stageLimits(setting?: string) {
  const limits: Partial<Record<Stage, number>> = {};
  if (!setting) return;
  try {
    const value = JSON.parse(setting);
    for (const stage of stages) {
      if (!Object.hasOwn(value, stage)) continue;
      const hours = value[stage];
      if (!Number.isFinite(hours) || hours <= 0) return;
      limits[stage] = hours;
    }
  } catch {
    return;
  }
  return Object.keys(limits).length ? limits : undefined;
}

export function groupAttention(
  sources: Sources,
  reason: string,
  minHours: number,
  now: number,
) {
  const events = Object.values(sources)
    .flatMap((source) => source ?? [])
    .filter(
      (item) =>
        (!reason || item.reason === reason) &&
        Date.parse(item.since) <= now - minHours * 3600000,
    )
    .sort(
      (a, b) =>
        Date.parse(a.since) - Date.parse(b.since) ||
        a.reference.localeCompare(b.reference),
    );
  const groups = new Map<string, AttentionItem[]>();
  events.forEach((item, index) => {
    const key = item.orderId ? "order:" + item.orderId : "unlinked:" + index;
    const items = groups.get(key);
    if (items) items.push(item);
    else groups.set(key, [item]);
  });
  return [...groups.values()];
}
