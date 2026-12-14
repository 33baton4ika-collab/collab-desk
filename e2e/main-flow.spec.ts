import { expect, test } from "@playwright/test";

// the first-visit intro covers the page; every test except the intro's own starts as a returning visitor
test.beforeEach(async ({ page }, info) => {
  if (!info.title.startsWith("welcome")) await page.addInitScript(() => localStorage.setItem("cd-welcome-seen", "1"));
});

test("welcome intro: shown on the first visit, walked through, not shown again", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Добрий день!" })).toBeVisible();
  for (let i = 0; i < 7; i++) await dialog.getByRole("button", { name: "Далі →" }).click();
  await expect(dialog.getByText("Не переживайте, якщо щось забудете")).toBeVisible();
  await dialog.getByRole("button", { name: "Почати" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Аутріч до блогерів" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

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
  await page.locator("tbody a").first().click();
  await expect(page.getByText("Етап розмови")).toBeVisible();
  await page.getByRole("button", { name: "Відповів ↩" }).click();
  await expect(page.getByRole("button", { name: "Домовились" })).toBeVisible();
  await expect(page.locator("ol").getByText("Відповів").first()).toBeVisible();
});

test("approval queue: flagged letters stay, clean ones are approved and 'sent' (simulated in the demo)", async ({ page }) => {
  await page.goto("/queue");
  await expect(page.getByRole("heading", { name: /Знайдено помилки \(\d+\)/ })).toBeVisible();
  await page.getByRole("button", { name: /Схвалити всі, що пройшли перевірку \(10\)/ }).click();
  await expect(page.getByText("Схвалено листів: 10. Листи з зауваженнями не чіпали.")).toBeVisible();
  await page.getByRole("button", { name: /Надіслати схвалені \(10\)/ }).click();
  await expect(page.getByText(/Демо: 10 лист\(ів\) «відправлено» без реальної пошти/)).toBeVisible();
});

test("flagged letter: the fix is shown as before/after and approved in one click", async ({ page }) => {
  await page.goto("/queue?show=review");
  await expect(page.getByRole("heading", { name: /Знайдено помилки/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Схвалені, чекають відправки/ })).toHaveCount(0);
  await expect(page.getByText("Лист після виправлення: усі перевірки пройдено").first()).toBeVisible();
  const heading = page.getByRole("heading", { name: /Знайдено помилки \(\d+\)/ });
  const before = Number((await heading.textContent())!.match(/\((\d+)\)/)![1]);
  await page.getByRole("button", { name: "Схвалити виправлений лист" }).first().click();
  // the approved letter leaves this tab and moves to "approved"
  await expect(page.getByRole("heading", { name: `Знайдено помилки (${before - 1})` })).toBeVisible();
});

test("money: budget, payments and cost per 1000 views, and a deal can be edited on the blogger page", async ({ page }) => {
  await page.goto("/money");
  await expect(page.getByRole("heading", { name: "Інтеграції та гроші" })).toBeVisible();
  await expect(page.getByText("Бюджет на інтеграції")).toBeVisible();
  await expect(page.getByText("Виручка за промокодами")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Окупність: де інтеграції продають" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "За розміром аудиторії" })).toHaveCount(2);
  await page.locator(`main a[href^="/bloggers/"]`).first().click();
  await expect(page.getByRole("heading", { name: "Угода й результат" })).toBeVisible();
  await page.getByLabel("Гонорар, грн").fill("9 000");
  await page.getByRole("button", { name: "Зберегти" }).click();
  await expect(page.getByText("Збережено.")).toBeVisible();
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
