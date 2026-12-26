import type { Locales } from "@/i18n/locales";

type Candidate = {
  userId: string;
  verified: boolean;
  consent: boolean;
  locale: Locales;
  bagId: string;
  saved: string;
  expires: string;
  itemCount: number;
  originalsAvailable: boolean;
  reminded: boolean;
};

export async function checkReminder(
  scheduled: Pick<Candidate, "userId" | "bagId" | "saved">,
  readCurrent: () => Promise<Candidate | undefined>,
  now: number,
  delayHours: number,
) {
  if (!Number.isFinite(delayHours) || delayHours <= 0 || !Number.isFinite(now))
    return;
  const bag = await readCurrent();
  if (
    !bag ||
    !bag.verified ||
    !bag.consent ||
    bag.reminded ||
    !bag.originalsAvailable ||
    !bag.userId ||
    !bag.bagId ||
    bag.itemCount < 1 ||
    bag.userId !== scheduled.userId ||
    bag.bagId !== scheduled.bagId ||
    bag.saved !== scheduled.saved ||
    !(
      Date.parse(bag.saved) <= now - delayHours * 3600000 &&
      Date.parse(bag.expires) > now
    )
  )
    return;
  const sk = bag.locale === "sk";
  const path = sk ? "/sk/objednavka" : "/en/order";
  return {
    key: "bag:" + bag.bagId,
    subject: sk ? "Vaše fotografie sú uložené" : "Your photos are saved",
    action: sk ? "Pokračovať v objednávke" : "Continue my order",
    href: "/" + bag.locale + "/auth?" + new URLSearchParams({ redirect: path }),
    stop: sk ? "Vypnúť pripomienky" : "Stop reminders",
  };
}
