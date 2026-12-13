import { expect, test } from "@playwright/test";

test("catalog preview creates, edits and archives areas and tables", async ({
    page,
}) => {
    await page.goto("/dev/seating");
    const dialog = page.getByRole("dialog");
    await page.getByRole("button", { name: "Thêm khu vực" }).click();
    const code = dialog.locator('input[name="code"]');
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(code).toHaveAttribute("aria-invalid", "true");
    await code.fill("_SAI");
    await expect(code).toHaveAccessibleDescription(/Mã phải bắt đầu/);
    await code.fill("SANH");
    await expect(code).not.toHaveAttribute("aria-invalid", "true");
    await dialog.locator('input[name="name"]').fill("Phòng thử");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
        "Mã đã được sử dụng. Vui lòng nhập mã khác.",
    );
    await dialog.getByLabel("Mã", { exact: true }).fill("PHONG-THU");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();

    await page
        .getByRole("region", { name: "Phòng thử" })
        .getByRole("button", { name: "Sửa khu vực" })
        .click();
    await dialog.getByLabel("Tên", { exact: true }).fill("Phòng riêng");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();

    const area = page.getByRole("region", { name: "Phòng riêng" });
    await area.getByRole("button", { name: "Thêm bàn" }).click();
    await dialog.getByLabel("Mã", { exact: true }).fill("B20");
    await dialog.getByLabel("Tên", { exact: true }).fill("Bàn thử");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await area
        .getByRole("article", { name: "Bàn thử" })
        .getByRole("button", { name: "Sửa bàn" })
        .click();
    await dialog.getByLabel("Tên", { exact: true }).fill("Bàn riêng");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();

    await area.getByRole("button", { name: "Xóa khu vực" }).click();
    await dialog.getByRole("button", { name: "Xác nhận xóa khu vực" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
        "Hãy chuyển hoặc xóa các bàn đang hoạt động trong khu vực trước.",
    );
    await dialog.getByRole("button", { name: "Hủy" }).click();

    const table = area.getByRole("article", { name: "Bàn riêng" });
    await table.getByRole("button", { name: "Mở phiên" }).click();
    await dialog.getByRole("button", { name: "Mở phiên" }).click();
    await table.getByRole("button", { name: "Xóa bàn", exact: true }).click();
    await dialog.getByRole("button", { name: "Xác nhận xóa bàn" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
        "Bàn đang có phiên sử dụng. Hãy đóng phiên trước khi xóa.",
    );
    await dialog.getByRole("button", { name: "Hủy" }).click();
    await table.getByText("Thao tác phiên").click();
    await table.getByRole("button", { name: "Đóng phiên" }).click();
    await dialog.getByRole("button", { name: "Đóng phiên" }).click();
    await table.getByRole("button", { name: "Xóa bàn", exact: true }).click();
    await dialog.getByRole("button", { name: "Xác nhận xóa bàn" }).click();
    await expect(area.getByRole("article", { name: "Bàn riêng" })).toHaveCount(
        0,
    );
    await area.getByRole("button", { name: "Xóa khu vực" }).click();
    await dialog.getByRole("button", { name: "Xác nhận xóa khu vực" }).click();
    await expect(area).toHaveCount(0);
    await page.reload();
    await expect(
        page.getByRole("region", { name: "Sảnh chính" }),
    ).toBeVisible();
    await expect(area).toHaveCount(0);
});

test("staff preview shows open, transfer and close after reload", async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dev/seating");
    await expect(page.getByRole("article", { name: "Bàn 01" })).toBeVisible();
    await page.getByLabel("Quyền xem thử").selectOption("staff");
    await expect(
        page.getByRole("button", { name: "Thêm khu vực" }),
    ).toHaveCount(0);

    await expect(
        page.getByRole("button", { name: "Xóa bàn", exact: true }),
    ).toHaveCount(0);
    await expect(
        page.getByRole("button", { name: "Xóa khu vực", exact: true }),
    ).toHaveCount(0);
    const source = page.getByRole("article", { name: "Bàn 01" });
    const target = page.getByRole("article", { name: "Bàn 03" });
    const dialog = page.getByRole("dialog");
    await source.getByRole("button", { name: "Mở phiên" }).click();
    await dialog.getByRole("button", { name: "Mở phiên" }).click();
    await expect(source.getByText("Đang trống", { exact: true })).toBeVisible();

    await page.reload();
    await expect(source.getByText("Đang trống", { exact: true })).toBeVisible();
    await page.getByLabel("Quyền xem thử").selectOption("staff");
    await page.getByLabel("Trạng thái").selectOption("free");
    await expect(target).toHaveCount(0);
    await source.getByText("Thao tác phiên").click();
    await source.getByRole("button", { name: "Chuyển bàn" }).click();
    await dialog.getByLabel("Bàn đích").selectOption("table-03");
    await dialog.getByLabel("Lý do").fill("Chuyển ra ngoài trời");
    await dialog.getByRole("button", { name: "Chuyển bàn" }).click();
    await expect(source).toHaveCount(0);
    await expect(target.getByText("Đang trống", { exact: true })).toBeVisible();

    await page.reload();
    await expect(
        source.getByText("Chưa sử dụng", { exact: true }),
    ).toBeVisible();
    await expect(target.getByText("Đang trống", { exact: true })).toBeVisible();
    await target.getByText("Thao tác phiên").click();
    await target.getByRole("button", { name: "Đóng phiên" }).click();
    await dialog.getByRole("button", { name: "Đóng phiên" }).click();
    await expect(
        target.getByText("Chưa sử dụng", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
        target.getByText("Chưa sử dụng", { exact: true }),
    ).toBeVisible();
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
});
