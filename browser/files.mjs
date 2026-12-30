/** New files wait on the first step until the customer continues. */
export async function leaveFiles(page) {
  const main = page.locator("main");
  await main.locator("#files li").first().waitFor();
  await main
    .getByRole("button", { name: /^(Continue|Pokračovať)$/, disabled: false })
    .click();
  await main.locator("#files").waitFor({ state: "detached" });
}
