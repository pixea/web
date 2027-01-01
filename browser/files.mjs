/** New uploads advance automatically. Files can still be revisited. */
export async function leaveFiles(page) {
  const main = page.locator("main");
  const files = main.locator("#files li").first();
  const print = main.locator("#print-request, #settings, #photos").first();
  await files.or(print).first().waitFor();
  if (await files.isVisible()) {
    await main
      .getByRole("button", { name: /^(Continue|Pokračovať)$/, disabled: false })
      .click();
    await main.locator("#files").waitFor({ state: "detached" });
  }
}
