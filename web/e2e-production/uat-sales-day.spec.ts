import { expect, test, type Page } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";
import { mockPublicMenu } from "./helpers/public-menu";

const day = "active-day";
const dayData = { id: day, businessDate: "2026-12-05", status: "DANG_BAN" };
const clientHeader = "X-Guest-Client";

test("QR restores a draft, tracks preparation and purges the draft when access is revoked", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await mockPublicMenu(page);
    let exchanged = 0;
    let revoked = false;
    let tab: string | null = null;
    let unavailable = false;
    let progress = "CHO_XAC_NHAN";
    const guestApi = "**/api/public/guest-access/";
    await page.route(guestApi + "exchange", async (route) => {
        exchanged++;
        tab = await route.request().headerValue(clientHeader);
        return exchanged === 1
            ? route.fulfill({ status: 204 })
            : route.fulfill({ status: 409, json: { code: "qr.code.used" } });
    });
    await page.route(guestApi + "session", async (route) => {
        expect(await route.request().headerValue(clientHeader)).toBe(tab);
        expect(await route.request().headerValue("Authorization")).toBeNull();
        if (revoked)
            return route.fulfill({
                status: 401,
                json: { code: "qr.token.revoked" },
            });
        if (unavailable) return route.abort();
        return route.fulfill({
            json: {
                tableName: "Bàn 17",
                canSubmitOrders: true,
                grantId: "test-grant",
                expiresAt: new Date(Date.now() + 240000).toISOString(),
            },
        });
    });
    await page.route(guestApi + "batches", async (route) => {
        expect(await route.request().headerValue(clientHeader)).toBe(tab);
        expect(route.request().postDataJSON().lines).toEqual([
            { menuItemId: "i0", variantId: "v0", note: "Ít đá", optionIds: [] },
        ]);
        return route.fulfill({ json: { id: "1", status: "CHO_XAC_NHAN" } });
    });
    await page.route(guestApi + "batches/1", (route) =>
        route.fulfill({
            json: {
                id: "1",
                status: progress === "CHO_XAC_NHAN" ? progress : "DA_XAC_NHAN",
                progress: {
                    status: progress,
                    served: ["DA_PHUC_VU", "DA_HOAN_TAT"].includes(progress)
                        ? 1
                        : 0,
                    total: 1,
                    cancelled: 0,
                },
            },
        }),
    );
    await page.goto("/guest/T17#j=test-invite");
    await expect(page.getByRole("status")).toHaveText("Đã vào phiên · Bàn 17");
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.getByRole("textbox", { name: /Ghi chú cho/ }).fill("Ít đá");
    await page.reload();
    await expect(page.getByRole("status")).toHaveText("Đã vào phiên · Bàn 17");
    await expect(page.getByText("Giỏ món · 1 phần")).toBeVisible();
    await expect(
        page.getByRole("textbox", { name: /Ghi chú cho/ }),
    ).toHaveValue("Ít đá");
    expect(exchanged).toBe(1);
    await page.evaluate(() => {
        location.hash = "j=test-invite";
    });
    await expect.poll(() => exchanged).toBe(2);
    await expect(page.getByRole("status")).toHaveText("Đã vào phiên · Bàn 17");
    unavailable = true;
    await page.clock.runFor(21000);
    await expect(page.getByRole("status")).toContainText("Mất kết nối");
    await expect(
        page.getByRole("button", { name: "Gửi đợt gọi món" }),
    ).toBeDisabled();
    unavailable = false;
    await page.clock.runFor(6000);
    await page.getByRole("button", { name: "Gửi đợt gọi món" }).click();
    for (const [code, label] of [
        ["CHO_XAC_NHAN", "Chờ xác nhận"],
        ["DANG_LAM", "Đang chế biến"],
        ["SAN_SANG", "Sẵn sàng phục vụ"],
        ["DA_PHUC_VU", "Đã phục vụ"],
        ["DA_HOAN_TAT", "Đã hoàn tất"],
    ]) {
        progress = code;
        await page.clock.runFor(5100);
        await expect(page.getByText("Đợt vừa gửi · " + label)).toBeVisible();
    }
    await page.reload();
    await expect(page.getByText("Đợt vừa gửi · Đã hoàn tất")).toBeVisible();
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    revoked = true;
    await page.clock.runFor(21000);
    await expect(page.getByRole("status")).toContainText("Phiên bàn đã đóng");
    await expect(page.getByText("Giỏ món · 1 phần")).toHaveCount(0);
    await expect(page.getByText("Đợt vừa gửi · Đã hoàn tất")).toHaveCount(0);
    await expect(
        page.getByRole("heading", { name: "Trà đào · Ly" }),
    ).toBeVisible();
});

const documents = [
    { id: 1, kind: "HOA_DON", number: "UAT-INVOICE" },
    { id: 2, kind: "PHIEU_THU", number: "UAT-RECEIPT" },
    { id: 3, kind: "PHIEU_HOAN", number: "UAT-REFUND" },
];

async function mockRefundWorkspace(page: Page, manager: boolean) {
    await mockIdentity(page, {
        roles: [manager ? "Manager" : "Staff"],
        permissions: [
            "sales.orders.manage",
            "billing.payments.collect",
            "billing.refunds.request",
            ...(manager ? ["billing.waivers.approve"] : []),
        ],
    });
    await page.route("**/api/salesday/current", (route) =>
        route.fulfill({ json: dayData }),
    );
    let adjusted = false;
    await page.route("**/api/billing/invoice-lookup?*", (route) => {
        expect(new URL(route.request().url()).searchParams.get("code")).toMatch(
            /^(DH-0040|HD-40)$/,
        );
        return route.fulfill({
            json: {
                id: 4,
                number: "HD-40",
                obligation: adjusted ? 35000 : 45000,
                netCollected: 35000,
                due: adjusted ? 0 : 10000,
                payments: [],
                documents,
                adjustments: adjusted
                    ? [
                          {
                              id: 1,
                              amount: -10000,
                              reason: "Giảm giá sau bán",
                              createdAt: "2026-12-05T10:00:00Z",
                          },
                      ]
                    : [],
            },
        });
    });
    await page.route("**/api/billing/invoices/4/refunds", (route) =>
        route.fulfill({ json: [] }),
    );
    await page.route(
        "**/api/billing/invoices/4/obligation-adjustments",
        async (route) => {
            expect(
                await route.request().headerValue("Idempotency-Key"),
            ).toBeTruthy();
            expect(route.request().postDataJSON()).toEqual({
                businessDayId: day,
                amount: -10000,
                reason: "Giảm giá sau bán",
            });
            adjusted = true;
            return route.fulfill({ json: { resourceId: 1 } });
        },
    );
    await page.route("**/api/billing/documents/*", (route) => {
        const id = Number(route.request().url().split("/").at(-1));
        const document = documents[id - 1];
        return route.fulfill({
            json: {
                ...document,
                orderId: 40,
                invoiceNumber: "HD-40",
                issued: "2026-12-05T10:00:00Z",
                lines: [
                    { portionId: 1, description: "Com ga UAT", amount: 45000 },
                ],
                waivers: [],
                obligation: 45000,
                netCollected: 35000,
                due: 10000,
            },
        });
    });
    await page.goto("/orders?view=refunds");
    await page.getByLabel("Mã đơn hàng hoặc số hóa đơn").fill(" dh-0040 ");
    await page.getByRole("button", { name: "Tìm hóa đơn" }).click();
    await expect(
        page.getByRole("heading", { name: "Hóa đơn HD-40" }),
    ).toBeVisible();
}

test("the refund workspace finds a closed order and a manager records a signed adjustment", async ({
    page,
}) => {
    await mockRefundWorkspace(page, true);
    const obligation = page.getByRole("region", { name: "Nghĩa vụ thu" });
    await expect(
        obligation.getByText("10.000 VND", { exact: true }),
    ).toBeVisible();
    await obligation.getByLabel("Số tiền điều chỉnh (VND)").fill("10000");
    await obligation.getByLabel("Lý do điều chỉnh").fill("Giảm giá sau bán");
    await obligation.getByRole("button", { name: "Lưu điều chỉnh" }).click();
    await expect(obligation.getByText("0 VND", { exact: true })).toBeVisible();
    await expect(obligation.getByText("Giảm giá sau bán")).toBeVisible();
    await page.getByLabel("Mã đơn hàng hoặc số hóa đơn").fill("HD-40");
    await page.getByRole("button", { name: "Tìm hóa đơn" }).click();
    await expect(obligation.getByText("0 VND", { exact: true })).toBeVisible();
});

test("staff can find the order but cannot adjust its obligation", async ({
    page,
}) => {
    await mockRefundWorkspace(page, false);
    await expect(
        page.getByRole("button", { name: "Lưu điều chỉnh" }),
    ).toHaveCount(0);
});

test("invoice, payment receipt and refund print visibly on desktop and mobile", async ({
    page,
}, testInfo) => {
    await mockRefundWorkspace(page, true);
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const document of documents) {
            await page.emulateMedia({ media: "screen" });
            await page
                .getByLabel("Chọn chứng từ")
                .selectOption(String(document.id));
            const print = page.locator("[data-billing-print]");
            await expect(print).toContainText(document.number);
            await expect(print).toBeHidden();
            await page.emulateMedia({ media: "print" });
            await expect(print).toBeVisible();
            await expect(print.getByText("Com ga UAT")).toBeVisible();
            await expect(
                page.getByRole("heading", { name: "Hoàn tiền", exact: true }),
            ).toBeHidden();
            await page.pdf({
                path: testInfo.outputPath(
                    document.number + "-" + width + ".pdf",
                ),
            });
        }
    }
});

test("manager creates stock catalog entries, edits and posts one draft, and cancels another", async ({
    page,
}) => {
    await mockIdentity(page, {
        roles: ["Manager"],
        permissions: ["inventory.catalog.manage", "inventory.purchases.manage"],
    });
    await page.route("**/api/salesday/current", (route) =>
        route.fulfill({ json: dayData }),
    );
    const units: object[] = [],
        ingredients: object[] = [],
        suppliers: object[] = [];
    const entries = { units, ingredients, suppliers };
    await page.route("**/api/inventory/catalog", (route) =>
        route.fulfill({
            json: { units, ingredients, suppliers, conversions: [] },
        }),
    );
    for (const entity of ["units", "suppliers", "ingredients"] as const) {
        await page.route("**/api/inventory/" + entity, (route) => {
            const body = route.request().postDataJSON();
            entries[entity].push({
                id: 1,
                ma: body.code,
                ten: body.name,
                hoatDong: true,
                donViChuanId: 1,
                cheDo: body.mode,
            });
            return route.fulfill({ json: { id: 1 } });
        });
    }
    type Row = {
        id: number;
        status: string;
        version: string;
        cashDrawer: boolean;
        dayId: string;
        supplierId: string | null;
    };
    type Line = {
        id: number;
        nguyenLieuId: number;
        donViId: number;
        soLuong: number;
        donGiaNhap: number;
    };
    const saved = new Map<
        number,
        { header: Row; lines: Line[]; total: number }
    >();
    await page.route("**/api/inventory/purchases**", async (route) => {
        const url = new URL(route.request().url());
        const date = url.searchParams.get("dayId");
        const [, idText, action] = url.pathname
            .slice("/api/inventory/purchases".length)
            .split("/");
        const method = route.request().method();
        if (method === "GET")
            return route.fulfill({
                json: idText
                    ? saved.get(Number(idText))
                    : [...saved.values()]
                          .filter((row) => row.header.dayId === date)
                          .map((row) => row.header),
            });
        const body = route.request().postDataJSON();
        const id = idText ? Number(idText) : saved.size + 1;
        if (action) {
            const current = saved.get(id)!;
            expect(body).toEqual({
                dayId: day,
                version: current.header.version,
            });
            current.header.status = action === "post" ? "HIEU_LUC" : "HUY";
        } else {
            if (idText) {
                expect(method).toBe("PUT");
                expect(body.version).toBe(saved.get(id)!.header.version);
            } else
                expect(
                    await route.request().headerValue("Idempotency-Key"),
                ).toBeTruthy();
            const purchase = idText ? body.purchase : body;
            const line = purchase.lines[0];
            expect(purchase.dayId).toBe(day);
            expect(purchase.supplierId).toBe("1");
            saved.set(id, {
                header: {
                    id,
                    dayId: day,
                    supplierId: purchase.supplierId,
                    status: "NHAP",
                    version: idText ? "Ag==" : "AQ==",
                    cashDrawer: purchase.cashDrawer,
                },
                lines: [
                    {
                        id: 1,
                        nguyenLieuId: Number(line.ingredientId),
                        donViId: Number(line.unitId),
                        soLuong: line.quantity,
                        donGiaNhap: line.unitPrice,
                    },
                ],
                total: line.quantity * line.unitPrice,
            });
        }
        return route.fulfill({ json: { id } });
    });
    await page.goto("/inventory");
    await page.getByLabel("Mã đơn vị").fill("KG");
    await page.getByLabel("Tên đơn vị").fill("Kilôgam UAT");
    await page.getByRole("button", { name: "Tạo đơn vị" }).click();
    await expect(
        page
            .getByRole("status")
            .filter({ hasText: "Đã tạo đơn vị tính thành công." }),
    ).toBeVisible();
    await expect(page.getByLabel("Mã đơn vị")).toHaveValue("");
    await page.getByLabel("Tên nhà cung cấp").fill("Nguồn hàng UAT");
    await page.getByRole("button", { name: "Tạo nhà cung cấp" }).click();
    await expect(
        page
            .getByRole("status")
            .filter({ hasText: "Đã tạo nhà cung cấp thành công." }),
    ).toBeVisible();
    await page.getByLabel("Mã nguyên liệu").fill("RICE");
    await page.getByLabel("Tên nguyên liệu").fill("Gạo UAT");
    await page.getByLabel("Đơn vị chuẩn").selectOption("1");
    await page.getByRole("button", { name: "Tạo nguyên liệu" }).click();
    await expect(
        page
            .getByRole("status")
            .filter({ hasText: "Đã tạo nguyên liệu thành công." }),
    ).toBeVisible();
    for (const name of ["Đơn vị tính", "Nhà cung cấp", "Nguyên liệu"]) {
        await expect(
            page.getByRole("group", { name, exact: true }).getByRole("alert"),
        ).toHaveCount(0);
    }
    await expect(page.getByLabel("Đơn vị chuẩn")).toHaveValue("");
    await page.getByRole("button", { name: "Tạo nguyên liệu" }).click();
    await expect(
        page.getByRole("alert").filter({ hasText: "Vui lòng chọn một mục." }),
    ).toBeVisible();
    await expect(
        page.getByRole("rowheader", { name: "RICE Gạo UAT" }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 750 });
    await page.getByRole("button", { name: "Sửa nguyên liệu Gạo UAT" }).click();
    const ingredientEditor = page.getByRole("form", {
        name: "Sửa nguyên liệu Gạo UAT",
    });
    await expect(ingredientEditor).toBeFocused();
    await expect(ingredientEditor.getByRole("heading")).toBeInViewport();
    await ingredientEditor
        .getByRole("button", { name: "Hủy chỉnh sửa" })
        .click();
    await page
        .getByRole("button", { name: "Nhà cung cấp", exact: true })
        .click();
    await page
        .getByRole("button", { name: "Sửa nhà cung cấp Nguồn hàng UAT" })
        .click();
    const supplierEditor = page.getByRole("form", {
        name: "Sửa nhà cung cấp Nguồn hàng UAT",
    });
    await expect(supplierEditor).toBeFocused();
    await expect(supplierEditor.getByRole("heading")).toBeInViewport();
    await supplierEditor.getByRole("button", { name: "Hủy chỉnh sửa" }).click();
    await page.getByRole("button", { name: "Phiếu nhập", exact: true }).click();
    async function makeDraft(source: string) {
        await page.getByRole("button", { name: "Lập phiếu nhập" }).click();
        await page.getByLabel("Nhà cung cấp").selectOption("1");
        await page.getByLabel("Nguồn chi").selectOption(source);
        await page
            .getByRole("combobox", { name: "Nguyên liệu", exact: true })
            .selectOption("1");
        await expect(page.getByLabel("Đơn vị nhập")).toHaveValue("1");
        await page
            .getByRole("spinbutton", { name: "Số lượng", exact: true })
            .fill("10");
        await page.getByLabel("Đơn giá (VND)").fill("20000");
        await page.getByRole("button", { name: "Lưu phiếu nháp" }).click();
    }
    await makeDraft("drawer");
    await page.getByRole("button", { name: "Phiếu #1 · Nháp" }).click();
    await expect(page.getByText("Chi từ két · 200.000 VND")).toBeVisible();
    await page.getByRole("button", { name: "Sửa phiếu nháp" }).click();
    const purchaseEditor = page.getByRole("form", { name: "Sửa phiếu nháp" });
    await expect(purchaseEditor).toBeFocused();
    await expect(purchaseEditor.getByText("Sửa phiếu nháp")).toBeInViewport();
    await page
        .getByRole("spinbutton", { name: "Số lượng", exact: true })
        .fill("8.5");
    await page.getByRole("button", { name: "Lưu thay đổi" }).click();
    await expect(page.getByText("Chi từ két · 170.000 VND")).toBeVisible();
    await page.getByRole("button", { name: "Ghi sổ", exact: true }).click();
    await page.getByRole("button", { name: "Xác nhận ghi sổ" }).click();
    await expect(
        page.getByRole("button", { name: "Phiếu #1 · Đã ghi sổ" }),
    ).toBeVisible();
    await makeDraft("external");
    await page.getByRole("button", { name: "Phiếu #2 · Nháp" }).click();
    await expect(page.getByText("Chi ngoài két · 200.000 VND")).toBeVisible();
    await page.getByRole("button", { name: "Hủy phiếu nháp" }).click();
    await page.getByRole("button", { name: "Xác nhận hủy phiếu" }).click();
    await expect(
        page.getByRole("button", { name: "Phiếu #2 · Đã hủy" }),
    ).toBeVisible();
});
