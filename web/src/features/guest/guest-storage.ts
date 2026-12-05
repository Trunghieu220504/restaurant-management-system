export function readGuestStorage<T>(key: string): T | null {
    try {
        return JSON.parse(sessionStorage.getItem(key) ?? "null") as T | null;
    } catch {
        return null;
    }
}

export function writeGuestStorage(key: string, value: unknown) {
    try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Guest access and ordering can still work in memory.
    }
}

export function guestHeaders(client: string) {
    return { "X-Guest-Client": client };
}
