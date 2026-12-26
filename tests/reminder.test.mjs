import { test } from "node:test";
import assert from "node:assert/strict";
import { checkReminder } from "../src/shop/reminder.ts";

test("the last eligibility check suppresses outdated, unconsented and unavailable saved bags", async () => {
  const now = Date.parse("2026-01-03T18:00:00Z");
  const bag = {
    userId: "customer",
    verified: true,
    consent: true,
    locale: "sk",
    bagId: "one",
    saved: "2026-01-01T10:00:00Z",
    expires: "2026-01-07T10:00:00Z",
    itemCount: 1,
    originalsAvailable: true,
    reminded: false,
    files: ["private-photo.jpg"],
    email: "customer@example.invalid",
  };
  for (const current of [
    undefined,
    ...[
      { verified: false },
      { consent: false },
      { userId: "" },
      { userId: "someone-else" },
      { bagId: "merged" },
      { itemCount: 0 },
      { originalsAvailable: false },
      { reminded: true },
      { expires: "2026-01-01T13:00:00Z" },
      { saved: "2026-01-03T13:00:00Z" },
      { expires: "unknown" },
    ].map((change) => ({ ...bag, ...change })),
  ]) {
    assert.equal(
      await checkReminder(bag, async () => current, now, 24),
      undefined,
    );
  }
  assert.equal(await checkReminder(bag, async () => bag, now, 0), undefined);
  for (const locale of ["sk", "en"]) {
    const sink = new Map();
    for (let retry = 0; retry < 2; retry++) {
      const message = await checkReminder(
        bag,
        async () => ({ ...bag, locale }),
        now,
        24,
      );
      assert.ok(message.stop);
      assert.equal(
        new URL(message.href, "https://shop.example.invalid").searchParams.get(
          "redirect",
        ),
        locale === "sk" ? "/sk/objednavka" : "/en/order",
      );
      assert.doesNotMatch(
        JSON.stringify(message),
        /private-photo|example.invalid|customer/,
      );
      sink.set(message.key, message);
    }
    assert.equal(sink.size, 1);
  }
});
