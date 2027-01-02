import assert from "node:assert/strict";
import { test } from "node:test";
import {
  byClient,
  galleryCards,
  nextStep,
  readSelections,
  saveSelection,
  setSeen,
} from "../src/studios/selections.ts";
import { startShop } from "../browser/local.mjs";

test("a selection belongs to its gallery and tells the next step", async (t) => {
  const { db, close } = await startShop({ catalog: false });
  t.after(close);
  await db.prepare("INSERT INTO user(id) VALUES('p')").run();
  await db.prepare("INSERT INTO photographer(userId) VALUES('p')").run();
  const gallery = (id, client, more = {}) =>
    db
      .prepare(
        "INSERT INTO gallery(id,photographerId,title,client,share,opened,expiresAt,created) VALUES(?,'p',?,?,?,?,?,?)",
      )
      .bind(
        id,
        id,
        client,
        more.share ?? null,
        more.opened ?? null,
        more.expiresAt ?? null,
        more.created ?? "2026-01-01",
      )
      .run();
  await gallery("g", "Jana  Vzorová", { share: "s", created: "2026-03-01" });
  await gallery("h", "jana vzorová");
  await gallery("old", "Peter", { expiresAt: 5 });
  await gallery("plain", null);
  const photo = (id, galleryId, ready = 1) =>
    db
      .prepare(
        "INSERT INTO galleryPhoto(id,galleryId,name,size,ready) VALUES(?,?,?,1,?)",
      )
      .bind(id, galleryId, id + ".jpg", ready)
      .run();
  await photo("a", "g");
  await photo("b", "g");
  await photo("late", "g", 0);
  await photo("c", "h");
  const step = async (id) =>
    nextStep((await galleryCards(db, "p")).find((card) => card.id === id));
  assert.equal(await step("g"), "remind");
  assert.equal(await step("h"), "share");
  assert.equal(await step("plain"), "upload");

  const id = crypto.randomUUID();
  const send = (galleryId, photos, more) =>
    saveSelection(db, galleryId, { id, name: "Jana", photos, ...more }, 10);
  // Photos of another gallery, unfinished, unknown or repeated ones.
  for (const photos of [
    [{ id: "a" }, { id: "c" }],
    [{ id: "late" }],
    [{ id: "nope" }],
    [{ id: "a" }, { id: "a" }],
    [],
  ])
    assert.equal(await send("g", photos), false);
  assert.equal(await send("g", [{ id: "a", note: "x".repeat(301) }]), false);
  assert.ok(await send("g", [{ id: "a", note: " bw " }]));
  assert.equal(await step("g"), "selection");
  assert.ok(await setSeen(db, "g", id, true));
  assert.equal(await setSeen(db, "h", id, false), false);
  assert.equal(await step("g"), "remind");

  // Nobody can take over a selection of another gallery.
  assert.equal(await send("h", [{ id: "c" }]), false);
  assert.ok(await send("g", [{ id: "b" }, { id: "a" }], { name: "" }));
  const [selection, ...rest] = await readSelections(db, "g", new Set(["a"]));
  assert.equal(rest.length, 0);
  assert.deepEqual(selection, {
    id,
    name: null,
    sent: 10,
    seen: null,
    photos: [{ id: "a" }],
  });

  for (let i = 1; i < 20; i++)
    assert.ok(await send("g", [{ id: "a" }], { id: crypto.randomUUID() }));
  assert.equal(
    await send("g", [{ id: "a" }], { id: crypto.randomUUID() }),
    false,
  );
  assert.ok(await send("g", [{ id: "a" }]));

  const clients = byClient(await galleryCards(db, "p"), 100);
  assert.deepEqual(
    clients.map(({ galleries }) => galleries.map((card) => card.id)),
    [["g", "h"]],
  );
});
