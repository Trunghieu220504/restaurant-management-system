import { QrSession } from "./helpers/qr-session";
import { expect, test } from "@playwright/test";
import { mockIdentity } from "./helpers/identity";

test("dashboard switches navigation when the window resizes", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockIdentity(page, { permissions: ["reporting.read"] });
    await page.goto("/");
    const menu = page.getByRole("button", { name: "Mở menu" });
    const sidebar = page.getByRole("navigation", {
        name: "Điều hướng chính",
        exact: true,
    });
    const mobileTabs = page.getByRole("navigation", {
        name: "Thanh điều hướng đáy màn hình di động",
    });
    await expect(mobileTabs).toBeVisible();
    await expect(sidebar).toBeHidden();
    await menu.click();
    await expect(
        page.getByRole("navigation", { name: "Menu di động", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Đóng menu" }).press("Enter");

    for (const width of [960, 1366]) {
        await page.setViewportSize({ width, height: 768 });
        await expect(sidebar).toBeVisible();
        await expect(menu).toBeHidden();
        await expect(mobileTabs).toBeHidden();
        const main = await page.getByRole("main").boundingBox();
        const nav = await sidebar.boundingBox();
        expect(main!.x).toBeGreaterThanOrEqual(nav!.x + nav!.width);
    }

    const expand = page.getByRole("button", { name: "Mở rộng điều hướng" });
    const collapse = page.getByRole("button", { name: "Thu gọn điều hướng" });
    const moreLabel = sidebar
        .getByRole("link", { name: "Thêm", exact: true })
        .locator("span");
    await expect(moreLabel).toBeVisible();
    await collapse.press("Enter");
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    await expect(moreLabel).toBeHidden();
    await expand.press("Enter");
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await expect(moreLabel).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
        "content",
        /viewport-fit=cover/,
    );
    await page.addStyleTag({
        content:
            ":root { --safe-top: 24px; --safe-left: 20px; --safe-right: 15px; --safe-bottom: 20px; }",
    });
    await expect(mobileTabs).toBeVisible();
    await expect(sidebar).toBeHidden();
    const tabs = await mobileTabs.boundingBox();
    expect(tabs!.x).toBe(20);
    expect(tabs!.x + tabs!.width).toBe(305);
    expect((await page.locator(".app-header").boundingBox())!.y).toBe(24);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
});

test("QR menu uses multiple columns on laptop and keeps the cart on resize", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1366, height: 768 });

    const api = new QrSession();
    await api.attach(page);
    await page.goto("/guest/T04#j=first");
    const dishes = page.getByRole("article");
    await expect(dishes.nth(1)).toBeVisible();
    await page.waitForFunction(
        () =>
            !document
                .querySelector(".qr-grid")
                ?.getAnimations({ subtree: true })
                .some((animation) => animation.playState === "running"),
    );
    const first = await dishes.first().boundingBox(),
        second = await dishes.nth(1).boundingBox();
    expect(second!.x).toBeGreaterThan(first!.x);
    expect(second!.y).toBe(first!.y);
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({
        content:
            ":root { --safe-top:28px;--safe-left:12px;--safe-right:10px;--safe-bottom:20px; }",
    });
    await expect(page.locator(".qr-categories")).toBeVisible();
    expect((await page.locator(".qr-head").boundingBox())!.y).toBe(28);
    await page.getByRole("button", { name: "Giỏ hàng", exact: true }).click();
    const submit = page.getByRole("button", { name: "Xác nhận đặt món" });
    await expect(submit).toBeInViewport();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    const nav = await page.locator(".qr-nav").boundingBox();
    expect(nav!.x).toBe(12);
    expect(nav!.width).toBe(298);
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(submit).toBeInViewport();
});
