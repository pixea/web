export const stages = ["new", "processed", "prepared", "delivery"] as const;
export const sequence = [...stages, "delivered"] as const;
export type Status = (typeof sequence)[number];

export function nextStatuses(status: Status, pendingCorrection: boolean) {
  const options = sequence.slice(sequence.indexOf(status));
  return pendingCorrection && status !== "delivered"
    ? options.filter((option) => option !== "delivered")
    : options;
}
