import { unzipSync } from "fflate";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";

export async function accountantDownload({
  staff,
  customer,
  guest,
  sk,
  all,
  db,
  bytes,
  final,
}) {
  const path = sk ? "/sk/objednavky/uctovnictvo" : "/en/orders/accounting";
  for (const viewer of [guest, customer]) {
    const response = await viewer.request.get(path);
    assert.doesNotMatch(
      await response.text(),
      /Download ZIP|Stiahnuť ZIP|PX-F-/,
    );
  }
  await staff.goto(path);
  const action = staff.getByRole("button", {
    name: sk ? "Stiahnuť ZIP" : "Download ZIP",
  });
  await action.waitFor();
  const shots = process.env.MONTH_SHOTS;
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await staff.evaluate(() => document.fonts.ready);
    assert.ok(
      await staff.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await staff.screenshot({
      path: shots + (sk ? "/sk-month.png" : "/en-month.png"),
      animations: "disabled",
    });
  }
  const download = async () => {
    const event = staff.waitForEvent("download", { timeout: 45000 });
    await action.click();
    const archive = await event;
    assert.match(
      archive.suggestedFilename(),
      /^Pixea-\d{4}-\d{2}-[a-f0-9]{8}\.zip$/,
    );
    return readFileSync(await archive.path());
  };
  const picker = staff.locator('input[type="month"]');
  const current = await picker.inputValue();
  await staff
    .getByRole("link", { name: sk ? "Predošlý mesiac" : "Previous month" })
    .click();
  await staff
    .getByText(
      sk
        ? "V tomto mesiaci nie sú žiadne záznamy."
        : "No records for this month.",
    )
    .waitFor();
  await picker.fill(current);
  await action.waitFor();
  if (sk) {
    const files = "**/api/invoices/**";
    await staff.route(files, (route) => route.fulfill({ status: 503 }));
    let downloads = 0;
    const count = () => downloads++;
    staff.on("download", count);
    await action.click();
    await staff.getByText(/Balík sa nepodarilo/).waitFor();
    assert.equal(downloads, 0);
    staff.off("download", count);
    await staff.unroute(files);
  }
  const archive = await download();
  const files = unzipSync(archive);
  assert.equal(Object.keys(files).length, 5 + all.length);
  for (const invoice of all) assert.ok(files["PDF/" + invoice.number + ".pdf"]);
  assert.deepEqual(Buffer.from(files["PDF/" + final.number + ".pdf"]), bytes);
  const summaries = Object.entries(files)
    .filter(([name]) => name.endsWith(".csv"))
    .map(([, data]) => new TextDecoder().decode(data))
    .join("\n");
  assert.match(summaries, /PX-D-/);
  assert.doesNotMatch(
    summaries,
    /example.invalid|family.jpg|Júlia|SK31\s*1200/,
  );
  await staff.getByText(/Uložené verzie|Saved versions/).waitFor();
  const other = await download();
  assert.deepEqual(archive, other);
  assert.equal(
    await db.prepare("SELECT COUNT(*) AS n FROM accountingReport").first("n"),
    1,
  );
  if (shots)
    writeFileSync(shots + (sk ? "/sk-month.zip" : "/en-month.zip"), archive);
}
