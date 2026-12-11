import { expect, test } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";

const actor = "5cd58ea6-91e0-4115-8549-d1d3079c7029";

test("manager filters Billing history in Vietnam time and reads the next page", async ({
    page,
}) => {
    await mockIdentity(page, { roles: ["Manager"] });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/api/audit/logs?*", async (route) => {
        const query = new URL(route.request().url()).searchParams;
        expect(query.get("sourceModule")).toBe("Billing");
        const number = Number(query.get("page"));
        await route.fulfill({
            json: {
                page: number,
                pageSize: 1,
                total: 2,
                items: [
                    {
                        eventId: String(number),
                        occurredAtUtc: "2026-12-05T17:15:00Z",
                        actorId: actor,
                        action:
                            number === 1
                                ? "billing.transfer.confirmed"
                                : "billing.waiver.approved",
                        entityType: number === 1 ? "ThanhToan" : "MienThu",
                        entityId: String(number),
                        reason: number === 2 ? "Miễn phí phục vụ" : null,
                    },
                ],
            },
        });
    });
    await page.goto("/more");
    await page.getByRole("link", { name: "Nhật ký Billing" }).click();
    await expect(
        page.getByRole("cell", { name: "Xác nhận chuyển khoản" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sau" }).click();
    await expect(page.getByText("Miễn phí phục vụ")).toBeVisible();
    await page.getByLabel("Từ ngày", { exact: true }).fill("2026-12-06");
    await page.getByLabel("Đến ngày", { exact: true }).fill("2026-12-06");
    await page.getByRole("textbox", { name: "ID người thực hiện" }).fill(actor);
    const filtered = page.waitForRequest((request) =>
        new URL(request.url()).searchParams.has("actorId"),
    );
    await page.getByRole("button", { name: "Lọc nhật ký" }).click();
    const query = new URL((await filtered).url()).searchParams;
    expect(Object.fromEntries(query)).toMatchObject({
        sourceModule: "Billing",
        page: "1",
        actorId: actor,
        fromUtc: "2026-12-05T17:00:00.000Z",
        toUtc: "2026-12-06T17:00:00.000Z",
    });
    await expect(page.getByText("Trang 1 / 2")).toBeVisible();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
});

test("staff cannot open Billing history or fetch its records", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Staff"],
        permissions: ["billing.payments.collect"],
    });
    const auditRequests: string[] = [];
    page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/audit/logs")
            auditRequests.push(request.url());
    });
    await page.goto("/more");
    await expect(
        page.getByRole("heading", { name: "Thêm", exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole("link", { name: "Nhật ký Billing" }),
    ).toHaveCount(0);
    await page.goto("/billing-audit");
    await expect(
        page.getByRole("heading", { name: "Bạn không có quyền truy cập" }),
    ).toBeVisible();
    expect(auditRequests).toEqual([]);
});
