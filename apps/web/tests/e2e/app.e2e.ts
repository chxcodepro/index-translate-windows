import { expect, test } from "@playwright/test";

test("a regular browser directs the user to the Windows application", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Index Translate" })).toBeVisible();
  await expect(page.getByText("请运行 Windows 程序打开状态面板。")).toBeVisible();
});
