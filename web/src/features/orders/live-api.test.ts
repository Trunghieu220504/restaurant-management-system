import { beforeEach, expect, it, vi } from "vitest";
import { authFetch } from "@/lib/auth/auth-client";
import { salesRequest } from "./live-api";
vi.mock("@/lib/auth/auth-client", () => ({ authFetch: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
it("accepts an empty successful current-day response", async () => {
    vi.mocked(authFetch).mockResolvedValue(new Response("", { status: 200 }));
    await expect(salesRequest("/api/salesday/current")).resolves.toBeNull();
});
it("preserves the returned order list", async () => {
    const data = { items: [{ id: 7, code: "DH-7" }], total: 1 };
    vi.mocked(authFetch).mockResolvedValue(new Response(JSON.stringify(data)));
    await expect(salesRequest("/api/sales/orders")).resolves.toEqual(data);
});
it("does not treat denied access as an empty day", async () => {
    vi.mocked(authFetch).mockResolvedValue(new Response("", { status: 403 }));
    await expect(salesRequest("/api/salesday/current")).rejects.toThrow();
});
