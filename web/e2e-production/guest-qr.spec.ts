import { test, expect, type Page } from "@playwright/test";
import { QrSession } from "./helpers/qr-session";
const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
const add = (p: Page) => button(p, "Chọn").first().click();
const cart = (p: Page) => button(p, "Giỏ hàng").click();
const send = (p: Page) => button(p, "Xác nhận đặt món").click();
const home = (p: Page) => button(p, "Thực đơn").click();
const orders = (p: Page) => button(p, "Đơn hàng").click();
async function enter(p: Page, api: QrSession, code = "first") {
    await api.attach(p);
    await p.goto("/guest/T01#j=" + code);
    await expect(p.getByRole("status")).toContainText("Đã vào phiên · Bàn 1");
    await expect(button(p, "Chọn").first()).toBeEnabled();
}
test("TC01 04–10 14–17 26 38 40 · cart, repeat visits and checkout", async ({
    page,
    browser,
}) => {
    const api = new QrSession();
    await page.setViewportSize({ width: 390, height: 844 });
    await enter(page, api);
    await expect(page).toHaveURL(/T01$/);
    await page.screenshot({ path: "../docs/guest-qr-ordering/after-menu.png" });
    await cart(page);
    await expect(page.getByText("Giỏ hàng của bạn đang trống.")).toBeVisible();
    await expect(button(page, "Xác nhận đặt món")).toHaveCount(0);
    await button(page, "Khám phá thực đơn").click();
    await add(page);
    await cart(page);
    await button(page, "Tăng số lượng Trà đào").click();
    await expect(page.getByText("Tạm tính · 2 phần")).toBeVisible();
    await button(page, "Giảm số lượng Trà đào").click();
    await expect(page.getByText("Tạm tính · 1 phần")).toBeVisible();
    await button(page, "Xóa Trà đào").click();
    await expect(page.getByText("Giỏ hàng của bạn đang trống.")).toBeVisible();
    await home(page);
    await add(page);
    await cart(page);
    for (const note of ["Ít đá", "Không đường"]) {
        await button(page, "Tùy chọn & ghi chú").click();
        await page.getByRole("textbox", { name: /Ghi chú/ }).fill(note);
        await page.getByRole("button", { name: /Lưu thay đổi/ }).click();
        await expect(page.getByText(note, { exact: true })).toBeVisible();
    }
    expect(api.menuReads).toBe(1);
    await page.reload();
    await cart(page);
    await expect(page.getByText("Không đường")).toBeVisible();
    await page.close();
    const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
    });
    try {
        const next = await ctx.newPage();
        await enter(next, api);
        await cart(next);
        await expect(next.getByText("Không đường")).toBeVisible();
        await home(next);
        await button(next, "Chọn").last().click();
        await next.getByRole("checkbox").check();
        await next.getByRole("button", { name: /Thêm vào giỏ/ }).click();
        await cart(next);
        await expect(next.getByText("65.000 đ", { exact: true })).toBeVisible();
        await next.screenshot({
            path: "../docs/guest-qr-ordering/after-cart.png",
        });
        await button(next, "Xác nhận đặt món").evaluate((el) => {
            (el as HTMLElement).click();
            (el as HTMLElement).click();
        });
        await expect(next.getByText(/Lần gọi món 01/)).toBeVisible();
        expect(api.attempts).toHaveLength(1);
        api.orders[0].items.forEach((i) => (i.status = "DA_PHUC_VU"));
        await next.reload();
        await orders(next);
        await expect(next.getByText("Đã phục vụ").first()).toBeVisible();
        await home(next);
        await add(next);
        await cart(next);
        await send(next);
        await expect(next.getByText(/Lần gọi món/)).toHaveCount(2);
        await next.screenshot({
            path: "../docs/guest-qr-ordering/after-orders.png",
        });
        expect(api.orders).toHaveLength(2);
    } finally {
        await ctx.close();
    }
});
test("TC02 03 27 29–34 · close, reopen, never reuse old access", async ({
    page,
}) => {
    const api = new QrSession();
    await page.clock.install();
    await enter(page, api);
    await add(page);
    await cart(page);
    await send(page);
    await expect(page.getByText(/Lần gọi món 01/)).toBeVisible();
    await home(page);
    await add(page);
    await cart(page);
    await expect(page.getByText(/Tạm tính · 1 phần/)).toBeVisible();
    api.reopen();
    await page.clock.fastForward(16000);
    await expect(page.getByRole("status")).toContainText(
        "Phiên gọi món đã kết thúc",
    );
    await expect(page.getByText(/DH-0123|Tạm tính/)).toHaveCount(0);
    await page.goto("/guest/T01#j=second");
    await cart(page);
    await expect(page.getByText("Tạm tính 0 đ")).toBeVisible();
    await orders(page);
    await expect(page.getByText("Bạn chưa đặt món nào.")).toBeVisible();
    await expect(page.getByText("Tổng tiền 0 đ")).toBeVisible();
    await page.goto("/guest/T01#j=first");
    await expect(page.getByRole("status")).toContainText(
        "Phiên gọi món đã kết thúc",
    );
    await expect(button(page, "Đơn hàng")).toHaveCount(0);
    await page.goto("/guest/T01#j=bad");
    await expect(page.getByRole("status")).toContainText("không hợp lệ");
    await expect(button(page, "Giỏ hàng")).toHaveCount(0);
});
test("TC11–13 · two independent devices merge additions and reject stale edits", async ({
    browser,
}) => {
    const api = new QrSession();
    const a = await browser.newContext(),
        b = await browser.newContext();
    try {
        const [p, q] = await Promise.all([a.newPage(), b.newPage()]);
        await Promise.all([enter(p, api), enter(q, api)]);
        await Promise.all([add(p), add(q)]);
        await expect.poll(() => api.cart.total).toBe(60000);
        expect(api.grants.size).toBe(2);
        await Promise.all([p.reload(), q.reload()]);
        await Promise.all([cart(p), cart(q)]);
        for (const device of [p, q])
            await expect(device.getByText("Tạm tính · 2 phần")).toBeVisible();
        await button(q, "Tùy chọn & ghi chú").click();
        await q.getByRole("textbox", { name: /Ghi chú/ }).fill("B");
        await button(p, "Tăng số lượng Trà đào").click();
        await expect(p.getByText("Tạm tính · 3 phần")).toBeVisible();
        await q.getByRole("button", { name: /Lưu thay đổi/ }).click();
        await expect(q.getByRole("dialog").getByRole("alert")).toContainText(
            "đã thay đổi",
        );
        expect(api.cart.total).toBe(90000);
    } finally {
        await Promise.all([a.close(), b.close()]);
    }
});
for (const kind of ["sold", "error", "offline", "lost", "limited"])
    test("TC18–22 · " + kind, async ({ page }) => {
        const api = new QrSession();
        await enter(page, api);
        await add(page);
        await cart(page);
        api.failure = kind;
        api.sold = kind === "sold";
        await send(page);
        await expect(page.getByRole("alert").first()).toBeVisible();
        if (kind === "lost") {
            await expect(
                page.getByText("Giỏ hàng của bạn đang trống."),
            ).toBeVisible();
            await orders(page);
            await expect(page.getByText("Lần gọi món 01")).toBeVisible();
            expect(api.orders).toHaveLength(1);
        } else {
            await expect(page.getByText("Tạm tính · 1 phần")).toBeVisible();
            expect(api.cart.items).toHaveLength(1);
            if (kind === "sold") {
                await expect(button(page, "Xác nhận đặt món")).toBeDisabled();
                return;
            }
            api.failure = "";
            await send(page);
            await expect(page.getByText("Lần gọi món 01")).toBeVisible();
            expect(api.attempts[1]).toBe(api.attempts[0]);
        }
    });
test("TC23–25 39 · poll item states and payment summary", async ({ page }) => {
    const api = new QrSession();
    await page.clock.install();
    await enter(page, api);
    await add(page);
    await cart(page);
    await send(page);
    await expect(page.getByText("Lần gọi món 01")).toBeVisible();
    await home(page);
    for (const [status, label] of [
        ["DA_XAC_NHAN", "Đã xác nhận"],
        ["DANG_LAM", "Đang chế biến"],
        ["SAN_SANG", "Sẵn sàng phục vụ"],
        ["DA_PHUC_VU", "Đã phục vụ"],
        ["DA_HUY", "Đã hủy"],
        ["DA_TU_CHOI", "Đã từ chối"],
    ]) {
        api.orders[0].items[0].status = status;
        await page.clock.fastForward(9000);
        await expect(page.getByLabel("Có cập nhật")).toBeVisible();
        await orders(page);
        await expect(page.getByText(label).first()).toBeVisible();
        await home(page);
    }
    api.orders[0].payment = { status: "DA_THU_DU", paid: 30000, due: 0 };
    await page.clock.fastForward(9000);
    await orders(page);
    await expect(page.getByText(/Đã thanh toán/)).toBeVisible();
});
test("TC40 · responsive widths", async ({ page }) => {
    const api = new QrSession();
    await enter(page, api);
    await add(page);
    await cart(page);
    await expect(page.getByText("Tạm tính · 1 phần")).toBeVisible();
    for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 740 });
        for (const name of ["Thực đơn", "Giỏ hàng", "Đơn hàng"]) {
            await button(page, name).click();
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(width);
            if (name === "Giỏ hàng")
                expect(
                    await page.evaluate(
                        () =>
                            document
                                .querySelector(".qr-confirm")!
                                .getBoundingClientRect().bottom <=
                            document
                                .querySelector(".qr-nav")!
                                .getBoundingClientRect().top +
                                1,
                    ),
                ).toBe(true);
        }
    }
});
