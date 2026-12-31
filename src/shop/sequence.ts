export const stages = ["new", "processed", "prepared", "delivery"] as const;
export const sequence = [...stages, "delivered"] as const;
export type Status = (typeof sequence)[number];

// The email about a new status waits a while, so staff can take it back.
// The id carries the previous status, which is all an undo needs.
export const undoMs = 5 * 60_000;
export const statusMailId = (previous: Status, id: string) =>
  "status-" + previous + "-" + id;
export function previousStatus(mailId: string) {
  const value = /^status-([a-z]+)-/.exec(mailId)?.[1];
  return sequence.find((s) => s === value);
}

export function nextStatuses(status: Status, pendingCorrection: boolean) {
  const options = sequence.slice(sequence.indexOf(status));
  return pendingCorrection && status !== "delivered"
    ? options.filter((option) => option !== "delivered")
    : options;
}
