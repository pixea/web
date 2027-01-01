import type { OrderItemFilePayload } from "@/db/validation";

export function photoUrl(
  orderId: string,
  file: OrderItemFilePayload,
  full = false,
) {
  return (
    "/api/corrections/" +
    orderId +
    "?key=" +
    encodeURIComponent(file.s3Key) +
    (full ? "" : "&preview=1")
  );
}
