import { expect, it, vi } from "vitest";
import { createInventoryApi } from "./api";

it("loads the inventory catalog", async () => {
    const request = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ units: [], ingredients: [] }), {
            status: 200,
        }),
    );
    await expect(createInventoryApi(request).catalog()).resolves.toEqual({
        units: [],
        ingredients: [],
    });
});

it("keeps conversion precision and uses the selected business day", async () => {
    const request = vi.fn().mockResolvedValue(new Response('{"id":7}'));
    await createInventoryApi(request).saveConversion("7", "9007199254740993", {
        dayId: "active-day",
        factor: "123456789012.123456",
    });
    const [path, init] = request.mock.calls[0];
    expect(path).toBe(
        "/api/inventory/ingredients/7/conversions/9007199254740993",
    );
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({
        dayId: "active-day",
        factor: "123456789012.123456",
    });
});

it("explains why an ingredient with stock cannot be archived", async () => {
    const request = vi.fn().mockResolvedValue(
        new Response(
            JSON.stringify({
                code: "inventory.ingredient.has_stock_or_movements",
            }),
            { status: 409 },
        ),
    );
    await expect(
        createInventoryApi(request).saveIngredient("1", {
            dayId: "day",
            code: "TEA",
            name: "Trà",
            baseUnitId: "2",
            mode: "THEO_DOI_TON",
            archived: true,
        }),
    ).rejects.toThrow("Nguyên liệu còn tồn hoặc đã có phát sinh");
});

it("hides unknown server details while keeping the inventory error actionable", async () => {
    const request = vi.fn().mockResolvedValue(
        new Response(
            JSON.stringify({
                code: "SqlException",
                title: "Private database connection details",
            }),
            { status: 503 },
        ),
    );
    await expect(createInventoryApi(request).catalog()).rejects.toThrow(
        "Chưa tải được dữ liệu kho. Vui lòng thử lại.",
    );
});
