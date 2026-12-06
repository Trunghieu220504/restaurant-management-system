import { mockPublicMenu } from "./helpers/public-menu";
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
    await mockPublicMenu(page);
    await page.goto("/guest?table=T04");
    const dishes = page
        .getByRole("region", { name: "Thực đơn" })
        .getByRole("article");
    await expect(dishes.nth(1)).toBeVisible();
    const first = await dishes.first().boundingBox();
    const second = await dishes.nth(1).boundingBox();
    expect(second!.x).toBeGreaterThan(first!.x);
    expect(second!.y).toBe(first!.y);
    await page
        .getByRole("button", { name: "Chọn", exact: true })
        .first()
        .click();
    const submit = page.getByRole("button", { name: "Gửi đợt gọi món" });
    await expect(submit).toBeInViewport();
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({
        content:
            ":root { --safe-top: 28px; --safe-left: 12px; --safe-right: 10px; --safe-bottom: 20px; }",
    });
    const header = page.locator(".guest-header");
    const categories = page.getByRole("navigation", {
        name: "Danh mục thực đơn",
    });
    const checkout = page.getByRole("region", {
        name: "Giỏ và trạng thái gọi món",
    });
    await expect(categories).toBeVisible();
    const headerBounds = (await header.boundingBox())!;
    const categoryBounds = (await categories.boundingBox())!;
    expect(headerBounds.y).toBe(28);
    expect(categoryBounds.y).toBeGreaterThanOrEqual(headerBounds.y);
    expect(categoryBounds.y + categoryBounds.height).toBeCloseTo(
        headerBounds.y + headerBounds.height,
    );
    const checkoutBounds = (await checkout.boundingBox())!;
    expect(checkoutBounds.y + checkoutBounds.height).toBeLessThanOrEqual(620);
    const mobileFirst = await dishes.first().boundingBox();
    const mobileSecond = await dishes.nth(1).boundingBox();
    expect(mobileSecond!.x).toBeGreaterThan(mobileFirst!.x);
    expect(mobileSecond!.y).toBe(mobileFirst!.y);
    await expect(submit).toBeInViewport();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 740, height: 360 });
    await expect(header).toHaveCSS("position", "static");
    await expect(checkout).toHaveCSS("position", "static");
});
