/**
 * In-memory token storage.
 * Access tokens NEVER leave memory (no localStorage, no accessible cookies) to protect against XSS.
 */

let inMemoryAccessToken: string | null = null;
let accessTokenExpiresAt: number | null = null;

export function getAccessToken(minimumLifetimeMs?: number): string | null {
    if (
        minimumLifetimeMs !== undefined &&
        accessTokenExpiresAt !== null &&
        accessTokenExpiresAt <= Date.now() + minimumLifetimeMs
    )
        return null;
    return inMemoryAccessToken;
}

export function setAccessToken(token: string | null, expiresAt?: string): void {
    inMemoryAccessToken = token;
    const expiry = token && expiresAt ? Date.parse(expiresAt) : NaN;
    accessTokenExpiresAt = Number.isFinite(expiry) ? expiry : null;
}

export function clearAccessToken(): void {
    setAccessToken(null);
}
