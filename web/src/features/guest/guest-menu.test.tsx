import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuestMenu } from "./guest-menu";

vi.mock("./guest-access", () => ({
    useGuestAccess: () => ({
        access: {
            grantId: "grant",
            client: "client",
            connected: true,
            canSubmitOrders: true,
            sessionId: "s",
            tableName: "Bàn 1",
        },
        pending: false,
        message: "",
    }),
}));

let container: HTMLDivElement;
let root: Root;
const batches = "/api/public/guest-access/batches";

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("scrollTo", vi.fn());
    sessionStorage.clear();
    const browserStorage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
        getItem: (key: string) => browserStorage.get(key) ?? null,
        setItem: (key: string, value: string) => browserStorage.set(key, value),
        removeItem: (key: string) => browserStorage.delete(key),
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

function button(name: string) {
    const match = Array.from(container.querySelectorAll("button")).find(
        (element) =>
            element.getAttribute("aria-label") === name ||
            element.textContent?.trim() === name,
    );
    expect(match, name).toBeDefined();
    return match!;
}

it("keeps the server draft separate from submitted read-only batches across reloads", async () => {
    const cartUrl = "/api/public/guest-access/cart";
    const requests: unknown[] = [];
    let revision = 0,
        qty = 0;
    const line = {
        id: "line",
        menuItemId: "i",
        variantId: "v",
        name: "Trà đào",
        variant: "Ly",
        optionIds: [],
        options: [],
        unitPrice: 30000,
        note: null,
    };
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
            if (url === "/api/public/menu")
                return Response.json({
                    groups: [
                        {
                            id: "g",
                            name: "Đồ uống",
                            items: [
                                {
                                    id: "i",
                                    name: "Trà đào",
                                    variants: [
                                        { id: "v", name: "Ly", price: 30000 },
                                    ],
                                    optionGroups: [],
                                },
                            ],
                        },
                    ],
                });
            if (url === cartUrl) {
                if (init?.method === "PUT") {
                    const body = JSON.parse(String(init.body));
                    expect(body.revision).toBe(String(revision));
                    qty = body.quantity;
                    revision++;
                }
                return Response.json({
                    revision: String(revision),
                    items: qty ? [{ ...line, quantity: qty }] : [],
                    total: qty * 30000,
                });
            }
            if (url !== batches) throw Error(url);
            if (init?.method === "POST") {
                requests.push(JSON.parse(String(init.body)));
                qty = 0;
                revision++;
                return Response.json({
                    id: String(requests.length),
                    status: "CHO_XAC_NHAN",
                });
            }
            return Response.json(
                requests.map((_, i) => ({
                    id: String(i),
                    createdAt: new Date().toISOString(),
                    items: [
                        {
                            ...line,
                            status: "CHO_XAC_NHAN",
                            quantity: 1,
                            total: 30000,
                        },
                    ],
                    total: 30000,
                    status: "CHO_XAC_NHAN",
                })),
            );
        }),
    );
    const mount = async () =>
        act(() => root.render(<GuestMenu tableCode="T01" />));
    const click = (label: string) => act(() => button(label).click());
    await mount();
    await click("Chọn");
    await click("Giỏ hàng");
    await click("Tăng số lượng Trà đào");
    expect(qty).toBe(2);
    await click("Giảm số lượng Trà đào");
    expect(qty).toBe(1);
    await click("Xác nhận đặt món");
    expect(requests).toEqual([{ cartRevision: "3" }]);
    expect(container.textContent).toContain("Lần gọi món 01");
    await act(() => root.unmount());
    root = createRoot(container);
    await mount();
    await click("Đơn hàng");
    expect(container.textContent).toContain("Chờ xác nhận");
    expect(container.textContent).not.toContain("Hủy đợt đang chờ");
    await click("Thực đơn");
    await click("Chọn");
    await click("Giỏ hàng");
    await click("Xác nhận đặt món");
    expect(requests).toEqual([{ cartRevision: "3" }, { cartRevision: "5" }]);
    expect(container.textContent).toContain("Lần gọi món 02");
    expect(sessionStorage.getItem("guest-checkout:grant")).toBeNull();
});
