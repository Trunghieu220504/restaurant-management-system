import {
    clearAccessToken,
    getAccessToken,
    setAccessToken,
} from "./token-store";
import type { components } from "@/lib/api/generated";

export type Account = components["schemas"]["CurrentAccount"];
export type LoginResult = components["schemas"]["LoginResult"];
export const isRefreshEnabled = () =>
    process.env.NEXT_PUBLIC_IDENTITY_REFRESH_ENABLED === "true";

/** Lỗi HTTP từ API Identity; giao diện chọn thông báo theo `status`. */
export class AuthRequestError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = "AuthRequestError";
        this.status = status;
    }
}

// Single-flight refresh lock: ensures multiple concurrent 401 requests trigger only ONE refresh call
let refreshPromise: Promise<string | null> | null = null;
let refreshSessionVersion = -1;
// Login/logout/password change invalidate responses from an earlier session.
let sessionVersion = 0;
let unauthorizedListener: (() => void) | null = null;
let waitingForRefresh = false;
const refreshWaitListeners = new Set<() => void>();

export const isWaitingForRefresh = () => waitingForRefresh;
export function subscribeToRefreshWait(listener: () => void) {
    refreshWaitListeners.add(listener);
    return () => {
        refreshWaitListeners.delete(listener);
    };
}

function setWaitingForRefresh(waiting: boolean) {
    if (waitingForRefresh === waiting) return;
    waitingForRefresh = waiting;
    refreshWaitListeners.forEach((listener) => listener());
}

function advanceSession() {
    sessionVersion++;
    setWaitingForRefresh(false);
}

// Backend thu hồi cả phiên khi một refresh token đã xoay vòng bị dùng lại, nên
// các tab của cùng trình duyệt phải làm mới lần lượt (identity-refresh-handoff.md).
const REFRESH_LOCK_NAME = "restaurant-identity-refresh";

export function onUnauthorized(callback: () => void) {
    unauthorizedListener = callback;
    return () => {
        if (unauthorizedListener === callback) unauthorizedListener = null;
    };
}

type RefreshResult = string | null | { retryAfterMs: number };

async function requestNewAccessToken(version: number): Promise<RefreshResult> {
    if (version !== sessionVersion) return null;
    try {
        const response = await fetch("/api/identity/refresh", {
            method: "POST",
            credentials: "same-origin",
        });

        if (response.status === 429) {
            const seconds = Number(response.headers.get("Retry-After") ?? 60);
            return {
                retryAfterMs:
                    (Number.isFinite(seconds) && seconds > 0 && seconds <= 86400
                        ? seconds
                        : 60) * 1000,
            };
        }
        if (!response.ok) {
            if (version === sessionVersion) clearAccessToken();
            return null;
        }

        const data: LoginResult = await response.json();
        if (version !== sessionVersion) return null;
        setAccessToken(data.accessToken, data.expiresAt);
        return data.accessToken;
    } catch {
        if (version === sessionVersion) clearAccessToken();
        return null;
    }
}

async function refreshWithCrossTabLock(
    version: number,
): Promise<RefreshResult> {
    const locks =
        typeof navigator === "undefined" ? undefined : navigator.locks;
    const refresh = () => requestNewAccessToken(version);
    if (!locks) return refresh();

    try {
        return await locks.request(REFRESH_LOCK_NAME, refresh);
    } catch {
        // requestNewAccessToken không bao giờ reject, nên đây chỉ là lỗi xin khóa.
        return refresh();
    }
}

async function restoreAfterRateLimit(version: number): Promise<string | null> {
    try {
        while (version === sessionVersion) {
            const result = await refreshWithCrossTabLock(version);
            if (version !== sessionVersion) return null;
            if (result === null || typeof result === "string") return result;
            setWaitingForRefresh(true);
            // Wait outside the cross-tab lock. Spread clients sharing one IP across the next window.
            await new Promise((resolve) =>
                setTimeout(resolve, result.retryAfterMs + Math.random() * 1000),
            );
        }
        return null;
    } finally {
        if (version === sessionVersion) setWaitingForRefresh(false);
    }
}

/**
 * Performs a single-flight token refresh.
 * If multiple callers invoke this concurrently, they all await the exact same in-flight request.
 * Across tabs, refreshes run one at a time through the Web Locks API when the browser supports it.
 */
export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
    if (!isRefreshEnabled()) return null;
    const version = sessionVersion;
    if (refreshPromise && refreshSessionVersion === version) {
        return refreshPromise;
    }

    const pending = restoreAfterRateLimit(version).finally(() => {
        if (refreshPromise === pending) refreshPromise = null;
    });
    refreshSessionVersion = version;
    refreshPromise = pending;

    return refreshPromise;
}

export async function login(
    userName: string,
    password: string,
): Promise<LoginResult> {
    const response = await fetch("/api/identity/login", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ userName, password }),
    });

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(
            errorData.title || `Login failed with status ${response.status}`,
        );
    }

    const data: LoginResult = await response.json();
    advanceSession();
    setAccessToken(data.accessToken, data.expiresAt);
    return data;
}

export async function getMe(): Promise<Account> {
    const response = await authFetch("/api/identity/me");
    if (!response.ok) {
        throw new Error(`Failed to fetch current account (${response.status})`);
    }
    return response.json();
}

export async function logout(): Promise<void> {
    const token = getAccessToken();
    const response = await fetch("/api/identity/logout", {
        method: "POST",
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "same-origin",
    });
    if (!response.ok && response.status !== 401)
        throw new Error("Chưa đăng xuất được. Vui lòng thử lại.");
    advanceSession();
    clearAccessToken();
}

export async function changePassword(
    currentPassword: string,
    newPassword: string,
    newUserName?: string,
): Promise<void> {
    const response = await authFetch("/api/identity/change-password", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ currentPassword, newPassword, newUserName }),
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new AuthRequestError(
            response.status,
            err.title || "Password change failed",
        );
    }

    advanceSession();
    clearAccessToken();
}

/**
 * Fetch wrapper that automatically attaches in-memory access token,
 * intercepts 401 responses, triggers single-flight token refresh,
 * and retries the original request.
 */
export async function authFetch(
    input: RequestInfo | URL,
    init: RequestInit = {},
): Promise<Response> {
    const version = sessionVersion;
    const token = getAccessToken();
    const headers = new Headers(
        input instanceof Request ? input.headers : undefined,
    );
    new Headers(init.headers).forEach((value, key) => headers.set(key, value));

    if (token) {
        headers.set("Authorization", `Bearer ${token}`);
    }

    let response = await fetch(input, {
        ...init,
        headers,
        credentials: "same-origin",
    });

    // If 401 Unauthorized, attempt single-flight refresh and retry once
    if (response.status === 401) {
        if (version !== sessionVersion) return response;
        const current = getAccessToken();
        // Đã đăng xuất trong lúc request đang chạy: không khôi phục phiên.
        if (token && !current) return response;
        // Request khác đã làm mới token trong lúc chờ: dùng luôn token đó.
        const newToken =
            current && current !== token
                ? current
                : await refreshAccessTokenSingleFlight();

        if (version !== sessionVersion) return response;

        if (newToken) {
            const retryHeaders = new Headers(headers);
            retryHeaders.set("Authorization", `Bearer ${newToken}`);
            response = await fetch(input, {
                ...init,
                headers: retryHeaders,
                credentials: "same-origin",
            });
            if (response.status === 401 && getAccessToken() === newToken) {
                clearAccessToken();
                unauthorizedListener?.();
            }
        } else {
            clearAccessToken();
            if (unauthorizedListener) {
                unauthorizedListener();
            }
        }
    }

    return response;
}
