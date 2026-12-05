import { afterEach, expect, it, vi } from "vitest";
import { createRequestKey } from "./request-key";

afterEach(() => vi.unstubAllGlobals());
it("uses the native secure UUID when available", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "native-uuid" });
    expect(createRequestKey()).toBe("native-uuid");
});
it("creates distinct RFC 4122 version 4 keys without randomUUID on HTTP phones", () => {
    const fill = vi.fn((bytes: Uint8Array) => {
        bytes.fill(fill.mock.calls.length);
        return bytes;
    });
    vi.stubGlobal("crypto", { getRandomValues: fill });
    const first = createRequestKey();
    const second = createRequestKey();
    expect(first).toMatch(
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    expect(second).not.toBe(first);
    expect(fill).toHaveBeenCalledTimes(2);
});
