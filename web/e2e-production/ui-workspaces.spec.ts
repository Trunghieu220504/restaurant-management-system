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
                        status: "DANG_DUNG",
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

async function realtime(
    page: Page,
    push?: { target: string; payload: unknown },
) {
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
                if (message.protocol) {
                    socket.send("{}\u001e");
                    if (push) {
                        const frame =
                            JSON.stringify({
                                type: 1,
                                target: push.target,
                                arguments: [push.payload],
                            }) + "\u001e";
                        socket.send(frame + frame);
                    }
                } else if (message.type === 1 && message.invocationId)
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

test("staff sees the incident decision on the orders screen", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Staff"],
        permissions: ["sales.orders.manage"],
    });
    await readFixtures(page);
    await realtime(page, {
        target: "IncidentDecided",
        payload: {
            eventId: "decision-for-incident-3",
            occurredAt: "2026-12-06T12:00:00Z",
            payload: {
                incidentId: 3,
                ticketId: 59,
                decision: "LAM_LAI",
                reason: "Món chưa đúng yêu cầu",
                remakeTicketId: 60,
            },
        },
    });
    await page.goto("/orders");
    await expect(page.getByText("Sự cố #3 · Phiếu #59")).toHaveCount(1);
    await expect(
        page.getByText("Làm lại món (phiếu mới #60). Món chưa đúng yêu cầu"),
    ).toBeVisible();
});

for (const [label, permissions, path] of [
    ["manager", ["salesday.manage"], "/"],
    ["staff", ["seating.sessions.manage", "sales.orders.manage"], "/tables"],
    ["kitchen", ["fulfillment.kitchen.process"], "/kitchen"],
    ["bar", ["fulfillment.bar.process"], "/bar"],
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

test("dish details use the matching demo photo until a replacement is uploaded", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["catalog.availability.manage"] });
    await readFixtures(page);
    const id = "f5a78aa3-22e4-4a8d-9755-c324e65186f0";
    const folder = id.replaceAll("-", "");
    const oldKey = `menu/${folder}/77a5c6e67b11038cff6df418d5b883c7ca51bf46ddf9b0f43687de56d860447c.jpg`;
    const newPhoto = `${"b".repeat(64)}.webp`;
    let imageObjectKey = oldKey;
    await page.route("**/api/catalog/menu", (route) =>
        route.fulfill({
            json: {
                ...menu,
                groups: [
                    ...menu.groups,
                    { ...menu.groups[0], id: "drinks", name: "Đồ uống" },
                ],
                items: [
                    { ...menu.items[0], id, imageObjectKey },
                    { ...menu.items[1], groupId: "drinks", active: true },
                ],
            },
        }),
    );
    await page.route(
        `**/api/public/menu-images/${folder}/${newPhoto}`,
        (route) =>
            route.fulfill({
                path: "public/images/demo-menu/bun-bo-hue.webp",
                contentType: "image/webp",
            }),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/menu");
    const bun = page.getByRole("button", { name: "Chi tiết món Bún bò" });
    const categories = page.getByRole("navigation", {
        name: "Lọc theo nhóm món",
    });
    await categories.getByRole("button", { name: "Món chính" }).click();
    await expect(
        page.getByRole("button", { name: "Đang dùng 1", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Chi tiết món Món đã ngừng" }),
    ).toHaveCount(0);
    await categories.getByRole("button", { name: "Tất cả món" }).click();
    await bun.scrollIntoViewIfNeeded();
    const scrollBeforeDetail = await page.evaluate(() => window.scrollY);
    await bun.click();
    const detail = page.getByRole("dialog", { name: "Bún bò", exact: true });
    await expect(
        detail.getByRole("button", { name: "Đóng chi tiết món", exact: true }),
    ).toBeFocused();
    await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBe(scrollBeforeDetail);
    for (let index = 0; index < 8; index++) {
        await page.keyboard.press("Tab");
        expect(
            await detail.evaluate((node) =>
                node.contains(document.activeElement),
            ),
        ).toBe(true);
    }
    await expect(
        detail.getByRole("heading", { name: "Bún bò", exact: true }),
    ).toBeInViewport();
    const image = page.getByRole("img", { name: "Bún bò" });
    await expect(image).toHaveAttribute(
        "src",
        /\/images\/demo-menu\/bun-bo-hue\.webp$/,
    );
    await image.scrollIntoViewIfNeeded();
    await expect
        .poll(() =>
            image.evaluate((element: HTMLImageElement) => element.naturalWidth),
        )
        .toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
    await expect(bun).toBeFocused();
    await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBe(scrollBeforeDetail);
    await page
        .getByRole("button", { name: "Chi tiết món Món đã ngừng" })
        .click();
    await expect(image).toHaveCount(0);
    await expect(
        page.getByText("Chưa có ảnh món", { exact: true }),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Đóng chi tiết", exact: true })
        .click();
    await bun.click();
    await page.keyboard.press("Escape");
    imageObjectKey = `menu/${folder}/${newPhoto}`;
    await page.getByRole("button", { name: "Tải lại", exact: true }).click();
    await bun.click();
    await expect(image).toHaveAttribute(
        "src",
        new URL(`/api/public/menu-images/${folder}/${newPhoto}`, page.url())
            .href,
    );
    await image.scrollIntoViewIfNeeded();
    await expect
        .poll(() =>
            image.evaluate((element: HTMLImageElement) => element.naturalWidth),
        )
        .toBeGreaterThan(0);
});

for (const [role, station, permission] of [
    ["Kitchen", "BEP", "fulfillment.kitchen.process"],
    ["Bar", "BAR", "fulfillment.bar.process"],
] as const) {
    test(`${role} switches stay active during background refresh and update after saving`, async ({
        page,
    }) => {
        await mockIdentity(page, {
            roles: [role],
            permissions: ["catalog.availability.manage", permission],
        });
        await readFixtures(page);
        await page.route("**/api/catalog/menu", (route) =>
            route.fulfill({
                json: {
                    ...menu,
                    items: menu.items.map((item) => ({ ...item, station })),
                },
            }),
        );
        let holdRead = false;
        let readHeld = false;
        let soldOut = false;
        let releaseRead!: () => void;
        const delayedRead = new Promise<void>((resolve) => {
            releaseRead = resolve;
        });
        await page.route("**/api/catalog/availability", async (route) => {
            if (route.request().method() === "PUT") {
                soldOut = route.request().postDataJSON().soldOut;
                return route.fulfill({ status: 204 });
            }
            if (holdRead) {
                holdRead = false;
                readHeld = true;
                await delayedRead;
            }
            return route.fulfill({
                json: {
                    businessDayId: "day",
                    soldOut: soldOut
                        ? [{ kind: "VARIANT", targetId: "v" }]
                        : [],
                },
            });
        });
        await page.goto("/availability");
        const toggle = page.getByRole("switch", {
            name: /Bún bò · Tiêu chuẩn/,
        });
        const reload = page.getByRole("button", {
            name: "Tải lại tình trạng bán",
        });
        try {
            await expect(toggle).toBeChecked();
            holdRead = true;
            await expect.poll(() => readHeld).toBe(true);
            await expect(reload).toHaveAttribute("aria-busy", "true");
            await expect(toggle).toBeEnabled();
            await expect(toggle).toBeChecked();
        } finally {
            releaseRead();
        }
        await toggle.click();
        await expect(toggle).not.toBeChecked();
        await toggle.click();
        await expect(toggle).toBeChecked();
    });
}

test("catalog reload refreshes both menu data and selling status", async ({
    page,
}) => {
    await mockIdentity(page, { permissions: ["catalog.availability.manage"] });
    await readFixtures(page);
    let changed = false;
    let failed = false;
    await page.route("**/api/catalog/menu", (route) =>
        route.fulfill({
            json: {
                ...menu,
                items: menu.items.map((item) =>
                    changed && item.id === "i"
                        ? { ...item, name: "Bún bò Huế" }
                        : item,
                ),
            },
        }),
    );
    await page.route("**/api/catalog/availability", (route) =>
        failed
            ? route.fulfill({ status: 500 })
            : route.fulfill({
                  json: {
                      businessDayId: "day",
                      soldOut: changed ? [{ kind: "ITEM", targetId: "i" }] : [],
                  },
              }),
    );
    await page.goto("/menu");
    await expect(
        page.getByRole("switch", { name: "Bán Bún bò", exact: true }),
    ).toBeChecked();
    changed = true;
    await page.getByRole("button", { name: "Tải lại", exact: true }).click();
    await expect(
        page.getByText("Đã cập nhật thực đơn và trạng thái bán."),
    ).toBeVisible();
    await expect(
        page.getByRole("switch", { name: "Bán Bún bò Huế", exact: true }),
    ).not.toBeChecked();
    changed = false;
    await page.getByRole("button", { name: "Tải lại", exact: true }).click();
    const toggle = page.getByRole("switch", {
        name: "Bán Bún bò",
        exact: true,
    });
    await expect(toggle).toBeChecked();
    failed = true;
    await page.getByRole("button", { name: "Tải lại", exact: true }).click();
    await expect(page.getByText("Không thể đọc tình trạng bán.")).toBeVisible();
    await expect(toggle).toBeChecked();
    await expect(toggle).toBeDisabled();
    await expect(
        page.getByText("Đã cập nhật thực đơn và trạng thái bán."),
    ).toHaveCount(0);
    failed = false;
    await page.getByRole("button", { name: "Tải lại", exact: true }).click();
    await expect(toggle).toBeEnabled();
    await expect(toggle).toBeChecked();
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
    await page
        .getByRole("button", { name: "Đóng chi tiết", exact: true })
        .click();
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
    await expect(queue.getByText("Đã giao Bún bò.")).toBeVisible();
    await queue.getByRole("button", { name: "Đã giao 1" }).click();
    await expect(
        queue.getByRole("region", { name: "Đã giao", exact: true }),
    ).toContainText("Phiếu #1");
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

test("delivery works over HTTP and retains the served ticket when reopening the order", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: [
            "sales.orders.manage",
            "fulfillment.portions.serve",
            "billing.payments.collect",
        ],
    });
    await readFixtures(page);
    await page.route("**/hubs/operations/negotiate**", (route) =>
        route.fulfill({ status: 503, json: {} }),
    );
    let ticket = { ...tickets[0] };
    await page.route("**/api/fulfillment/snapshot**", (route) => {
        const orderId = new URL(route.request().url()).searchParams.get(
            "orderId",
        );
        const served = ticket.status === "DA_GIAO";
        return route.fulfill({
            json: {
                tickets: orderId === "1" || !served ? [ticket] : [],
                tombstones: served
                    ? [{ id: ticket.id, version: ticket.version }]
                    : [],
            },
        });
    });
    await page.route("**/api/fulfillment/tickets/1/deliver", (route) => {
        expect(route.request().postDataJSON()).toMatchObject({
            station: "BEP",
            version: tickets[0].version,
        });
        ticket = { ...ticket, status: "DA_GIAO", version: "AAAAAAAAAAI=" };
        return route.fulfill({ json: ticket });
    });
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                obligation: 50000,
                netCollected: 0,
                due: 50000,
                reserved: 0,
                available: 50000,
                payments: [],
            },
        }),
    );
    await page.goto("/orders?orderId=1&tab=serve");
    const queue = page.getByRole("region", { name: "Món chờ giao" });
    await queue.getByRole("button", { name: "Giao món", exact: true }).click();
    await expect(
        queue.getByRole("button", { name: "Đã giao 1" }),
    ).toBeVisible();
    await page.reload();
    await queue.getByRole("button", { name: "Đã giao 1" }).click();
    await expect(
        queue.getByRole("region", { name: "Đã giao", exact: true }),
    ).toContainText("Phiếu #1");
    await page.getByRole("button", { name: "Thu tiền", exact: true }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("50.000 VND");
});

test("manager can report a second ticket after submitting and deciding an incident", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: [
            "sales.orders.manage",
            "fulfillment.incidents.report",
            "fulfillment.incidents.approve",
        ],
    });
    await readFixtures(page);
    const pending = new Map<
        number,
        { id: number; ticketId: number; version: string; reason: string }
    >();
    const requests: string[] = [];
    await page.route("**/api/fulfillment/incident-tickets**", (route) => {
        const orderId = new URL(route.request().url()).searchParams.get(
            "orderId",
        );
        return route.fulfill({
            json: tickets.filter(
                ({ id }) =>
                    (!orderId || orderId === String(id)) && !pending.has(id),
            ),
        });
    });
    await page.route("**/api/fulfillment/incidents", (route) =>
        route.fulfill({ json: [...pending.values()] }),
    );
    await page.route("**/api/fulfillment/tickets/*/incidents", (route) => {
        const ticketId = Number(
            new URL(route.request().url()).pathname.split("/").at(-2),
        );
        const { version, reason, requestKey } = route.request().postDataJSON();
        expect(version).toBe(tickets[0].version);
        requests.push(requestKey);
        const row = { id: ticketId, ticketId, reason, version };
        pending.set(ticketId, row);
        return route.fulfill({ json: row });
    });
    await page.route("**/api/fulfillment/incidents/1/decision", (route) => {
        expect(route.request().postDataJSON()).toMatchObject({
            decision: "LAM_LAI",
            reason: "Làm lại đúng món",
        });
        pending.delete(1);
        return route.fulfill({ json: {} });
    });
    await page.goto("/orders?orderId=1&view=incidents");
    const picker = page.getByRole("combobox", { name: "Phiếu chế biến" });
    const reason = page.getByLabel("Lý do báo sự cố");
    await picker.selectOption("1");
    await reason.fill("Món không đúng");
    await page.getByRole("button", { name: "Gửi báo cáo" }).click();
    await expect(page.getByText("Đã gửi báo cáo sự cố.")).toBeVisible();
    await page.getByRole("button", { name: "Xử lý", exact: true }).click();
    const decision = page.getByRole("combobox", { name: "Quyết định" });
    await decision.focus();
    await page.getByLabel("Lý do xử lý").fill("Làm lại đúng món");
    const required = page.getByText("Vui lòng chọn một mục.");
    const confirm = page.getByRole("button", { name: "Xác nhận quyết định" });
    await expect(required).toBeVisible();
    await expect(confirm).toBeDisabled();
    await decision.press("ArrowDown");
    await expect(decision).toHaveValue("LAM_LAI");
    await expect(required).toBeHidden();
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(page.getByText("Đã xử lý sự cố.")).toBeVisible();
    await page.getByRole("button", { name: "Xem tất cả đơn đang mở" }).click();
    await picker.selectOption("2");
    await expect(reason).toHaveValue("");
    await reason.fill("Khách báo thiếu món");
    await page.getByRole("button", { name: "Gửi báo cáo" }).click();
    await expect(page.getByText("Khách báo thiếu món")).toBeVisible();
    expect(new Set(requests).size).toBe(2);
});

test("staff submits two incidents for the same order while the lists are refreshing", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Staff"],
        permissions: ["sales.orders.manage", "fulfillment.incidents.report"],
    });
    await readFixtures(page);
    const reports: {
        id: number;
        ticketId: number;
        reason: string;
        version: string;
    }[] = [];
    const keys: string[] = [];
    let finishRefresh!: () => void;
    const refreshPaused = new Promise<void>((resolve) => {
        finishRefresh = resolve;
    });
    await page.route("**/api/fulfillment/incident-tickets**", async (route) => {
        expect(new URL(route.request().url()).searchParams.get("orderId")).toBe(
            "1",
        );
        if (reports.length === 1) await refreshPaused;
        return route.fulfill({
            json: tickets
                .filter(
                    ({ id }) =>
                        !reports.some(({ ticketId }) => ticketId === id),
                )
                .map((ticket) => ({ ...ticket, orderCode: "DH-0001" })),
        });
    });
    await page.route(
        /\/api\/fulfillment\/incidents(?:\?.*)?$/,
        async (route) => {
            if (reports.length === 1) await refreshPaused;
            return route.fulfill({ json: reports });
        },
    );
    await page.route("**/api/fulfillment/tickets/*/incidents", (route) => {
        const ticketId = Number(
            new URL(route.request().url()).pathname.split("/").at(-2),
        );
        const { requestKey, reason, version } = route.request().postDataJSON();
        expect(reports.some((report) => report.ticketId === ticketId)).toBe(
            false,
        );
        const report = { id: ticketId + 100, ticketId, reason, version };
        reports.push(report);
        keys.push(requestKey);
        if (reports.length === 2) finishRefresh();
        return route.fulfill({ json: report });
    });

    try {
        await page.goto("/orders?orderId=1&view=incidents");
        const ticket = page.getByRole("combobox", { name: "Phiếu chế biến" });
        const reason = page.getByLabel("Lý do báo sự cố");
        const submit = page.getByRole("button", { name: "Gửi báo cáo" });
        await ticket.selectOption("1");
        await reason.fill("Món bị nguội");
        await submit.click();
        await expect(page.getByText("Đã gửi báo cáo sự cố.")).toBeVisible();

        await expect(ticket).toBeEnabled();
        await expect(ticket).toHaveValue("");
        await expect(ticket.locator('option[value="1"]')).toHaveCount(0);
        await ticket.press("ArrowDown");
        await expect(ticket).toHaveValue("2");
        await expect(reason).toBeEnabled();
        await expect(reason).toHaveValue("");
        await reason.fill("Món thiếu phần");
        await submit.click();

        await expect(page.getByText("Món bị nguội")).toBeVisible();
        await expect(page.getByText("Món thiếu phần")).toBeVisible();
        await expect(page).toHaveURL(/orderId=1&view=incidents$/);
        expect(reports.map(({ ticketId }) => ticketId)).toEqual([1, 2]);
        expect(new Set(keys).size).toBe(2);
    } finally {
        finishRefresh();
    }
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
        page.getByRole("region", { name: "Sẵn sàng", exact: true }),
    ).toHaveAttribute("data-selected", "true");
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
    await page.setViewportSize({ width: 1024, height: 900 });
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
        page.locator('.station-stats [data-status="DANG_LAM"] dd'),
    ).toHaveText("1");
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

test("bar can preview and mute sound and refresh incident reports", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Bar"],
        permissions: [
            "fulfillment.bar.process",
            "fulfillment.incidents.report",
        ],
    });
    await readFixtures(page);
    await realtime(page);
    await page.addInitScript(() => {
        const start = OscillatorNode.prototype.start;
        OscillatorNode.prototype.start = function () {
            localStorage.setItem("test-sound-played", "yes");
            start.call(this);
        };
    });
    let failRefresh = false;
    await page.route("**/api/fulfillment/incident-tickets**", (route) =>
        route.fulfill({ json: [] }),
    );
    await page.route("**/api/fulfillment/incidents", (route) =>
        route.fulfill({ status: failRefresh ? 503 : 200, json: [] }),
    );
    await page.goto("/kitchen");
    await page.getByRole("button", { name: "Bật âm thanh" }).click();
    await expect(page.getByText("Đã bật âm thanh thông báo.")).toBeVisible();
    expect(
        await page.evaluate(() => localStorage.getItem("test-sound-played")),
    ).toBe("yes");
    await page.getByRole("button", { name: "Tắt âm thanh" }).click();
    await expect(page.getByText("Đã tắt âm thanh thông báo.")).toBeVisible();
    await page.getByRole("button", { name: "Báo sự cố món" }).click();
    const dialog = page.getByRole("dialog");
    const reload = dialog.getByRole("button", { name: "Tải lại", exact: true });
    await expect(dialog.getByText("Chưa có sự cố chờ duyệt.")).toBeVisible();
    failRefresh = true;
    await reload.click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    failRefresh = false;
    await reload.click();
    await expect(
        dialog.getByText("Đã cập nhật danh sách phiếu và sự cố."),
    ).toBeVisible();
    await expect(dialog.getByRole("alert")).toHaveCount(0);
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
    const checklist = page.getByRole("region", { name: "Việc cần xử lý" });
    await expect(checklist.locator("dd")).toHaveCount(0);
    failed = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(checklist.locator("dd").first()).toHaveText("5");
    await expect(
        page
            .getByRole("region", { name: "Việc cần xử lý" })
            .getByRole("link", { name: "Xem đơn", exact: true }),
    ).toHaveAttribute("href", "/orders/view");
});

test("order links open a read-only order with its current balance", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: [
            "salesday.manage",
            "sales.orders.manage",
            "billing.payments.collect",
        ],
    });
    await readFixtures(page);
    let closed = false;
    await page.route("**/api/salesday/day/close-checklist", (route) =>
        route.fulfill({ json: { status: "DANG_BAN", blockers: [] } }),
    );
    await page.route("**/api/sales/orders/1", (route) =>
        route.fulfill({
            json: {
                order: { ...orders[0], status: closed ? "DONG" : "MO" },
                batches: [
                    {
                        id: 21,
                        number: 1,
                        status: "DA_XAC_NHAN",
                        total: 80000,
                        portions: [
                            {
                                id: 42,
                                menuItemName: "Bún bò",
                                variantName: "Tô lớn",
                                optionNames: ["Thêm bò"],
                                unitPrice: 80000,
                                status: "DA_XAC_NHAN",
                                note: "Ít hành",
                            },
                        ],
                    },
                ],
            },
        }),
    );
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                obligation: 80000,
                netCollected: closed ? 70000 : 50000,
                due: closed ? 0 : 20000,
            },
        }),
    );
    await page.goto("/");
    await page
        .getByRole("row")
        .filter({ hasText: "DH-0001" })
        .getByRole("link", { name: "Xem đơn", exact: true })
        .click();
    await expect(page).toHaveURL(/\/orders\/view\?orderId=1$/);
    await expect(
        page.getByRole("heading", { name: "Đơn hàng DH-0001" }),
    ).toBeVisible();
    await expect(page.getByText("Đang mở", { exact: true })).toBeVisible();
    const lines = page.getByRole("region", { name: "Món đã gọi" });
    await expect(lines).toContainText("Bún bò");
    await expect(lines).toContainText("Thêm bò");
    await expect(lines).toContainText("Ít hành");
    await expect(page.getByText("20.000 VND", { exact: true })).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Gọi món", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Ghi nhận khoản thu", exact: true }),
    ).toHaveCount(0);
    closed = true;
    await page.reload();
    await expect(
        page.getByText("Đã hoàn thành", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("0 VND", { exact: true })).toBeVisible();
    await page.route("**/api/sales/orders/directory?*", (route) =>
        route.fulfill({
            json: {
                items: [
                    {
                        ...orders[1],
                        createdAt: "2026-12-06T07:00:00Z",
                        itemCount: 2,
                        total: 80000,
                        stage: "CHECKOUT",
                        payment: "UNPAID",
                    },
                ],
                filteredCount: 1,
                counts: {
                    total: 1,
                    pending: 0,
                    processing: 0,
                    checkout: 1,
                    completed: 0,
                    cancelled: 0,
                },
            },
        }),
    );
    await page.getByRole("link", { name: "Về danh sách đơn" }).click();
    await expect(
        page.getByRole("heading", { name: "Quản lý đơn hàng" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /DH-0002/ })).toHaveAttribute(
        "href",
        "/orders/view?orderId=2",
    );
});

test("an open unbilled order estimates only pending or confirmed batches", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    await page.route("**/api/sales/orders/1", (route) =>
        route.fulfill({
            json: {
                order: { ...orders[0], status: "MO" },
                batches: [
                    {
                        id: 1,
                        number: 1,
                        status: "CHO_XAC_NHAN",
                        total: 45000,
                        portions: [],
                    },
                    {
                        id: 2,
                        number: 2,
                        status: "DA_TU_CHOI",
                        total: 90000,
                        portions: [],
                    },
                ],
            },
        }),
    );
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            status: 404,
            json: { code: "billing.invoice.not_found" },
        }),
    );
    await page.goto("/orders/view?orderId=1");
    await expect(page.getByText("Đang mở", { exact: true })).toBeVisible();
    await expect(page.getByText("Tạm tính", { exact: true })).toBeVisible();
    await expect(page.getByText("45.000 VND", { exact: true })).toBeVisible();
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

test("table deep link fetches its open order by session without scanning pages", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "seating.sessions.manage"],
    });
    await readFixtures(page);
    const calls: string[] = [];
    await page.route("**/api/sales/orders/**", (route) => {
        const url = new URL(route.request().url());
        calls.push(url.pathname);
        return route.fulfill({
            json: url.pathname.endsWith("/session/1010")
                ? {
                      order: {
                          ...orders[1],
                          id: 101,
                          sessionId: 1010,
                          code: "DH-0101",
                          status: "MO",
                      },
                      batches: [],
                  }
                : { total: 101, items: [orders[0]] },
        });
    });
    await page.goto("/orders?sessionId=1010");
    await expect(
        page.getByRole("heading", { name: "DH-0101 · Bàn 2", exact: true }),
    ).toBeVisible();
    expect(calls.filter((path) => path.endsWith("/session/1010"))).toHaveLength(
        1,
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

test("cash, tender and waiver fields accept amounts beyond four digits", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: [
            "sales.orders.manage",
            "billing.payments.collect",
            "billing.waivers.approve",
        ],
    });
    await readFixtures(page);
    let due = 1375000;
    let collected = 0;
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                obligation: 1375000,
                netCollected: collected,
                due,
                reserved: 0,
                available: due,
                payments: [],
            },
        }),
    );
    await page.route("**/api/billing/invoices/9/payments", (route) => {
        expect(route.request().postDataJSON()).toMatchObject({
            amount: 1250000,
            tendered: 1500000,
            method: "TIEN_MAT",
        });
        collected = 1250000;
        due -= collected;
        return route.fulfill({ json: { id: 1 } });
    });
    await page.route("**/api/billing/invoices/9/waivers", (route) => {
        expect(route.request().postDataJSON()).toMatchObject({
            amount: 125000,
        });
        due -= 125000;
        return route.fulfill({ json: { id: 2 } });
    });
    await page.goto("/orders?orderId=1&tab=pay");
    const amount = page.getByLabel("Số tiền thu");
    const tender = page.getByLabel("Khách đưa");
    await amount.pressSequentially("1250000");
    await expect(amount).toHaveValue("1250000");
    await tender.pressSequentially("1500000");
    await expect(amount).toHaveValue("1.250.000");
    await expect(page.getByText(/Tiền trả khách:/)).toContainText(
        "250.000 VND",
    );
    await page.getByRole("button", { name: "Ghi nhận khoản thu" }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("125.000 VND");
    const waiver = page.getByLabel("Số tiền miễn thu");
    await waiver.pressSequentially("125000");
    await page.getByLabel("Lý do miễn thu").fill("Miễn phần còn lại");
    await expect(waiver).toHaveValue("125.000");
    await page.getByRole("button", { name: "Xác nhận miễn thu" }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("0 VND");
});

test("SePay QR carries the payment amount, can be reopened, and shows success when the transfer arrives", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    let code = "";
    let paid = false;
    const qr = () => ({
        code,
        amount: 50000,
        qrUrl:
            "https://qr.sepay.vn/img?acc=0123456789&bank=MBBank&amount=50000&des=" +
            code,
        bankName: "MBBank",
        accountNumber: "0123456789",
        accountName: "NGUYEN VAN A",
    });
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                obligation: 50000,
                netCollected: paid ? 50000 : 0,
                due: paid ? 0 : 50000,
                reserved: code && !paid ? 50000 : 0,
                available: code ? 0 : 50000,
                payments: code
                    ? [
                          {
                              id: 1,
                              method: "CHUYEN_KHOAN",
                              amount: 50000,
                              bankReference: "SePay-" + code,
                              status: paid ? "THANH_CONG" : "CHO_XAC_NHAN",
                          },
                      ]
                    : [],
            },
        }),
    );
    await page.route("**/api/billing/invoices/9/sepay", async (route) => {
        expect(route.request().postDataJSON()).toEqual({
            businessDayId: "day",
            amount: 50000,
        });
        code =
            "NHAHANG" +
            (await route.request().headerValue("Idempotency-Key"))!
                .replaceAll("-", "")
                .slice(0, 12)
                .toUpperCase();
        return route.fulfill({ json: qr() });
    });
    await page.route("**/api/billing/sepay/NHAHANG*", (route) =>
        route.fulfill({ json: qr() }),
    );
    await page.route("https://qr.sepay.vn/**", (route) =>
        route.fulfill({ contentType: "image/png", body: "" }),
    );
    await page.goto("/orders?orderId=1&tab=pay");
    await page.getByLabel("Phương thức").selectOption("CHUYEN_KHOAN");
    await page
        .getByRole("button", { name: /Tạo QR chuyển khoản · 50.000/ })
        .click();
    await expect(
        page.getByRole("img", { name: "QR chuyển khoản 50.000 VND" }),
    ).toHaveAttribute("src", /amount=50000/);
    await expect(page.getByText("Đang chờ khách chuyển khoản")).toBeVisible();

    // The QR is lost on reload but can be reopened from the pending payment.
    await page.reload();
    await page.getByRole("button", { name: "Hiện QR" }).click();
    await expect(
        page.getByRole("img", { name: "QR chuyển khoản 50.000 VND" }),
    ).toBeVisible();

    paid = true;
    await expect(page.getByText("Thanh toán thành công")).toBeVisible({
        timeout: 10000,
    });
    await expect(page.getByTestId("invoice-due")).toHaveText("0 VND");
    await expect(
        page.getByRole("img", { name: "QR chuyển khoản 50.000 VND" }),
    ).toHaveCount(0);
});

test("staff edits both invoice discount modes, exports and copies back to checkout", async ({
    page,
}) => {
    await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    let version = "initial";
    let discount: { mode: string; value: number; amount: number } | null = null;
    const modes: string[] = [];
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                number: "HD-1",
                businessDayId: "day",
                createdAt: "2026-12-06T03:00:00Z",
                display: {
                    tableLabel: "Bàn 1",
                    createdByName: "cashier",
                    collectedByName: null,
                },
                version,
                discount,
                discountBase: 100000,
                obligation: 100000 - (discount?.amount ?? 0),
                due: 100000 - (discount?.amount ?? 0),
                available: 100000 - (discount?.amount ?? 0),
                netCollected: 0,
                reserved: 0,
                payments: [],
                waivers: [],
                lines: [
                    { portionId: 5, description: "Phở bò", amount: 100000 },
                ],
            },
        }),
    );
    await page.route("**/api/billing/invoices/9/discount", (route) => {
        expect(route.request().method()).toBe("PUT");
        const body = route.request().postDataJSON();
        expect(body).toMatchObject({
            version,
            base: 100000,
            businessDayId: "day",
        });
        expect(body.value).toBe(modes.length === 0 ? 12.5 : 20000);
        modes.push(body.mode);
        discount = {
            mode: body.mode,
            value: body.value,
            amount: modes.length === 1 ? 12500 : 20000,
        };
        version = `next-${modes.length}`;
        return route.fulfill({ json: { resourceId: 9 } });
    });
    await page.goto("/orders?orderId=1&tab=pay");
    await page
        .getByRole("region", { name: "Hóa đơn và thu tiền" })
        .getByRole("link", { name: "Xem hóa đơn" })
        .click();
    await expect(page).toHaveURL(/\/orders\/invoice\?orderId=1$/);
    await expect(
        page.getByRole("main").getByText("cashier", { exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("main").getByText("Bàn 1", { exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("main").getByText("Phở bò", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Chỉnh sửa" }).click();
    await page.getByRole("radio", { name: "Theo %" }).check();
    await page.getByLabel("Phần trăm giảm giá").fill("12,5");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("87.500 VND");
    await page.getByRole("button", { name: "Chỉnh sửa" }).click();
    await page.getByRole("radio", { name: "Theo VND" }).check();
    await page.getByLabel("Số tiền giảm giá").pressSequentially("20000");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("80.000 VND");
    expect(modes).toEqual(["PERCENT", "VND"]);
    expect(await page.getByRole("button", { name: "Trả hàng" }).count()).toBe(
        0,
    );

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Xuất file" }).click();
    expect((await download).suggestedFilename()).toBe("hoa-don-9.csv");
    await page.evaluate(() => {
        window.print = () => {
            document.documentElement.dataset.invoicePrinted = "true";
        };
    });
    await page.getByRole("button", { name: "In", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute(
        "data-invoice-printed",
        "true",
    );
    await page.getByRole("button", { name: "Sao chép" }).click();
    await expect(page).toHaveURL(/\/orders\?orderId=1&tab=pay$/);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
        "Phở bò",
    );
    await expect(page.getByTestId("invoice-due")).toHaveText("80.000 VND");
});

test("invoice void requires confirmation and disables checkout for a voided invoice", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    let voided = false;
    let requests = 0;
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                number: "HD-1",
                businessDayId: "day",
                closed: voided,
                voided,
                version: "initial",
                discountBase: 100000,
                obligation: voided ? 0 : 100000,
                due: voided ? 0 : 100000,
                available: voided ? 0 : 100000,
                netCollected: 0,
                reserved: 0,
                payments: [],
                waivers: [],
                lines: [
                    { portionId: 5, description: "Phở bò", amount: 100000 },
                ],
            },
        }),
    );
    await page.route("**/api/billing/orders/1/invoice/void", (route) => {
        requests++;
        expect(route.request().postDataJSON()).toEqual({
            businessDayId: "day",
            reason: "Khách đổi ý",
        });
        voided = true;
        return route.fulfill({ json: { resourceId: 9 } });
    });
    await page.goto("/orders/invoice?orderId=1");
    const cancel = page.getByRole("button", {
        name: "Hủy hóa đơn",
        exact: true,
    });
    await cancel.click();
    const confirmation = page.getByRole("alertdialog");
    await confirmation.getByRole("button", { name: "Quay lại" }).click();
    expect(requests).toBe(0);
    await cancel.click();
    const confirmVoid = confirmation.getByRole("button", {
        name: "Xác nhận hủy hóa đơn",
    });
    await expect(confirmVoid).toBeDisabled();
    await confirmation
        .getByRole("textbox", { name: "Lý do hủy hóa đơn", exact: true })
        .fill("Khách đổi ý");
    await confirmVoid.click();
    await expect(
        page.getByRole("main").getByText("Đã hủy", { exact: true }),
    ).toBeVisible();
    await expect(cancel).toBeDisabled();
    await expect(
        page.getByRole("button", { name: "Chỉnh sửa" }),
    ).toBeDisabled();
    await page.getByRole("link", { name: "Về màn thu tiền" }).click();
    await expect(page.getByTestId("invoice-due")).toHaveText("0 VND");
    await expect(
        page.getByRole("button", { name: "Ghi nhận khoản thu" }),
    ).toHaveCount(0);
    expect(requests).toBe(1);
});

test("manager archives a menu group, a topping and its option group", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["catalog.menu.manage"],
    });
    const group = {
        id: "extra",
        name: "Đồ ăn nhẹ",
        active: true,
        version: "v1",
        sortOrder: 9,
    };
    const topping = {
        id: "choice",
        optionGroupId: "top",
        name: "Thêm trân châu",
        active: true,
        version: "v1",
        extraPrice: 12000,
    };
    const optionGroup = {
        id: "top",
        name: "Topping trà",
        type: "TOPPING",
        active: true,
        version: "v1",
        options: [topping],
    };
    const targets = new Map<
        string,
        { id: string; active: boolean; version: string }
    >([
        ["groups/extra", group],
        ["option-groups/top", optionGroup],
        ["option-groups/top/options/choice", topping],
    ]);
    await page.route("**/api/catalog/**", (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname.replace("/api/catalog/", "");
        if (path === "menu")
            return route.fulfill({
                json: {
                    ...menu,
                    groups: [...menu.groups, group],
                    optionGroups: [optionGroup],
                },
            });
        const target = targets.get(path);
        if (!target) return route.fulfill({ status: 404, json: {} });
        expect(req.method()).toBe("PUT");
        expect(req.postDataJSON()).toMatchObject({
            active: false,
            version: target.version,
        });
        target.active = false;
        return route.fulfill({ json: target });
    });

    await page.goto("/menu");
    await page.getByRole("button", { name: "Nhóm món", exact: true }).click();
    const removeGroup = page.getByRole("button", {
        name: "Xóa nhóm món Đồ ăn nhẹ",
    });
    await removeGroup.click();
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Hủy", exact: true })
        .click();
    expect(group.active).toBe(true);
    await removeGroup.click();
    await page.getByRole("button", { name: "Xác nhận xóa nhóm món" }).click();
    await expect(
        page.getByText("Đã xóa Đồ ăn nhẹ khỏi thực đơn bán hàng."),
    ).toBeVisible();
    await expect(removeGroup).toHaveCount(0);

    await page
        .getByRole("button", { name: "Tùy chọn & topping", exact: true })
        .click();
    await page
        .getByRole("button", { name: "Chi tiết nhóm Topping trà" })
        .click();
    await page
        .getByRole("button", { name: "Xóa lựa chọn Thêm trân châu" })
        .click();
    await page.getByRole("button", { name: "Xác nhận xóa lựa chọn" }).click();
    await expect(
        page.getByText("Đã xóa Thêm trân châu khỏi thực đơn bán hàng."),
    ).toBeVisible();
    await page
        .getByRole("button", { name: "Xóa nhóm tùy chọn Topping trà" })
        .click();
    await page
        .getByRole("button", { name: "Xác nhận xóa nhóm tùy chọn" })
        .click();
    await expect(
        page.getByText("Đã xóa Topping trà khỏi thực đơn bán hàng."),
    ).toBeVisible();
    await expect(
        page.getByRole("button", { name: "Xóa nhóm tùy chọn Topping trà" }),
    ).toHaveCount(0);
});

test("checkout explains an unfinished order and shows completed status after retry", async ({
    page,
}) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    await readFixtures(page);
    let finished = false;
    let attempts = 0;
    await page.route("**/api/billing/orders/1/invoice", (route) =>
        route.fulfill({
            json: {
                id: 9,
                orderId: 1,
                number: "HD-1",
                businessDayId: "day",
                closed: finished,
                obligation: 50000,
                due: 0,
                available: 0,
                netCollected: 50000,
                reserved: 0,
                payments: [],
                waivers: [],
                lines: [],
            },
        }),
    );
    await page.route("**/api/sales/orders/1", (route) =>
        route.fulfill({
            json: {
                order: { ...orders[0], status: finished ? "DONG" : "MO" },
                batches: [],
            },
        }),
    );
    await page.route("**/api/billing/orders/1/close", (route) => {
        expect(route.request().postDataJSON()).toEqual({
            businessDayId: "day",
        });
        if (++attempts === 1)
            return route.fulfill({
                status: 409,
                json: { code: "sales.order.processing_incomplete" },
            });
        finished = true;
        return route.fulfill({ json: { resourceId: 1 } });
    });
    await page.goto("/orders?orderId=1&tab=pay");
    const close = page.getByRole("button", { name: "Đóng đơn đã xử lý xong" });
    await close.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
        "Đơn còn món chưa giao",
    );
    await expect(page).toHaveURL(/tab=pay/);
    await close.click();
    await expect(page).toHaveURL(/\/orders\/view\?orderId=1$/);
    await expect(
        page.getByText("Đã hoàn thành", { exact: true }),
    ).toBeVisible();
    await expect(close).toHaveCount(0);
    await page.reload();
    await expect(
        page.getByText("Đã hoàn thành", { exact: true }),
    ).toBeVisible();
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
                    draft: null,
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

test("stock count rows show their own draft and approval states", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["inventory.counts.enter", "inventory.counts.approve"],
    });
    await readFixtures(page);
    await page.setViewportSize({ width: 390, height: 844 });
    const rice = {
        ingredientId: 1,
        name: "Gạo",
        openingQuantity: 3,
        draft: null as number | null,
        approved: null as number | null,
        version: "AQ==",
    };
    const tea = {
        ingredientId: 2,
        name: "Trà",
        openingQuantity: 4,
        draft: null,
        approved: null,
        version: "AQ==",
    };
    let failRefresh = false;
    let releaseWrite!: () => void;
    const delayedWrite = new Promise<void>((resolve) => {
        releaseWrite = resolve;
    });
    await page.route("**/api/inventory/days/day/counts", (route) =>
        failRefresh
            ? route.fulfill({ status: 503, json: {} })
            : route.fulfill({ json: [rice, tea] }),
    );
    await page.route("**/api/inventory/days/day/counts/1", async (route) => {
        expect(route.request().postDataJSON()).toEqual({
            quantity: 0,
            version: "AQ==",
        });
        await delayedWrite;
        rice.draft = 0;
        rice.version = "Ag==";
        failRefresh = true;
        return route.fulfill({ json: { id: 1 } });
    });
    await page.route("**/api/inventory/days/day/counts/1/approve", (route) => {
        expect(route.request().postDataJSON()).toEqual({ version: "Ag==" });
        rice.approved = rice.draft;
        rice.version = "Aw==";
        return route.fulfill({ json: { id: 1 } });
    });
    await page.goto("/inventory");
    const row = page.getByRole("group", { name: "Gạo" });
    const other = page.getByRole("group", { name: "Trà" });
    const amount = row.getByRole("spinbutton");
    const save = row.getByRole("button", { name: "Lưu nháp" });
    const approve = row.getByRole("button", { name: "Duyệt", exact: true });
    await expect(row.getByRole("status")).toHaveText("Chưa kiểm kê");
    await expect(approve).toBeDisabled();
    await amount.fill("");
    await expect(save).toBeDisabled();
    await amount.fill("0");
    await expect(row.getByRole("status")).toHaveText("Chưa lưu thay đổi");
    await save.click();
    try {
        await expect(
            row.getByRole("button", { name: "Đang lưu…" }),
        ).toBeDisabled();
        await expect(other.getByRole("spinbutton")).toBeEnabled();
    } finally {
        releaseWrite();
    }
    await expect(row.getByRole("status")).toHaveText(
        "Đã lưu nháp. Chưa tải lại được số đếm.",
    );
    await expect(amount).toHaveValue("0");
    await expect(save).toBeDisabled();
    failRefresh = false;
    await page.getByRole("button", { name: "Tải lại kho" }).click();
    await expect(row.getByRole("status")).toHaveText(
        "Đã lưu nháp 0 · Chờ duyệt",
    );
    await expect(row.getByText(/Số nháp 0/)).toBeVisible();
    await approve.click();
    await expect(row.getByRole("status")).toHaveText("Đã duyệt số đếm 0");
    await expect(approve).toBeDisabled();
    await expect(save).toBeDisabled();
    await expect(other.getByRole("status")).toHaveText("Chưa kiểm kê");
    await page.reload();
    await expect(row.getByRole("status")).toHaveText("Đã duyệt số đếm 0");
    await expect(row.getByText(/Số đã duyệt 0/)).toBeVisible();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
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
