import { test, expect } from "@playwright/test";
import { mockPublicMenu } from "./helpers/public-menu";

test("a read-only grant is sent to the menu without enabling order submission", async ({
    page,
}) => {
    await page.clock.install();
    let revoked = false;
    const menuHeaders: (string | undefined)[] = [];
    page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/public/menu")
            menuHeaders.push(request.headers()["x-guest-client"]);
    });
    await mockPublicMenu(page);
    await page.route("**/api/public/guest-access/exchange", (route) =>
        route.fulfill({ status: 204 }),
    );
    await page.route("**/api/public/guest-access/session", (route) =>
        revoked
            ? route.fulfill({ status: 401, json: { code: "qr.token.revoked" } })
            : route.fulfill({
                  json: {
                      tableName: "Bàn 1",
                      canSubmitOrders: false,
                      grantId: "readonly",
                      expiresAt: new Date(Date.now() + 60000).toISOString(),
                  },
              }),
    );
    await page.goto("/guest/T01#j=one");
    await expect.poll(() => menuHeaders.some(Boolean)).toBe(true);
    await expect(
        page.getByRole("button", { name: "Chọn", exact: true }).first(),
    ).toBeDisabled();
    await expect(
        page.getByRole("button", { name: "Xác nhận đặt món" }),
    ).toHaveCount(0);
    revoked = true;
    await page.clock.fastForward(21000);
    await expect(page.getByRole("status")).toContainText(
        "Phiên gọi món đã kết thúc",
    );
    await expect.poll(() => menuHeaders.at(-1)).toBeUndefined();
    await expect(page.getByText(/Giỏ món/)).toHaveCount(0);
});
