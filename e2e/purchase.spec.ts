import { expect, test } from "@playwright/test";
import { signed } from "./helpers";

const API = "http://127.0.0.1:8787/api";

// Purchase in Stripe test mode. Locally the Worker talks to e2e/stripe-stub.mjs and the test
// delivers the signed webhook itself. With STRIPE_E2E_REAL=1 (Eric's test keys set as Worker
// secrets, `stripe listen` forwarding webhooks), it pays on Stripe's hosted test checkout with
// Stripe's published test card instead.
test("buy a felt with ericbucks' Stripe test mode and see it in the locker", async ({ page }) => {
  await page.goto("/casino/?locker=1");
  await page.locator(".join input").fill("p" + Math.random().toString(36).slice(2, 9));
  await page.locator(".join .btn").click();
  const linen = page.locator('.item[data-design="felt.linen"]');
  await expect(linen.locator(".buy")).toHaveText("$1.99"); // price shown before buying
  await linen.locator(".buy").click();

  if (process.env.STRIPE_E2E_REAL) {
    await page.waitForURL(/checkout\.stripe\.com/);
    await page.locator("#cardNumber").fill("4242424242424242");
    await page.locator("#cardExpiry").fill("12 / 34");
    await page.locator("#cardCvc").fill("123");
    await page.locator("#billingName").fill("Test Buyer");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/locker=1&paid=/, { timeout: 60_000 });
  } else {
    await page.waitForURL(/locker=1&paid=/);
    const session = new URL(page.url()).searchParams.get("paid")!;
    const ev = signed({ type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", payment_intent: "pi_" + session } } });
    const r = await page.request.post(`${API}/stripe/webhook`, { headers: { "stripe-signature": ev.header }, data: ev.payload });
    expect(r.status()).toBe(200);
    await page.reload();
  }
  await expect(linen.locator(".buy")).toHaveCount(0);
  await expect(linen.locator(".give")).toBeVisible(); // owned (transfer locked for 30 days)
  await linen.locator(".pick").click();
  await expect(page.locator("body")).toHaveClass(/felt/);
});
