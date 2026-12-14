import { authFetch } from "@/lib/auth/auth-client";
import type { components } from "@/lib/api/generated";

type Schema = components["schemas"];
export type InventoryCatalog = Schema["StockCatalog"];
export type StockCount = Schema["StockCountView"];

const messages: Record<string, string> = {
    "inventory.ingredient.has_stock_or_movements":
        "Nguyên liệu còn tồn hoặc đã có phát sinh. Không thể ngừng dùng, đổi đơn vị chuẩn hoặc chế độ theo dõi.",
    "salesday.day.not_open":
        "Ngày bán chưa mở hoặc đang chờ chốt. Hãy tải lại ngày bán.",
    "inventory.input.invalid":
        "Thông tin không hợp lệ. Kiểm tra lại các trường đã nhập.",
    "inventory.reference.not_found":
        "Nguyên liệu hoặc đơn vị không còn hợp lệ. Hãy tải lại danh mục.",
    "inventory.write.conflict":
        "Dữ liệu bị trùng hoặc vừa thay đổi. Hãy tải lại và kiểm tra trước khi lưu.",
    "inventory.count.stale":
        "Số đếm đã thay đổi. Hãy tải lại trước khi lưu hoặc duyệt.",
};

async function send<T>(
    request: typeof authFetch,
    path: string,
    init?: RequestInit,
): Promise<T> {
    const response = await request(path, { ...init, cache: "no-store" });
    if (!response.ok) {
        const problem = await response.json().catch(() => null);
        const code = problem?.code ?? problem?.title;
        throw new Error(
            messages[code] ??
                (response.status === 403
                    ? "Bạn không có quyền thực hiện thao tác kho này."
                    : "Chưa tải được dữ liệu kho. Vui lòng thử lại."),
        );
    }
    return response.json();
}

export function createInventoryApi(request = authFetch) {
    const write = (path: string, method: string, body: unknown) =>
        send<Schema["StockResult"]>(request, path, {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        });
    return {
        saveIngredient: (
            id: number | string | null,
            input: Schema["IngredientInput"],
        ) =>
            write(
                "/api/inventory/ingredients" + (id === null ? "" : "/" + id),
                id === null ? "POST" : "PUT",
                input,
            ),
        saveSupplier: (
            id: number | string | null,
            input: Schema["SupplierInput"],
        ) =>
            write(
                "/api/inventory/suppliers" + (id === null ? "" : "/" + id),
                id === null ? "POST" : "PUT",
                input,
            ),
        saveConversion: (
            ingredient: number | string,
            unit: number | string,
            input: Schema["ConversionInput"],
        ) =>
            write(
                `/api/inventory/ingredients/${ingredient}/conversions/${unit}`,
                "PUT",
                input,
            ),
        catalog: () =>
            send<InventoryCatalog>(request, "/api/inventory/catalog"),
        counts: (day: string) =>
            send<StockCount[]>(
                request,
                "/api/inventory/days/" + day + "/counts",
            ),
        saveCount: (
            day: string,
            ingredient: number | string,
            quantity: number,
            version: string | null,
        ) =>
            send<Schema["StockResult"]>(
                request,
                "/api/inventory/days/" + day + "/counts/" + ingredient,
                {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ quantity, version }),
                },
            ),
        approveCount: (
            day: string,
            ingredient: number | string,
            version: string,
        ) =>
            send<Schema["StockResult"]>(
                request,
                "/api/inventory/days/" +
                    day +
                    "/counts/" +
                    ingredient +
                    "/approve",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ version }),
                },
            ),
    };
}
