import { test, expect } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";
import { mockPublicMenu } from "./helpers/public-menu";
for (const failure of ["connection lost", "session expired"] as const) {
    test(`staff resumes the same order request after ${failure}`, async ({
        page,
    }) => {
        const identity = await mockIdentity(page, {
            permissions: [
                "sales.orders.manage",
                "sales.batches.confirm",
                "seating.sessions.manage",
            ],
        });
        const row = { active: true, version: "AQ==" };
        await page.route("**/api/catalog/menu", (route) =>
            route.fulfill({
                json: {
                    groups: [{ ...row, id: "g", name: "Trà", sortOrder: 1 }],
                    items: [
                        {
                            ...row,
                            id: "i",
                            groupId: "g",
                            code: "TEA",
                            name: "Trà đào",
                            station: "BAR",
                            imageObjectKey: null,
                            variants: [
                                {
                                    ...row,
                                    id: "v",
                                    itemId: "i",
                                    name: "Ly lớn",
                                    code: "L",
                                    price: 30000,
                                },
                            ],
                            optionGroups: [
                                {
                                    optionGroupId: "og",
                                    minSelections: 0,
                                    maxSelections: 1,
                                },
                            ],
                        },
                    ],
                    optionGroups: [
                        {
                            ...row,
                            id: "og",
                            name: "Topping",
                            type: "TOPPING",
                            options: [
                                {
                                    ...row,
                                    id: "o",
                                    optionGroupId: "og",
                                    name: "Trân châu",
                                    extraPrice: 5000,
                                },
                            ],
                        },
                    ],
                },
            }),
        );
        await page.route("**/api/catalog/availability", (route) =>
            route.fulfill({ json: { businessDayId: "day", soldOut: [] } }),
        );
        await page.route("**/api/seating/board", (route) =>
            route.fulfill({
                json: [
                    {
                        tables: [
                            { id: 1, name: "Bàn 01", session: { id: 42 } },
                        ],
                    },
                ],
            }),
        );
        await page.route("**/api/salesday/current", (route) =>
            route.fulfill({ json: { id: "day", status: "DANG_BAN" } }),
        );
        await page.route("**/api/sales/portions", (route) =>
            route.fulfill({ json: [] }),
        );
        const batches: {
            id: number;
            number: number;
            status: string;
            total: number;
            portions: {
                id: number;
                menuItemName: string;
                variantName: string;
                optionNames: string[];
                unitPrice: number;
                status: string;
            }[];
        }[] = [];
        let created = false,
            firstResponseLost = true,
            createCalls = 0;
        const keys: string[] = [];
        await page.route("**/api/sales/orders**", async (route) => {
            const request = route.request(),
                pathname = new URL(request.url()).pathname;
            if (request.method() === "GET" && pathname.endsWith("/directory"))
                return route.fulfill({
                    json: {
                        items: [],
                        filteredCount: 0,
                        counts: {
                            total: 0,
                            pending: 0,
                            processing: 0,
                            checkout: 0,
                            completed: 0,
                            cancelled: 0,
                        },
                    },
                });
            if (request.method() === "GET" && pathname.endsWith("/session/42"))
                return route.fulfill({ status: 404 });
            if (request.method() === "GET")
                return route.fulfill({
                    json: {
                        total: created ? 1 : 0,
                        items: created
                            ? [
                                  {
                                      id: 1,
                                      code: "DH-0001",
                                      type: "TAI_BAN",
                                      businessDayId: "day",
                                      sessionId: 42,
                                      tableLabel: "Bàn 01",
                                      customerName: null,
                                      batches,
                                  },
                              ]
                            : [],
                    },
                });
            if (pathname.endsWith("/with-first-batch")) {
                expect(request.postDataJSON()).toMatchObject({
                    type: "TAI_BAN",
                    sessionId: 42,
                    businessDayId: null,
                    lines: [
                        { menuItemId: "i", variantId: "v", optionIds: ["o"] },
                    ],
                });
                keys.push((await request.headerValue("Idempotency-Key"))!);
                if (created)
                    return route.fulfill({ json: { id: 1, code: "DH-0001" } });
                if (firstResponseLost && failure === "session expired") {
                    firstResponseLost = false;
                    identity.signedIn = false;
                    return route.fulfill({ status: 401, json: {} });
                }
                created = true;
                createCalls++;
                batches.push({
                    id: 1,
                    number: 1,
                    status: "CHO_XAC_NHAN",
                    total: 35000,
                    portions: [
                        {
                            id: 1,
                            menuItemName: "Trà đào",
                            variantName: "Ly lớn",
                            optionNames: ["Trân châu"],
                            unitPrice: 35000,
                            status: "CHO_XAC_NHAN",
                        },
                    ],
                });
                if (firstResponseLost) {
                    firstResponseLost = false;
                    return route.abort("connectionreset");
                }
                return route.fulfill({
                    status: 201,
                    json: { id: 1, code: "DH-0001" },
                });
            }
            if (pathname.endsWith("/confirm")) {
                batches[0].status = "DA_XAC_NHAN";
                return route.fulfill({ json: {} });
            }
            throw new Error("Unexpected Sales request");
        });
        await page.goto("/orders?view=create");
        await page
            .getByRole("combobox", { name: "Loại đơn", exact: true })
            .selectOption("TAI_BAN");
        await page
            .getByRole("combobox", { name: "Bàn đang phục vụ", exact: true })
            .selectOption("42");
        const create = page.getByRole("button", {
            name: "Tạo đơn và gửi xác nhận",
            exact: true,
        });
        await expect(create).toBeDisabled();
        await page.getByLabel("Món", { exact: true }).selectOption("i");
        await page.getByRole("checkbox", { name: /Trân châu/ }).check();
        await page
            .getByRole("button", { name: "Thêm vào đợt", exact: true })
            .click();
        const cart = page.getByRole("region", { name: "Đợt món đang soạn" });
        const quantity = cart.getByRole("spinbutton", {
            name: "Số lượng",
            exact: true,
        });
        await quantity.fill("0");
        await expect(quantity).toHaveValue("1");
        await quantity.fill("-1");
        await expect(quantity).toHaveValue("1");
        await cart
            .getByRole("button", { name: "Tăng số lượng", exact: true })
            .click();
        await expect(quantity).toHaveValue("2");
        await expect(cart).toContainText("70.000 VND");
        await cart
            .getByRole("button", { name: "Giảm số lượng", exact: true })
            .click();
        await expect(quantity).toHaveValue("1");
        await expect(cart).toContainText("35.000 VND");
        await expect(create).toBeEnabled();
        await create.click();
        if (failure === "session expired") {
            await expect(page).toHaveURL(/\/login(?:\?|$)/);
            expect(createCalls).toBe(0);
            await page.getByLabel("Tài khoản", { exact: true }).fill("ui-test");
            await page
                .getByLabel("Mật khẩu", { exact: true })
                .fill("valid-test-password");
            await page
                .getByRole("button", { name: "Đăng nhập", exact: true })
                .click();
            await page
                .getByRole("link", { name: "Đơn hàng", exact: true })
                .click();
            await expect(
                page.getByRole("heading", {
                    name: "Quản lý đơn hàng",
                    exact: true,
                }),
            ).toBeVisible();
            await page
                .getByRole("link", { name: "Tạo đơn hàng", exact: true })
                .click();
            await expect(
                page.getByRole("combobox", { name: "Bàn đang phục vụ" }),
            ).toHaveValue("42");
        }
        await expect(
            page
                .getByRole("alert")
                .filter({ hasText: "Chưa xác nhận được kết quả" }),
        ).toBeVisible();
        await expect(
            page.getByRole("region", { name: "Đợt món đang soạn" }),
        ).toContainText("Trà đào");
        await page
            .getByRole("button", { name: "Thử lại yêu cầu tạo đơn" })
            .click();
        await expect(
            page.getByRole("heading", { name: "DH-0001 · Bàn 01" }),
        ).toBeVisible();
        await expect(
            page.getByRole("heading", { name: "Đợt 1 · Chờ xác nhận" }),
        ).toBeVisible();
        expect(keys[0]).toBeTruthy();
        expect(keys[1]).toBe(keys[0]);
        await page
            .getByRole("button", { name: "Xác nhận đợt 1", exact: true })
            .click();
        await expect(
            page.getByRole("heading", { name: "Đợt 1 · Đã xác nhận" }),
        ).toBeVisible();
        await page.reload();
        await page.getByRole("button", { name: /DH-0001.*Bàn 01/ }).click();
        await page
            .getByRole("button", { name: "Chờ xác nhận", exact: true })
            .click();
        await expect(
            page.getByRole("heading", { name: "Đợt 1 · Đã xác nhận" }),
        ).toBeVisible();
        expect(createCalls).toBe(1);
    });
}

test("public QR at 360px keeps a private draft and sends no orders", async ({
    page,
}) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const api: string[] = [];
    const menuCredentials: (string | undefined)[] = [];
    page.on("request", (r) => {
        if (new URL(r.url()).pathname.startsWith("/api/")) api.push(r.url());
        if (new URL(r.url()).pathname === "/api/public/menu")
            menuCredentials.push(r.headers()["x-guest-client"]);
    });
    await mockPublicMenu(page);
    await page.route("**/api/public/guest-access/exchange", async (r) => {
        expect(r.request().postDataJSON()).toEqual({
            tableCode: "T04",
            joinCode: "example",
        });
        return r.fulfill({ status: 204 });
    });
    await page.route("**/api/public/guest-access/session", async (r) => {
        expect(await r.request().headerValue("Authorization")).toBeNull();
        expect(await r.request().headerValue("X-Guest-Client")).toMatch(
            /^[\da-f-]{36}$/,
        );
        return r.fulfill({
            json: {
                tableName: "Bàn 4",
                grantId: "read-only",
                expiresAt: new Date(Date.now() + 60000).toISOString(),
            },
        });
    });
    await page.goto("/guest/T04#j=example");
    await expect(page.getByRole("status")).toContainText(
        "Đã vào phiên · Bàn 4",
    );
    await expect(page).toHaveURL(/\/guest\/T04$/);
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await expect(
        page.getByRole("button", { name: "Gửi đợt gọi món" }),
    ).toBeDisabled();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);
    await expect.poll(() => menuCredentials.some(Boolean)).toBe(true);
    expect(
        [...new Set(api.map((url) => new URL(url).pathname))].sort(),
    ).toEqual([
        "/api/public/guest-access/exchange",
        "/api/public/guest-access/session",
        "/api/public/menu",
    ]);
});
