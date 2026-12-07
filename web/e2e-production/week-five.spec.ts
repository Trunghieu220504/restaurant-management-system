import { test, expect } from "@playwright/test";
import { mockPublicMenu } from "./helpers/public-menu";
import { mockIdentity } from "./helpers/identity";
test("verified guest retries a limited batch and tracks it at 360px", async ({
    page,
}) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addInitScript(() => {
        // Match the Web Crypto API available over a phone's local HTTP connection.
        Object.defineProperty(crypto, "randomUUID", { value: undefined });
    });
    await mockPublicMenu(page);
    const api = "**/api/public/guest-access/";
    await page.route(api + "exchange", (r) => r.fulfill({ status: 204 }));
    await page.route(api + "session", (r) =>
        r.fulfill({
            json: {
                tableName: "Bàn 1",
                canSubmitOrders: true,
                grantId: "grant",
                expiresAt: new Date(Date.now() + 90000).toISOString(),
            },
        }),
    );
    const keys: string[] = [];
    await page.route(api + "batches", async (r) => {
        expect(await r.request().headerValue("Authorization")).toBeNull();
        expect(await r.request().headerValue("X-Guest-Client")).toMatch(
            /^[\da-f-]{36}$/,
        );
        keys.push((await r.request().headerValue("Idempotency-Key"))!);
        const portion = {
            menuItemId: "i0",
            variantId: "v0",
            note: "",
            optionIds: [],
        };
        expect(r.request().postDataJSON().lines).toEqual([portion, portion]);
        if (keys.length === 1)
            return r.fulfill({ status: 429, headers: { "Retry-After": "1" } });
        return r.fulfill({
            json: { id: "batch", status: "CHO_XAC_NHAN", totalAmount: 65000 },
        });
    });
    await page.route(api + "batches/batch", (r) =>
        r.fulfill({ json: { id: "batch", status: "DA_XAC_NHAN" } }),
    );
    await page.goto("/guest/T01#j=one");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    const send = page.getByRole("button", { name: "Gửi đợt gọi món" });
    await page.getByRole("button", { name: /Tăng số lượng Trà đào/ }).click();
    await send.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Quá nhiều yêu cầu",
    );
    await send.click();
    await expect(page.getByText("Đợt vừa gửi · Đã xác nhận")).toBeVisible();
    await expect(page.getByText("Giá trị đợt vừa gửi 65.000 đ")).toBeVisible();
    await expect(page.getByText("Tổng cộng 0 đ", { exact: true })).toHaveCount(
        0,
    );
    await page.reload();
    await expect(page.getByText("Giá trị đợt vừa gửi 65.000 đ")).toBeVisible();
    expect(keys[0]).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(keys).toEqual([keys[0], keys[0]]);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
});
test("guest can reopen table order history after scanning again in a new tab", async ({
    page,
    context,
}) => {
    let browserClient: string | null = null;
    let submitted = false;
    let newSession = false;
    const session = {
        tableName: "Bàn 1",
        canSubmitOrders: true,
        grantId: "grant",
        expiresAt: new Date(Date.now() + 120000).toISOString(),
    };
    const api = "**/api/public/guest-access/";
    await context.route(api + "exchange", async (route) => {
        const client = await route.request().headerValue("X-Guest-Client");
        if (route.request().postDataJSON().joinCode === "two") {
            newSession = true;
            return route.fulfill({ status: 204 });
        }
        if (browserClient) {
            expect(client).toBe(browserClient);
            return route.fulfill({
                status: 400,
                json: { code: "qr.code.used" },
            });
        }
        browserClient = client;
        return route.fulfill({ status: 204 });
    });
    await context.route(api + "session", async (route) => {
        const client = await route.request().headerValue("X-Guest-Client");
        return client && client === browserClient
            ? route.fulfill({
                  json: newSession
                      ? { ...session, grantId: "new-grant" }
                      : session,
              })
            : route.fulfill({ status: 401 });
    });
    await context.route(api + "batches", (route) => {
        if (route.request().method() === "POST") {
            submitted = true;
            return route.fulfill({
                status: 201,
                json: { id: "1", status: "CHO_XAC_NHAN" },
            });
        }
        return route.fulfill({
            json:
                submitted && !newSession
                    ? [
                          {
                              id: "1",
                              createdAt: "2026-12-06T08:30:00Z",
                              totalAmount: 80000,
                              items: [
                                  {
                                      name: "Trà đào",
                                      variant: "Ly",
                                      quantity: 1,
                                      status: "DA_PHUC_VU",
                                      totalAmount: 30000,
                                  },
                                  {
                                      name: "Bún bò",
                                      variant: "Tô",
                                      quantity: 1,
                                      status: "DANG_LAM",
                                      totalAmount: 50000,
                                  },
                              ],
                          },
                      ]
                    : [],
        });
    });
    await context.route(api + "batches/1", (route) =>
        route.fulfill({ json: { id: "1", status: "DA_XAC_NHAN" } }),
    );
    await mockPublicMenu(page);
    await page.goto("/guest/T01#j=one");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.getByRole("button", { name: "Gửi đợt gọi món" }).click();
    await expect(page.getByText("Đợt vừa gửi · Đã xác nhận")).toBeVisible();
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    const total = await page.getByText(/^Tổng cộng /).textContent();
    expect(total).toBeTruthy();

    const rescanned = await context.newPage();
    await mockPublicMenu(rescanned);
    await rescanned.goto("/guest/T01#j=one");
    await expect(rescanned.getByText("Giỏ món · 1 phần")).toBeVisible();
    await expect(rescanned.getByText(/^Tổng cộng /)).toHaveText(total!);
    await rescanned
        .getByRole("button", { name: "Đơn hàng", exact: true })
        .click();
    const history = rescanned.getByRole("region", {
        name: "Đơn hàng",
        exact: true,
    });
    await expect(
        history.getByRole("listitem").filter({ hasText: "Trà đào" }),
    ).toContainText("Đã phục vụ");
    await expect(
        history.getByText("Giá trị đợt gọi món 80.000 đ"),
    ).toBeVisible();
    await expect(history.getByText("50.000 đ", { exact: true })).toBeVisible();
    await expect(
        history.getByRole("listitem").filter({ hasText: "Bún bò" }),
    ).toContainText("Đang chế biến");

    await rescanned.goto("/guest/T01#j=two");
    await expect(
        rescanned.getByRole("button", { name: "Chọn", exact: true }).first(),
    ).toBeVisible();
    await expect(rescanned.getByText(/^Giỏ món ·/)).toHaveCount(0);
    await expect(
        rescanned.getByText("Tổng cộng 0 đ", { exact: true }),
    ).toBeVisible();
    await expect(rescanned.getByText(/^Giá trị đợt vừa gửi/)).toHaveCount(0);
    await rescanned
        .getByRole("button", { name: "Đơn hàng", exact: true })
        .click();
    await expect(
        history.getByText(
            "Chưa có món nào được gọi qua QR trong phiên bàn này.",
        ),
    ).toBeVisible();
});

test("QR basket caps each dish across variants and the whole batch", async ({
    page,
}) => {
    await page.route("**/api/public/menu", (route) =>
        route.fulfill({
            json: {
                businessDayId: "day",
                groups: [
                    {
                        id: "g",
                        name: "Thực đơn",
                        items: ["A", "B", "C", "D"].map((name) => ({
                            id: name,
                            name,
                            variants: (name === "A"
                                ? ["Nhỏ", "Lớn"]
                                : ["Chuẩn"]
                            ).map((variant) => ({
                                id: name + variant,
                                name: variant,
                                price: 30000,
                            })),
                            optionGroups: [],
                        })),
                    },
                ],
            },
        }),
    );
    await page.goto("/guest/T01");
    const addTen = async (name: string) => {
        const card = page
            .getByRole("article")
            .filter({ has: page.getByRole("heading", { name, exact: true }) });
        await card.getByRole("button", { name: "Chọn", exact: true }).click();
        await card
            .getByRole("button", { name: "Tăng số lượng " + name })
            .click({ clickCount: 9 });
        await expect(
            card.getByRole("button", { name: "Tăng số lượng " + name }),
        ).toBeDisabled();
    };
    await addTen("A · Nhỏ");
    const otherVariant = page
        .getByRole("article")
        .filter({ hasText: "A · Lớn" });
    await expect(
        otherVariant.getByRole("button", { name: "Chọn" }),
    ).toBeDisabled();
    await addTen("B · Chuẩn");
    await addTen("C · Chuẩn");
    const otherDish = page
        .getByRole("article")
        .filter({ hasText: "D · Chuẩn" });
    await expect(page.getByText("Giỏ món · 30 phần")).toBeVisible();
    await expect(
        otherDish.getByRole("button", { name: "Chọn" }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Giảm số lượng A · Nhỏ" }).click();
    await expect(otherDish.getByRole("button", { name: "Chọn" })).toBeEnabled();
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
    await mockPublicMenu(page);
    const api = "**/api/public/guest-access/";
    await page.route(api + "exchange", (r) => r.fulfill({ status: 204 }));
    await page.route(api + "session", (r) =>
        r.fulfill({
            json: {
                tableName: "Bàn 1",
                canSubmitOrders: true,
                grantId: "grant",
                expiresAt: new Date(Date.now() + 90000).toISOString(),
            },
        }),
    );
    await page.route(api + "batches", async (r) => {
        await page.route("**/api/public/menu", (r) =>
            r.fulfill({ json: { businessDayId: "day", groups: [] } }),
        );
        return r.fulfill({
            status: 400,
            json: {
                code: "sales.batch.line_invalid",
                lineErrors: [{ lineNo: 1, code: "catalog.item.sold_out" }],
            },
        });
    });
    await page.goto("/guest/T01#j=one");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    const send = page.getByRole("button", { name: "Gửi đợt gọi món" });
    await send.click();
    await expect(send).toBeDisabled();
    await page.getByRole("button", { name: "Bỏ món hết" }).click();
    await expect(send).toHaveCount(0);
});
