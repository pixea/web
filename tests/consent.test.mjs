import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrations } from "../scripts/migrations.mjs";
import { agree, withdraw } from "../src/shop/consent.ts";
import { notify } from "../retention/notifications.mjs";

const day = 86400000;
const now = Date.UTC(2027, 0, 10, 9);

function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  t.after(() => sql.close());
  for (const file of migrations()) sql.exec(file.sql);
  sql.exec(`INSERT INTO user(id,email,emailVerified,reminderLocale) VALUES
    ('new','new@example.invalid',1,NULL),
    ('old','old@example.invalid',1,'auto'),
    ('open','open@example.invalid',NULL,NULL)`);
  const prepare = (query) => {
    const stmt = sql.prepare(query);
    const bound = (...args) => ({
      first: () => stmt.get(...args),
      all: () => ({ results: stmt.all(...args) }),
      run: () => stmt.run(...args),
    });
    return { ...bound(), bind: bound };
  };
  const DB = { prepare, batch: (list) => list.map((stmt) => stmt.run()) };
  const choice = (id) =>
    sql.prepare("SELECT reminderLocale r FROM user WHERE id=?").get(id).r;
  const log = () =>
    sql
      .prepare(
        "SELECT state,since,reason FROM retentionLog WHERE key GLOB 'consent:*' ORDER BY rowid",
      )
      .all()
      .map((row) => ({ ...row, reason: JSON.parse(row.reason) }));
  return { DB, sql, choice, log };
}

test("consent is recorded once, with the wording the customer saw", async (t) => {
  const { DB, choice, log } = fixture(t);
  await agree(DB, "new", "sk", "Chcem ponuky", now);
  await agree(DB, "new", "en", "Again", now + 1);
  assert.equal(choice("new"), "sk");
  assert.deepEqual(log(), [
    {
      state: "agreed",
      since: now,
      reason: {
        email: "new@example.invalid",
        locale: "sk",
        wording: "Chcem ponuky",
        agreed: now,
      },
    },
  ]);
  // An automatic "auto" was never consent. An unverified address can't agree.
  await agree(DB, "old", "en", "Offers", now);
  await agree(DB, "open", "en", "Offers", now);
  assert.equal(choice("old"), "en");
  assert.equal(choice("open"), null);
  assert.equal(log().length, 2);
});

test("a withdrawal is confirmed by email once and kept for four years", async (t) => {
  const { DB, sql, choice, log } = fixture(t);
  await agree(DB, "new", "sk", "Chcem ponuky", now);
  await agree(DB, "old", "en", "Offers", now);
  await withdraw(DB, "new", now + day);
  assert.equal(choice("new"), null);
  assert.equal(choice("old"), "en");
  // The proof must outlive the account.
  sql.exec("DELETE FROM user WHERE id='new'");

  const env = { DB, AUTH_SECRET: "test" };
  const sent = [];
  let fail = true;
  const send = (...args) => {
    if (fail) throw Error("Provider unavailable");
    sent.push(args);
  };
  await notify(env, now + 2 * day, send);
  assert.equal(log()[0].state, "withdrawn");
  fail = false;
  await notify(env, now + 3 * day, send);
  await notify(env, now + 4 * day, send);
  assert.equal(sent.length, 1);
  const [, to, subject, text, , html] = sent[0];
  assert.equal(to, "new@example.invalid");
  assert.equal(subject, "Pixea · Pripomienky a ponuky sú vypnuté");
  assert.match(text, /Správy o objednávkach/);
  assert.match(html, /36487708/);
  assert.doesNotMatch(html, /zľav|Obchodné oznámenie/);
  const { state, reason } = log()[0];
  assert.equal(state, "confirmed");
  assert.deepEqual(
    [reason.agreed, reason.withdrawn, reason.confirmed],
    [now, now + day, now + 3 * day],
  );

  await notify(env, now + 4 * 365 * day, send);
  assert.equal(log().length, 2);
  await notify(env, now + 5 * 366 * day, send);
  // A consent that still stands is never removed.
  assert.deepEqual(
    log().map((row) => row.reason.email),
    ["old@example.invalid"],
  );
});

test("someone can agree again after a withdrawal", async (t) => {
  const { DB, choice, log } = fixture(t);
  await agree(DB, "new", "sk", "A", now);
  await withdraw(DB, "new", now + 1);
  await agree(DB, "new", "en", "B", now + 2);
  assert.equal(choice("new"), "en");
  assert.deepEqual(
    log().map((row) => row.state),
    ["withdrawn", "agreed"],
  );
});
