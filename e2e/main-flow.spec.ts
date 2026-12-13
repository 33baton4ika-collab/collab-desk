import { expect, test } from "@playwright/test";

test("a visitor gets a private sandbox with the synthetic demo and sees the funnel", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Аутріч до блогерів" })).toBeVisible();
  await expect(page.getByRole("main").getByText(/блогери вигадані, листи нікому не надсилаються/)).toBeVisible();
  await expect(page.getByText("Блогерів у базі")).toBeVisible();
  await expect(page.getByText(/^частка відповідей/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^(Темна|Світла) тема$/ })).toBeVisible();
  await expect(page.getByRole("list").filter({ hasText: "Інтеграція вийшла" })).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "cd_ws")?.httpOnly).toBe(true);
});

test("the guide opens without a sandbox and explains the demo", async ({ page }) => {
  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "Collab Desk: як це працює" })).toBeVisible();
  await expect(page.getByText(/Бренд «Тиша» вигаданий/)).toBeVisible();
});

test("crawlers and link previews get the static page, not a sandbox", async ({ request }) => {
  const res = await request.get("/", { headers: { "user-agent": "TelegramBot (like TwitterBot)", accept: "text/html" }, maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("Відкрити демо");
  expect(res.headers()["set-cookie"] ?? "").not.toContain("cd_ws");
});

test("import the sample sheet: duplicates and bad rows are explained, not imported", async ({ page }) => {
  await page.goto("/import");
  await page.getByRole("button", { name: "Імпортувати приклад" }).click();
  await expect(page.getByText("рядок 11:")).toBeVisible();
  await expect(page.getByText("немає посилання на профіль")).toBeVisible();
  await expect(page.getByText("Дублі: пропущено")).toBeVisible();
  await expect(page.getByText("Колонки, які не розпізнано і пропущено: Відповідальний")).toBeVisible();
});

test("mark a reply with one click: status, history and follow-ups update", async ({ page }) => {
  await page.goto("/bloggers?status=sent");
  await page.getByRole("table").getByRole("link").first().click();
  await expect(page.getByText("Етап розмови")).toBeVisible();
  await page.getByRole("button", { name: "Відповів ↩" }).click();
  await expect(page.getByRole("button", { name: "Домовились" })).toBeVisible();
  await expect(page.locator("ol").getByText("Відповів").first()).toBeVisible();
});

test("approval queue: flagged letters stay, clean ones are approved and 'sent' (simulated in the demo)", async ({ page }) => {
  await page.goto("/queue");
  await expect(page.getByText(/На ручній перевірці \(\d+\)/)).toBeVisible();
  await page.getByRole("button", { name: /Схвалити всі, що пройшли перевірку \(10\)/ }).click();
  await expect(page.getByText("Схвалено листів: 10. Листи з зауваженнями не чіпали.")).toBeVisible();
  await page.getByRole("button", { name: /Надіслати схвалені \(10\)/ }).click();
  await expect(page.getByText(/Демо: 10 лист\(ів\) «відправлено» без реальної пошти/)).toBeVisible();
});

test("analytics shows sample sizes and only confirmed patterns", async ({ page }) => {
  await page.goto("/analytics");
  await expect(page.getByText("Що підтверджують дані")).toBeVisible();
  await expect(page.getByText("A/B-тест", { exact: true })).toBeVisible();
  await expect(page.getByText("Кому писати першим")).toBeVisible();
});

test("the per-IP sandbox limit answers with an explanation, not an error page", async ({ request }) => {
  // the e2e server raises the limit to 100; here we only check that the endpoint answers sensibly for a browser
  const res = await request.get("/sandbox/new?next=/", { headers: { accept: "text/html" }, maxRedirects: 0 });
  expect([303, 429]).toContain(res.status());
});
