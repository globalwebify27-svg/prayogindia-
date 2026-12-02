import { test, expect } from "@playwright/test";

test.describe("Prayog India Critical E2E Flows", () => {
  test("storefront loads catalog and opens product discovery", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Prayog India/i);
    await expect(page.locator("body")).toContainText(/Arduino|Robotics|STEM/i);
  });

  test("checkout enforces payment/order security on unauthenticated submission", async ({
    request,
  }) => {
    const res = await request.post("/api/orders", {
      data: {
        items: [{ productId: "1", quantity: 1, price: 1499 }],
        paymentMethod: "upi",
      },
    });
    expect([400, 401, 403]).toContain(res.status());
  });

  test("admin order & cancellation endpoints reject unauthenticated callers", async ({
    request,
  }) => {
    const ordersRes = await request.get("/api/admin/orders");
    expect([401, 403]).toContain(ordersRes.status());

    const cancelRes = await request.get("/api/admin/cancellations");
    expect([401, 403]).toContain(cancelRes.status());
  });

  test("offline POS store routes render kiosk lock gate cleanly", async ({ page }) => {
    await page.goto("/walk-in/patna");
    await expect(page.locator("body")).toContainText(/Patna|Unlock|Terminal|POS/i);
  });
});
