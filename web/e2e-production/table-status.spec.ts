import { expect, test, type Page } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";

async function fixture(page: Page, manager = false) {
    await page.route("**/hubs/operations/**", (r) =>
        r.fulfill({ status: 503 }),
    );
    await mockIdentity(page, {
        roles: [manager ? "Manager" : "Staff"],
        permissions: [
            "seating.sessions.manage",
            ...(manager ? ["reporting.read"] : []),
        ],
    });
    await page.route("**/api/reporting/current", (r) =>
        r.fulfill({ json: null }),
    );
    await page.route("**/api/reporting/range?**", (r) =>
        r.fulfill({ json: { days: [] } }),
    );
    const tables = Array.from({ length: 32 }, (_, i) => ({
        id: i + 1,
        code: `T${i + 1}`,
        name: `Bàn ${i + 1}`,
        status: ["CHUA_SU_DUNG", "TRONG", "DANG_DUNG"][i % 3],
        session:
            i % 3 === 0
                ? null
                : { id: 100 + i, openedAt: "2026-12-14T01:00:00Z" },
    }));
    await page.route("**/api/seating/board", (r) =>
        r.fulfill({
            json: [
                {
                    id: 1,
                    name: "Tầng 1",
                    code: "A",
                    tables: tables.slice(0, 2),
                },
                { id: 2, name: "Tầng 2", code: "B", tables: tables.slice(2) },
            ],
        }),
    );
    return tables;
}

test("manager overview links to the exact table and restores its area/focus after reload", async ({
    page,
}) => {
    await fixture(page, true);
    await page.goto("/");
    const section = page.getByRole("region", { name: "Tình trạng bàn ăn" });
    await expect(
        section.getByText("Chưa sử dụng", { exact: true }).first(),
    ).toBeVisible();
    await expect(
        section.getByText("Đang trống", { exact: true }).first(),
    ).toBeVisible();
    await expect(
        section.getByText("Đang sử dụng", { exact: true }).first(),
    ).toBeVisible();
    const link = section.getByRole("link", {
        name: "Bàn 12, Tầng 2, Đang sử dụng",
        exact: true,
    });
    await expect(link).toHaveAttribute(
        "href",
        "/tables?tableId=12#seating-table-12",
    );
    await link.click();
    const card = page.getByRole("article", { name: "Bàn 12", exact: true });
    await expect(page.getByLabel("Khu vực", { exact: true })).toHaveValue("2");
    await expect(card).toBeFocused();
    await expect(card).toHaveAttribute("data-selected", "true");
    await expect(card).toBeInViewport();
    await page.reload();
    await expect(card).toBeFocused();
    await expect(card).toBeInViewport();
    await page.goto("/tables?tableId=999");
    await expect(page.getByText(/Không tìm thấy bàn được chọn/)).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(32);
});

test("staff filters three states and only transfers into a table without a session", async ({
    page,
}) => {
    const tables = await fixture(page);
    await page.route("**/api/seating/tables/1/sessions", (r) => {
        tables[0].session = { id: 700, openedAt: "2026-12-14T02:00:00Z" };
        tables[0].status = "TRONG";
        return r.fulfill({ json: { id: 700 } });
    });
    await page.route("**/api/seating/sessions/700/close", (r) => {
        tables[0].session = null;
        tables[0].status = "CHUA_SU_DUNG";
        return r.fulfill({ json: { id: 700 } });
    });
    await page.goto("/tables");
    await expect(page.locator(".table-summary dd")).toHaveText([
        "32",
        "11",
        "11",
        "10",
    ]);
    for (const [filter, count] of [
        ["unused", 11],
        ["free", 11],
        ["occupied", 10],
    ] as const) {
        await page
            .getByLabel("Trạng thái", { exact: true })
            .selectOption(filter);
        await expect(page.getByRole("article")).toHaveCount(count);
    }
    await page.getByLabel("Trạng thái", { exact: true }).selectOption("all");
    const card = page.getByRole("article", { name: "Bàn 1", exact: true });
    await card.getByRole("button", { name: "Mở phiên", exact: true }).click();
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Mở phiên", exact: true })
        .click();
    await expect(card.getByText("Đang trống", { exact: true })).toBeVisible();
    await card.getByText("Thao tác phiên", { exact: true }).click();
    await card.getByRole("button", { name: "Chuyển bàn", exact: true }).click();
    const target = page.getByRole("dialog").getByLabel("Bàn đích");
    await expect(target.locator('option[value="2"]')).toHaveCount(0);
    await expect(target.locator('option[value="3"]')).toHaveCount(0);
    await expect(target.locator('option[value="4"]')).toHaveCount(1);
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Hủy", exact: true })
        .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Pending/rejected batches keep the same TRONG response; only a committed confirmation changes it.
    await page
        .getByRole("button", { name: "Tải lại sơ đồ", exact: true })
        .click();
    await expect(card.getByText("Đang trống", { exact: true })).toBeVisible();
    tables[0].status = "DANG_DUNG";
    await page
        .getByRole("button", { name: "Tải lại sơ đồ", exact: true })
        .click();
    await expect(card.getByText("Đang sử dụng", { exact: true })).toBeVisible();
    await card.getByRole("button", { name: "Đóng phiên", exact: true }).click();
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Đóng phiên", exact: true })
        .click();
    await expect(card.getByText("Chưa sử dụng", { exact: true })).toBeVisible();
});

for (const width of [320, 390, 768, 1440]) {
    test(`table deep link and session actions fit at ${width}px in both themes`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 900 });
        await fixture(page);
        await page.goto("/tables?tableId=32#seating-table-32");
        const card = page.getByRole("article", { name: "Bàn 32", exact: true });
        await expect(card).toBeFocused();
        await expect(card).toBeInViewport();
        await card.getByText("Thao tác phiên", { exact: true }).click();
        const close = card.getByRole("button", {
            name: "Đóng phiên",
            exact: true,
        });
        await close.scrollIntoViewIfNeeded();
        const rect = await close.boundingBox();
        expect(rect!.x).toBeGreaterThanOrEqual(0);
        expect(rect!.x + rect!.width).toBeLessThanOrEqual(width);
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await page.screenshot({
            path: `test-results/table-status-${width}-light.png`,
        });
        await page
            .getByRole("button", {
                name: "Chuyển sang giao diện tối",
                exact: true,
            })
            .click();
        await page.waitForTimeout(500);
        await close.evaluate((element) =>
            element.scrollIntoView({ block: "center" }),
        );
        await expect(card).toHaveAttribute("data-selected", "true");
        await page.screenshot({
            path: `test-results/table-status-${width}-dark.png`,
        });
    });
}
