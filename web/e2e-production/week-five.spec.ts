import { test, expect } from "@playwright/test";
import { QrSession } from "./helpers/qr-session";
import { mockIdentity } from "./helpers/identity";

test("verified guest retries a limited batch and tracks it at 360px", async ({
    page,
}) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() =>
        Object.defineProperty(crypto, "randomUUID", { value: undefined }),
    );
    const api = new QrSession();
    api.failure = "limited";
    await api.attach(page);
    await page.goto("/guest/T01#j=first");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.getByRole("button", { name: "Giỏ hàng", exact: true }).click();
    await page.getByRole("button", { name: /Tăng số lượng Trà đào/ }).click();
    const send = page.getByRole("button", { name: "Xác nhận đặt món" });
    await send.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Quá nhiều yêu cầu",
    );
    api.failure = "";
    await send.click();
    await expect(page.getByText("Lần gọi món 01")).toBeVisible();
    expect(api.attempts).toEqual([api.attempts[0], api.attempts[0]]);
    expect(api.orders[0].items[0].quantity).toBe(2);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
});
test("guest can reopen table order history after scanning again in a new tab", async ({
    page,
    context,
}) => {
    const api = new QrSession();
    await api.attach(page);
    await page.goto("/guest/T01#j=first");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.getByRole("button", { name: "Giỏ hàng", exact: true }).click();
    await page.getByRole("button", { name: "Xác nhận đặt món" }).click();
    await expect(page.getByText("Lần gọi món 01")).toBeVisible();
    const other = await context.newPage();
    await api.attach(other);
    await other.goto("/guest/T01#j=first");
    await other.getByRole("button", { name: "Đơn hàng" }).click();
    await expect(other.getByText("Lần gọi món 01")).toBeVisible();
    api.reopen();
    await other.goto("/guest/T01#j=second");
    await other.getByRole("button", { name: "Đơn hàng" }).click();
    await expect(other.getByText("Bạn chưa đặt món nào.")).toBeVisible();
});
test("QR basket caps each dish across variants and the whole batch", async ({
    page,
}) => {
    const api = new QrSession();
    await api.attach(page);
    const line = {
        id: "x",
        menuItemId: "i0",
        variantId: "v0",
        name: "Trà đào",
        variant: "Nhỏ",
        quantity: 6,
        unitPrice: 30000,
        options: [],
        optionIds: [],
        note: null,
    };
    api.cart.items = [
        line,
        { ...line, id: "y", variantId: "v1", variant: "Lớn", quantity: 4 },
    ];
    await page.goto("/guest/T01#j=first");
    await expect(
        page.getByRole("button", { name: /Đã chọn 10/ }),
    ).toBeDisabled();
    await expect(
        page.getByRole("button", { name: "Chọn", exact: true }).first(),
    ).toBeEnabled();
    api.cart.items.push(
        ...["i1", "i2"].map((id) => ({
            ...line,
            id,
            menuItemId: id,
            quantity: 10,
        })),
    );
    await page.reload();
    await expect(page.getByRole("button", { name: /Đã chọn 10/ })).toHaveCount(
        3,
    );
    await expect(page.locator(".qr-add:enabled")).toHaveCount(0);
    await page.getByRole("button", { name: "Giỏ hàng", exact: true }).click();
    await page
        .getByRole("button", { name: /Giảm số lượng/ })
        .first()
        .click();
    await expect(page.getByText("Tạm tính · 29 phần")).toBeVisible();
    await page.getByRole("button", { name: "Thực đơn" }).click();
    await expect(page.locator(".qr-add:enabled")).toHaveCount(1);
});
test("keyboard skips navigation and staff recover a failed menu request", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["catalog.menu.manage"] });
    let status = 500;
    await page.route("**/api/catalog/availability", (route) =>
        route.fulfill({ json: { businessDayId: "day", soldOut: [] } }),
    );
    await page.route("**/api/catalog/menu", (r) =>
        r.fulfill({
            status,
            json: { groups: [], items: [], optionGroups: [] },
        }),
    );
    await page.goto("/menu");
    await expect(
        page
            .getByRole("main")
            .getByRole("alert")
            .getByRole("button", { name: "Thử lại" }),
    ).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(
        page.getByRole("link", { name: "Đến nội dung chính" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    status = 200;
    await page.getByRole("button", { name: "Thử lại" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});
for (const status of [403, 500]) {
    test("staff menu remains usable after HTTP " + status, async ({ page }) => {
        await mockIdentity(page, { permissions: ["catalog.menu.manage"] });
        await page.route("**/api/catalog/menu", (r) =>
            r.fulfill({ status, json: {} }),
        );
        await page.goto("/menu");
        await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
        await expect(
            page.getByRole("button", { name: "Thử lại" }),
        ).toBeEnabled();
    });
}

test("an unavailable variant can be removed after the server rejects a cart", async ({
    page,
}) => {
    const api = new QrSession();
    await api.attach(page);
    await page.goto("/guest/T01#j=first");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.getByRole("button", { name: "Giỏ hàng", exact: true }).click();
    api.sold = true;
    const send = page.getByRole("button", { name: "Xác nhận đặt món" });
    await send.click();
    await expect(send).toBeDisabled();
    await page.getByRole("button", { name: "Xóa Trà đào" }).click();
    await expect(send).toHaveCount(0);
});
