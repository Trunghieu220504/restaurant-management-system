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
            canSubmit: true,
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

it("edits only the draft, keeps submitted batches read-only after reload, and sends new batches separately", async () => {
    const submitted: unknown[] = [];
    const mutations: string[] = [];
    vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
            if (init?.method === "POST") {
                mutations.push(url);
                submitted.push(JSON.parse(init.body as string));
                return Response.json({
                    id: String(submitted.length),
                    status: "CHO_XAC_NHAN",
                });
            }
            if (url.startsWith(batches + "/"))
                return Response.json({
                    id: url.split("/").at(-1),
                    status: "CHO_XAC_NHAN",
                });
            if (url === "/api/public/menu")
                return Response.json({
                    businessDayId: "day",
                    groups: [
                        {
                            id: "drinks",
                            name: "Đồ uống",
                            items: ["Trà đào", "Nước cam"].map((name, i) => ({
                                id: "i" + i,
                                name,
                                imageObjectKey: null,
                                variants: [
                                    { id: "v" + i, name: "Ly", price: 30000 },
                                ],
                                optionGroups: [],
                            })),
                        },
                    ],
                });
            throw Error("Unexpected request: " + url);
        }),
    );

    await act(() => root.render(<GuestMenu tableCode="T01" />));
    await act(() => button("Chọn").click());
    await act(() => button("Tăng số lượng Trà đào · Ly").click());
    await act(() => button("Giảm số lượng Trà đào · Ly").click());
    // Removing the last portion returns the dish to its unselected state.
    await act(() => button("Giảm số lượng Trà đào · Ly").click());
    expect(container.textContent).not.toContain("Giỏ món ·");
    await act(() => button("Chọn").click());
    const note = container.querySelector<HTMLInputElement>(
        'input[aria-label="Ghi chú cho Trà đào · Ly"]',
    )!;
    await act(() => {
        Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
        )!.set!.call(note, "Ít đá");
        note.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(() => button("Gửi đợt gọi món").click());
    const firstBatch = {
        lines: [
            {
                menuItemId: "i0",
                variantId: "v0",
                note: "Ít đá",
                optionIds: [],
            },
        ],
    };
    expect(submitted).toEqual([firstBatch]);
    expect(container.textContent).toContain("Đợt vừa gửi · Chờ xác nhận");
    expect(container.textContent).not.toContain("Hủy đợt đang chờ");
    expect(container.textContent).not.toContain("Giỏ món ·");
    expect(
        container.querySelector('input[aria-label^="Ghi chú cho"]'),
    ).toBeNull();

    await act(() => root.unmount());
    root = createRoot(container);
    await act(() => root.render(<GuestMenu tableCode="T01" />));
    expect(container.textContent).toContain("Đợt vừa gửi · Chờ xác nhận");
    expect(container.textContent).not.toContain("Hủy đợt đang chờ");
    expect(container.textContent).not.toContain("Giỏ món ·");
    await act(() => button("Chọn").click());
    await act(() => button("Gửi đợt gọi món").click());
    expect(submitted).toEqual([
        firstBatch,
        { lines: [{ ...firstBatch.lines[0], note: "" }] },
    ]);
    expect(mutations).toEqual([batches, batches]);
    expect(
        JSON.parse(sessionStorage.getItem("guest-checkout:grant")!).receipt.id,
    ).toBe("2");
});
