import getDb from "@/db";
import { deliverySettings } from "@/db/schema";
import { shipping, merchant } from "./delivery";
import { enabled } from "./invoices/ledger";
import { packetaPoints } from "./packeta";
import type { Shipping } from "./model";

export const defaults = {
  packeta: 369,
  dpd: 492,
  cod: 200,
  locations: ["Po dohode"],
};
export async function savedDelivery() {
  return (await getDb().select().from(deliverySettings).limit(1))[0];
}

export async function currentShipping(
  sample?: Shipping,
): Promise<Shipping | undefined> {
  const saved = await savedDelivery();
  const legacy = shipping();
  // Allow a fixture to exercise a legacy checkout without external requests.
  if (
    !saved &&
    process.env.PIXEA_DELIVERY_FIXTURE === "1" &&
    process.env.PIXEA_SHIPPING
  )
    return legacy;
  const settings = saved ?? defaults;
  const key = process.env.PACKETA_API_KEY;
  const live = process.env.PIXEA_ENVIRONMENT === "production";
  const points =
    live &&
    key &&
    process.env.PACKETA_API_PASSWORD &&
    process.env.PACKETA_SENDER
      ? await packetaPoints(key)
      : live
        ? []
        : (sample?.points ?? legacy?.points ?? []);
  const transfer = sample?.transfer ?? !!merchant();
  const available = transfer ? points : points.filter((p) => !p.noCod);
  return {
    personal: { fee: 0, collection: 0 },
    locations: settings.locations.map((label) => ({ id: label, label })),
    courier: { fee: settings.dpd, collection: settings.cod },
    ...(available.length && {
      zbox: { fee: settings.packeta, collection: settings.cod },
    }),
    points: available,
    suggestions: legacy?.suggestions ?? [],
    transfer,
    recipientRequired: true,
    ...(enabled(process.env) && { billing: true }),
  };
}
