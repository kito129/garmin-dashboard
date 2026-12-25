import { expect, test, type Page } from "@playwright/test";

// The default is the throwaway password of e2e/compose.ci.yaml. The prod smoke passes its own.
const password = process.env.E2E_PASSWORD ?? "e2e-password";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("login signs in with the password", async ({ page }) => {
  await signIn(page);
  await expect(page).not.toHaveURL(/\/login/);
});

test("login then Settings shows the version", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByText(/Risotto Racing Coach v/)).toBeVisible();
  await expect(page.getByText("Background sync is disabled on this server")).toBeVisible();
});

test("every request carries X-Synthetic", async ({ page }) => {
  const request = page.waitForRequest("**/login");
  await page.goto("/login");
  expect((await (await request).allHeaders())["x-synthetic"]).toBe("1");
});
