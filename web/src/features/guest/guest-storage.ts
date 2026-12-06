export function readGuestStorage<T>(
    key: string,
    scope: "tab" | "browser" = "tab",
): T | null {
    try {
        const storage = scope === "browser" ? localStorage : sessionStorage;
        return JSON.parse(storage.getItem(key) ?? "null") as T | null;
    } catch {
        return null;
    }
}

export function writeGuestStorage(
    key: string,
    value: unknown,
    scope: "tab" | "browser" = "tab",
) {
    try {
        const storage = scope === "browser" ? localStorage : sessionStorage;
        if (value === null) storage.removeItem(key);
        else storage.setItem(key, JSON.stringify(value));
    } catch {
        // Guest access and ordering can still work in memory.
    }
}

export function guestHeaders(client: string) {
    return { "X-Guest-Client": client };
}
