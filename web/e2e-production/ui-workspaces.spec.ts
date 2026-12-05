import { expect, test, type Page } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";

test.describe("backend timestamp and day status contracts", () => {
    test.use({ timezoneId: "Asia/Ho_Chi_Minh" });

    test("SQL UTC timestamps do not add seven hours to kitchen waits", async ({
        page,
    }) => {
        await mockIdentity(page, {
            permissions: ["fulfillment.kitchen.process"],
        });
        await readFixtures(page);
        await page.route("**/hubs/operations/negotiate**", (route) =>
            route.fulfill({ status: 503, json: {} }),
        );
        await page.route("**/api/fulfillment/snapshot**", (route) =>
            route.fulfill({
                json: {
                    tickets: [
                        {
                            ...tickets[0],
                            status: "MOI",
                            createdAt: new Date(Date.now() - 30000)
                                .toISOString()
                                .replace(/Z$/, ""),
                        },
                    ],
                    tombstones: [],
                },
            }),
        );
        await page.goto("/kitchen");
        await expect(page.getByLabel("Thời gian chờ")).toHaveText(
            /^0 phút \d+ giây$/,
        );
    });

    test("shell follows begin-close, cancel and finalize without navigation", async ({
        page,
    }) => {
        await mockIdentity(page, { permissions: ["salesday.manage"] });
        let current: typeof day | null = { ...day };
        await page.route("**/api/salesday/current", (route) =>
            route.fulfill({ json: current }),
        );
        await page.route("**/api/salesday/day/close-checklist", (route) =>
            route.fulfill({
                json: { dayId: "day", status: current?.status, blockers: [] },
            }),
        );
        await page.route("**/api/salesday/day/begin-close", (route) => {
            current = { ...day, status: "CHO_CHOT" };
            return route.fulfill({
                json: { dayId: "day", status: current.status, blockers: [] },
            });
        });
        await page.route("**/api/salesday/day/cancel-close", (route) => {
            current = { ...day };
            return route.fulfill({
                json: { dayId: "day", status: current.status, blockers: [] },
            });
        });
        await page.route("**/api/salesday/day/settlement-preview", (route) =>
            route.fulfill({
                json: { expectedCash: 0, netRevenue: 0, cost: 0, blockers: [] },
            }),
        );
        await page.route("**/api/salesday/day/finalize", (route) => {
            current = null;
            return route.fulfill({
                json: {
                    dayId: "day",
                    businessDate: day.businessDate,
                    snapshotVersion: 1,
                    netRevenue: 0,
                },
            });
        });
        await page.goto("/sales-day");
        const status = page
            .locator("header")
            .getByRole("link", { name: /Ngày bán|Chưa mở ngày bán/ });
        await expect(status).toContainText("Đang bán");
        await page
            .getByRole("button", { name: "Yêu cầu chốt", exact: true })
            .click();
        await expect(status).toContainText("Chờ chốt");
        await page
            .getByRole("button", { name: "Hủy yêu cầu chốt", exact: true })
            .click();
        await expect(status).toContainText("Đang bán");
        await page
            .getByRole("button", { name: "Yêu cầu chốt", exact: true })
            .click();
        await page.getByLabel("Tiền mặt kiểm đếm", { exact: true }).fill("0");
        await page
            .getByRole("button", { name: "Xác nhận chốt", exact: true })
            .click();
        await expect(
            page.getByText("Đã chốt ngày bán", { exact: true }),
        ).toBeVisible();
        await expect(status).toHaveText("Chưa mở ngày bán");
    });
});

const day = {
    id: "day",
    businessDate: "2026-12-04",
    status: "DANG_BAN",
    openingCash: 0,
    openedAt: "2026-12-04T00:00:00Z",
};
const row = { active: true, version: "AQ==" };
const menu = {
    groups: [{ ...row, id: "g", name: "Món chính", sortOrder: 1 }],
    items: [
        {
            ...row,
            id: "i",
            groupId: "g",
            code: "BUN",
            name: "Bún bò",
            station: "BEP",
            imageObjectKey: null,
            variants: [
                {
                    ...row,
                    id: "v",
                    itemId: "i",
                    code: "STD",
                    name: "Tiêu chuẩn",
                    price: 50000,
                },
            ],
            optionGroups: [],
        },
        {
            ...row,
            active: false,
            id: "old",
            groupId: "g",
            code: "OLD",
            name: "Món đã ngừng",
            station: "BAR",
            imageObjectKey: null,
            variants: [],
            optionGroups: [],
        },
    ],
    optionGroups: [],
};
const orders = [1, 2].map((id) => ({
    id,
    code: `DH-000${id}`,
    type: "TAI_BAN",
    businessDayId: "day",
    sessionId: id * 10,
    tableLabel: `Bàn ${id}`,
    customerName: null,
    batches: [],
}));
const tickets = [1, 2].map((id) => ({
    id,
    portionId: id,
    station: "BEP",
    status: "SAN_SANG",
    createdAt: "2026-12-04T00:00:00Z",
    version: "AAAAAAAAAAE=",
    dishName: "Bún bò",
    variantName: "Tiêu chuẩn",
    optionNames: [],
    note: null,
    orderCode: `DH-000${id}`,
}));

async function readFixtures(page: Page) {
    await page.route("**/api/salesday/current", (route) =>
        route.fulfill({ json: day }),
    );
    await page.route("**/api/catalog/menu", (route) =>
        route.fulfill({ json: menu }),
    );
    await page.route("**/api/catalog/availability", (route) =>
        route.fulfill({ json: { businessDayId: "day", soldOut: [] } }),
    );
    await page.route("**/api/sales/orders/**", (route) =>
        route.fulfill({ json: { items: orders, total: 2 } }),
    );
    await page.route("**/api/sales/portions", (route) =>
        route.fulfill({ json: [] }),
    );
    await page.route("**/api/seating/board", (route) =>
        route.fulfill({
            json: [
                {
                    id: 1,
                    code: "A",
                    name: "Sảnh",
                    tables: [1, 2].map((id) => ({
                        id,
                        code: `T${id}`,
                        name: `Bàn ${id}`,
                        session: {
                            id: id * 10,
                            openedAt: "2026-12-04T00:00:00Z",
                        },
                    })),
                },
            ],
        }),
    );
}

async function realtime(page: Page) {
    await page.route("**/hubs/operations/negotiate**", (route) =>
        route.fulfill({
            json: {
                negotiateVersion: 1,
                connectionId: "fixture",
                connectionToken: "fixture",
                availableTransports: [
                    {
                        transport: "WebSockets",
                        transferFormats: ["Text", "Binary"],
                    },
                ],
            },
        }),
    );
    await page.routeWebSocket("**/hubs/operations**", (socket) => {
        socket.onMessage((raw) => {
            for (const part of String(raw).split("\u001e").filter(Boolean)) {
                const message = JSON.parse(part);
                if (message.protocol) socket.send("{}\u001e");
                else if (message.type === 1 && message.invocationId)
                    socket.send(
                        JSON.stringify({
                            type: 3,
                            invocationId: message.invocationId,
                            result: null,
                        }) + "\u001e",
                    );
            }
        });
    });
}

for (const [label, permissions, path] of [
    ["manager", ["salesday.manage"], "/"],
    ["staff", ["seating.sessions.manage", "sales.orders.manage"], "/tables"],
    ["kitchen", ["fulfillment.kitchen.process"], "/kitchen"],
    ["bar", ["fulfillment.bar.process"], "/kitchen"],
    ["admin", ["identity.accounts.manage", "identity.roles.manage"], "/staff"],
] as const) {
    test(`login routes ${label} from API permissions and supports password visibility`, async ({
        page,
    }) => {
        await mockIdentity(page, {
            signedIn: false,
            permissions: [...permissions],
        });
        await readFixtures(page);
        if (label === "admin")
            await page.route("**/api/identity/accounts**", (route) =>
                route.fulfill({ json: { items: [], total: 0 } }),
            );
        await page.goto("/login");
        await page
            .getByLabel("Tài khoản", { exact: true })
            .fill("any-account-name");
        await page
            .getByLabel("Mật khẩu", { exact: true })
            .fill("FixtureOnly123!");
        await page
            .getByRole("button", { name: "Hiện mật khẩu", exact: true })
            .click();
        await expect(
            page.getByLabel("Mật khẩu", { exact: true }),
        ).toHaveAttribute("type", "text");
        await page
            .getByRole("button", { name: "Ẩn mật khẩu", exact: true })
            .click();
        await page
            .getByRole("button", { name: "Đăng nhập", exact: true })
            .click();
        await expect(page).toHaveURL(
            new RegExp(path === "/" ? "/$" : path + "$"),
        );
        if (label === "admin") {
            await expect(
                page.getByRole("heading", {
                    name: "Quản lý tài khoản",
                    exact: true,
                }),
            ).toBeVisible();
            await expect(
                page.getByRole("heading", {
                    name: "Danh sách tài khoản (0)",
                    exact: true,
                }),
            ).toBeVisible();
        }
    });
}

test("mobile menu traps focus, closes with Escape and returns focus", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "seating.sessions.manage"],
    });
    await readFixtures(page);
    await page.goto("/tables");
    const trigger = page.getByRole("button", { name: "Mở menu", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Điều hướng nhà hàng" });
    await expect(dialog).toBeVisible();
    for (let index = 0; index < 12; index++) {
        await page.keyboard.press("Tab");
        expect(
            await dialog.evaluate((node) =>
                node.contains(document.activeElement),
            ),
        ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
});

test("catalog temporary sold-out stays active and archived history remains available", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["catalog.availability.manage"] });
    await readFixtures(page);
    let sold = false;
    await page.route("**/api/catalog/availability", async (route) => {
        if (route.request().method() === "PUT") {
            expect(route.request().postDataJSON()).toEqual({
                businessDayId: "day",
                kind: "ITEM",
                targetId: "i",
                soldOut: true,
            });
            sold = true;
            return route.fulfill({ status: 204 });
        }
        return route.fulfill({
            json: {
                businessDayId: "day",
                soldOut: sold ? [{ kind: "ITEM", targetId: "i" }] : [],
            },
        });
    });
    await page.goto("/menu");
    await page.getByRole("button", { name: "Chi tiết món Bún bò" }).click();
    await expect(
        page.getByRole("button", { name: "Xóa món", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("heading", { name: "Món đã ngừng", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("switch", { name: "Bán Bún bò", exact: true }).click();
    await expect(
        page.getByRole("switch", { name: "Bán Bún bò", exact: true }),
    ).not.toBeChecked();
    await expect(
        page.getByRole("button", { name: "Đang dùng 1", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page
        .getByRole("button", { name: "Ngừng dùng 1", exact: true })
        .click();
    await expect(
        page.getByRole("heading", { name: "Món đã ngừng", exact: true }),
    ).toBeVisible();
    expect(sold).toBe(true);
});

test("manager can confirm removing a dish from active sales and find it in inactive items", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["catalog.menu.manage"],
    });
    await readFixtures(page);
    const item = menu.items[0];
    let removed = false;
    let writes = 0;
    await page.route("**/api/catalog/menu", (route) =>
        route.fulfill({
            json: {
                ...menu,
                items: menu.items.map((row) =>
                    row.id === item.id && removed
                        ? { ...row, active: false, version: "Ag==" }
                        : row,
                ),
            },
        }),
    );
    await page.route("**/api/catalog/items/" + item.id, (route) => {
        expect(route.request().method()).toBe("PUT");
        expect(route.request().postDataJSON()).toEqual({
            groupId: item.groupId,
            code: item.code,
            name: item.name,
            station: item.station,
            version: item.version,
            active: false,
        });
        writes++;
        if (writes === 1)
            return route.fulfill({
                status: 409,
                json: { code: "catalog.concurrency_conflict" },
            });
        removed = true;
        return route.fulfill({
            json: { ...item, active: false, version: "Ag==" },
        });
    });
    await page.goto("/menu");
    const details = page.getByRole("button", {
        name: "Chi tiết món " + item.name,
    });
    await details.click();
    const remove = page.getByRole("button", { name: "Xóa món", exact: true });
    const dialog = page.getByRole("dialog", { name: "Xóa món " + item.name });
    const cancel = dialog.getByRole("button", { name: "Hủy", exact: true });
    const confirm = dialog.getByRole("button", { name: "Xác nhận xóa món" });
    await remove.click();
    await expect(cancel).toBeFocused();
    await cancel.click();
    expect(writes).toBe(0);
    await remove.click();
    await confirm.click();
    await expect(dialog.getByRole("alert")).toContainText(
        "Dữ liệu đã thay đổi",
    );
    await cancel.click();
    await expect(details).toBeVisible();
    await remove.click();
    await confirm.click();
    await expect(dialog).toBeHidden();
    await expect(details).toHaveCount(0);
    await expect(
        page.getByText("Đã xóa món khỏi thực đơn bán hàng."),
    ).toBeVisible();
    await page.reload();
    await expect(details).toHaveCount(0);
    await page.getByRole("button", { name: /Ngừng dùng/ }).click();
    await expect(details).toBeVisible();
    await details.click();
    await expect(remove).toHaveCount(0);
});

test("staff opens the table order, keeps draft across tabs and serves only its portions", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: [
            "sales.orders.manage",
            "seating.sessions.manage",
            "fulfillment.portions.serve",
        ],
    });
    await readFixtures(page);
    await realtime(page);
    let current = [...tickets];
    const delivered: number[] = [];
    await page.route("**/api/fulfillment/snapshot**", (route) =>
        route.fulfill({ json: { tickets: current, tombstones: [] } }),
    );
    await page.route("**/api/fulfillment/tickets/*/deliver", (route) => {
        const id = Number(
            new URL(route.request().url()).pathname.split("/").at(-2),
        );
        expect(route.request().postDataJSON()).toMatchObject({
            station: "BEP",
            version: "AAAAAAAAAAE=",
        });
        delivered.push(id);
        current = current.filter((ticket) => ticket.id !== id);
        return route.fulfill({
            json: {
                ...tickets.find((ticket) => ticket.id === id),
                status: "DA_GIAO",
                version: "AAAAAAAAAAI=",
            },
        });
    });
    await page.goto("/tables");
    await page
        .getByRole("article", { name: "Bàn 1", exact: true })
        .getByRole("link", { name: "Mở đơn", exact: true })
        .click();
    await expect(
        page.getByRole("heading", { name: "DH-0001 · Bàn 1", exact: true }),
    ).toBeVisible();
    await page.getByLabel("Món", { exact: true }).selectOption("i");
    await page.getByLabel("Ghi chú", { exact: true }).fill("Ít hành");
    await page.getByRole("button", { name: "Giao món", exact: true }).click();
    const queue = page.getByRole("region", {
        name: "Món chờ giao",
        exact: true,
    });
    await expect(
        queue.getByRole("button", { name: "Giao món", exact: true }),
    ).toHaveCount(1);
    await queue.getByRole("button", { name: "Giao món", exact: true }).click();
    await expect(
        queue.getByRole("button", { name: "Giao món", exact: true }),
    ).toHaveCount(0);
    expect(delivered).toEqual([1]);
    await page.getByRole("button", { name: "Gọi món", exact: true }).click();
    await expect(page.getByLabel("Ghi chú", { exact: true })).toHaveValue(
        "Ít hành",
    );
    await page.getByRole("button", { name: /DH-0002/ }).click();
    await page.getByRole("button", { name: "Giao món", exact: true }).click();
    await expect(
        queue.getByRole("button", { name: "Giao món", exact: true }),
    ).toHaveCount(1);
});

test("kitchen board shows all desktop stages, stacks tickets, and never offers delivery", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["fulfillment.kitchen.process"] });
    await readFixtures(page);
    await realtime(page);
    await page.route("**/api/fulfillment/snapshot**", (route) =>
        route.fulfill({ json: { tickets, tombstones: [] } }),
    );
    await page.goto("/kitchen");
    await expect(
        page.getByRole("heading", { name: "Trạm bếp", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Sẵn sàng 2", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
        page.getByRole("button", { name: "Giao món", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("Phiếu #1 · Bếp")).toBeVisible();
    const boxes = await page
        .getByRole("region", { name: "Sẵn sàng", exact: true })
        .getByRole("listitem")
        .evaluateAll((nodes) =>
            nodes.map((node) => node.getBoundingClientRect().toJSON()),
        );
    expect(boxes[1].x).toBe(boxes[0].x);
    expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
    await expect(
        page.getByRole("region", { name: "Mới", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("region", { name: "Đang làm", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Mới 0", exact: true }).click();
    await expect(
        page
            .getByRole("region", { name: "Mới", exact: true })
            .getByText("Chưa có món trong trạng thái này."),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Tải lại hàng đợi", exact: true })
        .click();
    await expect(
        page.getByRole("button", { name: "Mới 0", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
});

test("bar only starts one ticket after acknowledgement and has no finance controls", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["fulfillment.bar.process"] });
    await readFixtures(page);
    await realtime(page);
    let current = tickets.map((ticket) => ({
        ...ticket,
        station: "BAR",
        status: "MOI",
    }));
    let changes = 0;
    await page.route("**/api/fulfillment/snapshot**", (route) =>
        route.fulfill({ json: { tickets: current, tombstones: [] } }),
    );
    await page.route("**/api/fulfillment/tickets/1/start", async (route) => {
        changes++;
        expect(route.request().postDataJSON()).toMatchObject({
            station: "BAR",
            version: "AAAAAAAAAAE=",
        });
        await new Promise((resolve) => setTimeout(resolve, 200));
        current = current.map((ticket) =>
            ticket.id === 1
                ? { ...ticket, status: "DANG_LAM", version: "AAAAAAAAAAI=" }
                : ticket,
        );
        return route.fulfill({ json: current[0] });
    });
    await page.goto("/kitchen");
    await expect(
        page.getByRole("heading", { name: "Trạm Bar", exact: true }),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Bắt đầu", exact: true })
        .first()
        .click();
    await expect(
        page.getByRole("button", { name: "Đang làm 1", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Bắt đầu", exact: true }),
    ).toHaveCount(1);
    expect(changes).toBe(1);
    await expect(
        page.getByRole("button", { name: "Thu tiền", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Giao món", exact: true }),
    ).toHaveCount(0);
});

test("manager overview handles checklist errors without inventing zeros", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: [
            "salesday.manage",
            "sales.orders.manage",
            "seating.sessions.manage",
        ],
    });
    await readFixtures(page);
    let failed = true;
    await page.route("**/api/salesday/day/close-checklist", (route) =>
        failed
            ? route.fulfill({ status: 503, json: {} })
            : route.fulfill({
                  json: {
                      status: "DANG_BAN",
                      blockers: [
                          { code: "salesday.open_orders", count: 5 },
                          { code: "salesday.open_sessions", count: 2 },
                      ],
                  },
              }),
    );
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Máy chủ chưa xử lý được yêu cầu",
    );
    await expect(page.locator("dd")).toHaveCount(0);
    failed = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(page.locator("dd").first()).toHaveText("5");
    await expect(
        page
            .getByRole("region", { name: "Công việc ngày bán" })
            .getByRole("link", { name: "Xem đơn", exact: true }),
    ).toHaveAttribute("href", "/orders");
});

test("reports keep no closed days distinct from zero revenue", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["reporting.read"],
    });
    await page.route("**/api/reporting/**", (route) =>
        route.fulfill({ json: { days: [] } }),
    );
    await page.goto("/reports");
    await expect(
        page.getByRole("region", { name: "Báo cáo chưa có dữ liệu" }),
    ).toContainText("không có nghĩa là doanh thu bằng 0");
    await expect(page.locator("dd")).toHaveCount(0);
});

for (const width of [320, 390, 844, 1440]) {
    test(`staff workspaces fit ${width}px and retain named controls`, async ({
        page,
    }, testInfo) => {
        await page.setViewportSize({
            width,
            height: width === 844 ? 390 : 900,
        });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await mockIdentity(page, {
            permissions: [
                "seating.sessions.manage",
                "sales.orders.manage",
                "catalog.availability.manage",
            ],
        });
        await readFixtures(page);
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        for (const path of ["/tables", "/orders?sessionId=10", "/menu"]) {
            await page.goto(path);
            await expect(page.getByRole("heading").first()).toBeVisible();
            if (path === "/tables")
                await expect(
                    page.getByRole("article", { name: "Bàn 1", exact: true }),
                ).toBeVisible();
            if (path.startsWith("/orders"))
                await expect(
                    page.getByRole("heading", {
                        name: "DH-0001 · Bàn 1",
                        exact: true,
                    }),
                ).toBeVisible();
            if (path === "/menu")
                await expect(
                    page.getByRole("switch", {
                        name: "Bán Bún bò",
                        exact: true,
                    }),
                ).toBeChecked();
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
                `Horizontal overflow on ${path} at ${width}px`,
            ).toBeLessThanOrEqual(width);
            expect(
                await page
                    .getByRole("button")
                    .evaluateAll(
                        (buttons) =>
                            buttons.filter(
                                (button) =>
                                    !button.textContent?.trim() &&
                                    !button.getAttribute("aria-label") &&
                                    !button.getAttribute("title"),
                            ).length,
                    ),
            ).toBe(0);
            if (width === 390 || width === 1440)
                await testInfo.attach(
                    path.split("?")[0].slice(1) + "-" + width,
                    {
                        body: await page.screenshot({
                            path: testInfo.outputPath(
                                path.split("?")[0].slice(1) +
                                    "-" +
                                    width +
                                    ".png",
                            ),
                        }),
                        contentType: "image/png",
                    },
                );
        }
        expect(errors).toEqual([]);
    });
}

test("table deep link finds its open order beyond the first page", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "seating.sessions.manage"],
    });
    await readFixtures(page);
    const calls: string[] = [];
    await page.route("**/api/sales/orders/**", (route) => {
        const url = new URL(route.request().url());
        calls.push(url.search);
        const found =
            url.searchParams.get("pageSize") === "100" &&
            url.searchParams.get("page") === "1";
        return route.fulfill({
            json: {
                total: 101,
                items: found
                    ? [
                          {
                              ...orders[1],
                              id: 101,
                              sessionId: 1010,
                              code: "DH-0101",
                          },
                      ]
                    : [orders[0]],
            },
        });
    });
    await page.goto("/orders?sessionId=1010");
    await expect(
        page.getByRole("heading", { name: "DH-0101 · Bàn 2", exact: true }),
    ).toBeVisible();
    expect(calls.some((value) => value.includes("page=1&pageSize=100"))).toBe(
        true,
    );
});

test("offline kitchen reads the server snapshot and disables writes until reconnected", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["fulfillment.bar.process"] });
    await readFixtures(page);
    await page.route("**/hubs/operations/negotiate**", (route) =>
        route.fulfill({ status: 503, json: {} }),
    );
    await page.route("**/api/fulfillment/snapshot**", (route) =>
        route.fulfill({
            json: {
                tickets: [{ ...tickets[0], station: "BAR", status: "MOI" }],
                tombstones: [],
            },
        }),
    );
    await page.goto("/kitchen");
    await expect(page.getByText("Phiếu #1 · Bar")).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Bắt đầu", exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Mất kết nối",
    );
    await expect(
        page
            .getByRole("region", { name: "Mới", exact: true })
            .getByText("Chưa có món trong trạng thái này."),
    ).toHaveCount(0);
});

test("kitchen day status does not expose opening cash or closing commands", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["fulfillment.kitchen.process"] });
    await readFixtures(page);
    await page.goto("/sales-day");
    await expect(
        page.getByRole("heading", { name: "Ngày bán", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Tiền đầu ngày", { exact: true })).toHaveCount(
        0,
    );
    await expect(
        page.getByRole("button", { name: "Yêu cầu chốt", exact: true }),
    ).toHaveCount(0);
});

test("cash collection keeps input across tabs and retries the same payment key", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    let paid = false;
    const keys: string[] = [];
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                obligation: 50000,
                netCollected: paid ? 50000 : 0,
                due: paid ? 0 : 50000,
                reserved: 0,
                available: paid ? 0 : 50000,
                payments: [],
            },
        }),
    );
    await page.route("**/api/billing/invoices/9/payments", async (route) => {
        keys.push((await route.request().headerValue("Idempotency-Key"))!);
        expect(route.request().postDataJSON()).toMatchObject({
            businessDayId: "day",
            method: "TIEN_MAT",
            amount: 50000,
            tendered: 50000,
        });
        if (keys.length === 1) return route.fulfill({ status: 503, json: {} });
        paid = true;
        return route.fulfill({ json: { id: 1, replayed: false } });
    });
    await page.goto("/orders?orderId=1&tab=pay");
    await page
        .getByRole("button", { name: "Điền số tiền còn lại", exact: true })
        .click();
    await page.getByRole("button", { name: "Gọi món", exact: true }).click();
    await page.getByRole("button", { name: "Thu tiền", exact: true }).click();
    await expect(page.getByLabel("Số tiền thu")).toHaveValue("50.000");
    await page
        .getByRole("button", { name: "Ghi nhận khoản thu", exact: true })
        .click();
    await expect(
        page
            .getByRole("region", { name: "Hóa đơn và thu tiền" })
            .getByRole("alert"),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Ghi nhận khoản thu", exact: true })
        .click();
    await expect(page.getByTestId("invoice-due")).toHaveText("0 VND");
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[a-f\d-]{36}$/i);
    expect(keys[1]).toBe(keys[0]);
    await expect(
        page.getByRole("button", { name: "Ghi nhận khoản thu", exact: true }),
    ).toHaveCount(0);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
});

test("staff counts never request the manager-only ingredient catalog", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["inventory.counts.enter"] });
    await readFixtures(page);
    let catalogReads = 0;
    await page.route("**/api/inventory/catalog", (route) => {
        catalogReads++;
        return route.fulfill({ status: 403, json: { code: "Forbidden" } });
    });
    await page.route("**/api/inventory/days/day/counts", (route) =>
        route.fulfill({
            json: [
                {
                    ingredientId: 1,
                    name: "Gạo",
                    openingQuantity: 0,
                    draft: 0,
                    approved: null,
                    version: "AQ==",
                },
            ],
        }),
    );
    await page.goto("/inventory");
    await expect(page.getByLabel("Số đếm Gạo", { exact: true })).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Lưu nháp", exact: true }),
    ).toBeEnabled();
    await expect(
        page.getByRole("button", { name: "Duyệt", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Nguyên liệu", exact: true }),
    ).toHaveCount(0);
    await page
        .getByRole("button", { name: "Tải lại kho", exact: true })
        .click();
    await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
    expect(catalogReads).toBe(0);
});

test("order drafts stay with their order and retain every line after a failed send", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["sales.orders.manage"] });
    await readFixtures(page);
    let sends = 0;
    await page.route("**/api/sales/orders/1/batches", (route) => {
        sends++;
        expect(route.request().postDataJSON().lines).toHaveLength(2);
        return route.fulfill({ status: 503, json: {} });
    });
    await page.goto("/orders?orderId=1");
    const draft = page.getByRole("region", { name: "Đợt món đang soạn" });
    await page.getByLabel("Món", { exact: true }).selectOption("i");
    await page
        .getByRole("button", { name: "Thêm vào đợt", exact: true })
        .click();
    await page
        .getByRole("button", { name: "Thêm vào đợt", exact: true })
        .click();
    await expect(draft.getByRole("listitem")).toHaveCount(2);
    await page.getByRole("button", { name: /DH-0002.*Bàn 2/ }).click();
    await expect(draft.getByRole("listitem")).toHaveCount(0);
    await page.getByRole("button", { name: /DH-0001.*Bàn 1/ }).click();
    await expect(draft.getByRole("listitem")).toHaveCount(2);
    await page
        .getByRole("button", { name: "Gửi đợt món", exact: true })
        .click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await expect(draft.getByRole("listitem")).toHaveCount(2);
    expect(sends).toBe(1);
});
