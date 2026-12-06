import { useEffect, useRef, useState } from "react";
import { createRequestKey } from "@/lib/request-key";
import {
    guestHeaders,
    readGuestStorage,
    writeGuestStorage,
} from "./guest-storage";

const errors: Record<string, string> = {
    "qr.code.invalid": "Mã tham gia không hợp lệ hoặc phiên bàn đã đóng.",
    "qr.code.expired": "Mã tham gia đã hết hạn. Hãy xin mã mới từ nhân viên.",
    "qr.code.used": "Mã tham gia đã được dùng. Hãy xin mã mới từ nhân viên.",
    "qr.token.expired": "Quyền xem phiên đã hết hạn. Hãy quét mã mới.",
    "qr.token.revoked":
        "Phiên bàn đã đóng hoặc quyền truy cập đã được thu hồi.",
    "qr.token.invalid": "Quyền truy cập không còn hợp lệ. Hãy quét mã mới.",
};

class GuestAccessError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        readonly wait: number,
    ) {
        super(
            errors[code] ??
                (status === 429
                    ? "Quá nhiều yêu cầu. Vui lòng chờ " +
                      wait / 1000 +
                      " giây."
                    : "Chưa xác minh được phiên bàn."),
        );
    }
    get retry() {
        return this.status === 429 || this.status >= 500;
    }
}

async function guestRequest(
    path: string,
    client: string,
    init: RequestInit = {},
) {
    const response = await fetch("/api/public/guest-access/" + path, {
        ...init,
        headers: { ...init.headers, ...guestHeaders(client) },
        cache: "no-store",
        credentials: "same-origin",
        referrerPolicy: "no-referrer",
    });
    if (!response.ok) {
        const problem = await response.json().catch(() => null);
        const seconds = Number(response.headers.get("Retry-After") ?? 60);
        throw new GuestAccessError(
            response.status,
            problem?.code ?? "",
            response.status === 429
                ? 1000 * (Number.isFinite(seconds) ? Math.max(1, seconds) : 60)
                : 5000,
        );
    }
    return response;
}

type Session = {
    grantId: string;
    tableName: string;
    expiresAt: string;
    canSubmitOrders: boolean;
};
type Access = {
    client: string;
    grantId: string;
    canSubmit: boolean;
    connected: boolean;
};

export function useGuestAccess(tableCode: string) {
    const [message, setMessage] = useState("Thực đơn công khai");
    const [access, setAccess] = useState<Access | null>(null);
    const [pending, setPending] = useState(true);
    const exchange = useRef<{
        code: string;
        promise: Promise<Response>;
    } | null>(null);

    useEffect(() => {
        const key = "guest:" + tableCode;
        const saved = readGuestStorage<{
            client: string;
            grantId: string | null;
        }>(key);
        const clientKey = "guest-client:" + tableCode;
        const rememberedClient = browserClient(clientKey);
        const client = saved?.client ?? rememberedClient ?? createRequestKey();
        let grantId =
            saved?.grantId ?? readGuestStorage<string>(key, "browser");
        let active = true;
        let revision = 0;
        let timer: ReturnType<typeof setTimeout>;
        let expiryTimer: ReturnType<typeof setTimeout>;

        function clearGrant() {
            clearTimeout(expiryTimer);
            if (grantId) {
                writeGuestStorage("guest-cart:" + grantId, null);
                writeGuestStorage("guest-cart:" + grantId, null, "browser");
                writeGuestStorage("guest-checkout:" + grantId, null);
                if (readGuestStorage<string>(key, "browser") === grantId)
                    writeGuestStorage(key, null, "browser");
            }
            grantId = null;
            writeGuestStorage(key, null);
            setAccess(null);
        }

        async function verify(sequence: number, joinError?: string) {
            try {
                const result = await guestRequest("session", client);
                const session: Session = await result.json();
                if (!active || sequence !== revision) return;
                const ms = Date.parse(session.expiresAt) - Date.now();
                if (!session.grantId || !Number.isFinite(ms) || ms <= 0) {
                    clearGrant();
                    setMessage(errors["qr.token.expired"]);
                    return;
                }
                if (grantId && grantId !== session.grantId) clearGrant();
                grantId = session.grantId;
                writeGuestStorage(key, { client, grantId });
                writeGuestStorage(key, grantId, "browser");
                try {
                    localStorage.setItem(clientKey, client);
                } catch {
                    // The current tab can still use its verified session.
                }
                setAccess({
                    client,
                    grantId,
                    connected: true,
                    canSubmit: session.canSubmitOrders === true,
                });
                setMessage("Đã vào phiên · " + session.tableName);
                clearTimeout(expiryTimer);
                expiryTimer = setTimeout(() => {
                    revision++;
                    clearTimeout(timer);
                    clearGrant();
                    setMessage(errors["qr.token.expired"]);
                    setPending(false);
                }, ms);
                timer = setTimeout(() => void verify(sequence), 20000);
            } catch (error) {
                if (!active || sequence !== revision) return;
                if (error instanceof GuestAccessError && !error.retry) {
                    const previouslyJoined = grantId !== null;
                    clearGrant();
                    setMessage(
                        joinError ??
                            (error.code === "qr.token.missing"
                                ? previouslyJoined
                                    ? "Phiên đã hết hạn. Hãy quét mã mới."
                                    : "Thực đơn công khai"
                                : error.message),
                    );
                } else {
                    setAccess(
                        (current) =>
                            current && { ...current, connected: false },
                    );
                    setMessage(
                        joinError ??
                            (error instanceof GuestAccessError
                                ? error.message
                                : "Mất kết nối. Đang kiểm tra lại phiên…"),
                    );
                    timer = setTimeout(
                        () => void verify(sequence, joinError),
                        error instanceof GuestAccessError ? error.wait : 5000,
                    );
                }
            } finally {
                if (active && sequence === revision) setPending(false);
            }
        }

        async function readLink(retryCode?: string) {
            const sequence = ++revision;
            clearTimeout(timer);
            const fragment = location.hash;
            const code =
                retryCode ?? new URLSearchParams(fragment.slice(1)).get("j");
            if (!retryCode && code)
                history.replaceState(
                    history.state,
                    "",
                    location.pathname + location.search,
                );
            if (!code) {
                if (saved || grantId || rememberedClient)
                    await verify(sequence);
                else setPending(false);
                return;
            }
            clearTimeout(expiryTimer);
            setPending(true);
            setAccess((current) => current && { ...current, connected: false });
            writeGuestStorage(key, { client, grantId });
            setMessage("Đang kiểm tra mã tham gia…");
            let joinError: string | undefined;
            const previous = exchange.current;
            const operation =
                previous?.code === code
                    ? previous
                    : {
                          code,
                          promise: (
                              previous?.promise.catch(() => undefined) ??
                              Promise.resolve()
                          ).then(() =>
                              guestRequest("exchange", client, {
                                  method: "POST",
                                  headers: {
                                      "Content-Type": "application/json",
                                  },
                                  body: JSON.stringify({
                                      tableCode,
                                      joinCode: code,
                                  }),
                              }),
                          ),
                      };
            exchange.current = operation;
            try {
                await operation.promise;
            } catch (error) {
                if (!active || sequence !== revision) return;
                if (!(error instanceof GuestAccessError) || error.retry) {
                    exchange.current = null;
                    setMessage(
                        error instanceof GuestAccessError
                            ? error.message
                            : "Mất kết nối. Đang thử lại mã tham gia…",
                    );
                    timer = setTimeout(
                        () => void readLink(code),
                        error instanceof GuestAccessError ? error.wait : 5000,
                    );
                    return;
                }
                joinError = error.message;
            }
            if (!active || sequence !== revision) return;
            exchange.current = null;
            await verify(sequence, joinError);
        }

        const changed = () => void readLink();
        window.addEventListener("hashchange", changed);
        queueMicrotask(() => {
            if (active) changed();
        });
        return () => {
            active = false;
            clearTimeout(timer);
            clearTimeout(expiryTimer);
            window.removeEventListener("hashchange", changed);
        };
    }, [tableCode]);

    return { access, message, pending };
}

function browserClient(key: string) {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}
