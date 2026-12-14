import { expect, test } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";

const order = {
    id: 19,
    code: "DH-0019",
    type: "TAI_BAN",
    tableLabel: "Bàn sân vườn",
    customerName: "Khách đặt bàn",
    staff: "nhanvien.01",
    createdAt: "2026-12-06T12:00:00Z",
    itemCount: 3,
    total: 145000,
    isEstimate: false,
    stage: "CHECKOUT",
    payment: "PARTIALLY_PAID",
    readyToClose: false,
};

test("directory filters and paginates on the server and fits mobile", async ({
    page,
}, info) => {
    await mockIdentity(page, {
        permissions: ["sales.orders.manage", "billing.payments.collect"],
    });
    const requests: string[] = [];
    await page.route("**/api/sales/orders/directory?*", (route) => {
        const query = new URL(route.request().url()).searchParams;
        requests.push(query.toString());
        const completed = query.get("stage") === "COMPLETED";
        return route.fulfill({
            json: {
                items: [
                    completed
                        ? { ...order, stage: "COMPLETED", payment: "PAID" }
                        : order,
                ],
                filteredCount: 31,
                counts: {
                    total: 46,
                    pending: 0,
                    processing: 0,
                    checkout: 15,
                    completed: 31,
                    cancelled: 0,
                },
            },
        });
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/orders");
    await expect(
        page.getByRole("heading", { name: "Quản lý đơn hàng" }),
    ).toBeVisible();
    await expect(
        page.getByRole("link", { name: "DH-0019", exact: true }),
    ).toHaveAttribute("href", "/orders/view?orderId=19");
    await expect(
        page.getByRole("table").getByText("Thu một phần", { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: info.outputPath("orders-desktop.png") });
    await page.getByRole("button", { name: "Sau" }).click();
    await expect(page).toHaveURL(/page=1/);
    await expect.poll(() => requests.at(-1)).toContain("page=1");
    const search = page.getByRole("searchbox");
    const prior = requests.length;
    await search.pressSequentially("DH-0019", { delay: 15 });
    await expect(page).toHaveURL(/q=DH-0019/);
    await expect.poll(() => requests.length).toBe(prior + 1);
    expect(requests.at(-1)).toContain("page=0");
    const filters = page.getByText("Bộ lọc và sắp xếp", { exact: true });
    await filters.click();
    await page
        .getByRole("combobox", { name: "Thanh toán", exact: true })
        .selectOption("PARTIALLY_PAID");
    await expect
        .poll(() => requests.at(-1))
        .toContain("payment=PARTIALLY_PAID");
    await page.getByRole("button", { name: "Hoàn thành 31" }).click();
    await expect.poll(() => requests.at(-1)).toContain("stage=COMPLETED");
    await expect(
        page.getByRole("link", { name: "Xem đơn DH-0019" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Thu tiền" })).toHaveCount(0);
    await page.getByRole("button", { name: "Xóa bộ lọc" }).click();
    await expect(page).toHaveURL(/\/orders$/);

    await filters.click();
    for (const width of [320, 390, 844]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(
            page.getByRole("link", { name: "DH-0019", exact: true }),
        ).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        if (width === 390)
            await page.screenshot({
                path: info.outputPath("orders-mobile.png"),
            });
    }
});
