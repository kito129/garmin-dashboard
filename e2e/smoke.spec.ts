import { expect, test, type Page } from "@playwright/test";

// The defaults are the tester that compose.yaml seeds. The prod smoke passes its own.
const email = process.env.E2E_EMAIL ?? "tester@example.com";
const password = process.env.E2E_PASSWORD ?? "e2e-password";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test("login signs the tester in", async ({ page }) => {
  await signIn(page);
});

test("login then Settings shows the version", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await expect(page.getByText(/Risotto Racing Coach v/)).toBeVisible();
});

test("a member gets 404 on an unported api path", async ({ page }) => {
  await signIn(page);
  expect((await page.request.get("/api/activities")).status()).toBe(404);
});

test("every request carries X-Synthetic", async ({ page }) => {
  const request = page.waitForRequest("**/login");
  await page.goto("/login");
  expect((await (await request).allHeaders())["x-synthetic"]).toBe("1");
});

test("a member sees no owner cards and asks for no sync or status", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/api\/(sync|status)(\/|$)/.test(pathname)) asked.push(pathname);
  });
  await signIn(page);
  for (const path of ["/", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  await expect(page.getByText(/Risotto Racing Coach v/)).toBeVisible();
  await expect(page.locator('[data-slot="card-title"]')).toHaveCount(0);
  expect(asked).toEqual([]);
});
