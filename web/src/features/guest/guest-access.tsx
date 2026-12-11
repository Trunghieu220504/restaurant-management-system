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
        "Phiên gọi món đã kết thúc. Mã QR này không còn hiệu lực. Vui lòng liên hệ nhân viên.",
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
    sessionId: string;
    storeName?: string;
    tableName: string;
    expiresAt: string;
    canSubmitOrders: boolean;
};
type Access = Session & {
    client: string;
    connected: boolean;
    invalidate: (code?: string) => void;
};

export function useGuestAccess(tableCode: string) {
    const [message, setMessage] = useState("Thực đơn công khai");
    const [access, setAccess] = useState<Access | null>(null);
    const [pending, setPending] = useState(true);
    const generation = useRef(0);
    useEffect(() => {
        const tabKey = "guest:" + tableCode;
        let timer: ReturnType<typeof setTimeout>,
            expiry: ReturnType<typeof setTimeout>;
        let controller: AbortController | undefined;
        function stop() {
            generation.current++;
            controller?.abort();
            clearTimeout(timer);
            clearTimeout(expiry);
        }
        async function open() {
            stop();
            const current = generation.current;
            const active = () => current === generation.current;
            const code = new URLSearchParams(location.hash.slice(1)).get("j");
            setAccess(null);
            setPending(true);
            const saved = readGuestStorage<{
                client: string;
                grantId?: string;
            }>(tabKey);
            if (saved?.grantId) {
                // Remove only drafts saved by the previous client for this grant.
                writeGuestStorage(
                    "guest-cart:" + saved.grantId,
                    null,
                    "browser",
                );
                writeGuestStorage("guest-cart:" + saved.grantId, null);
                writeGuestStorage("guest-checkout:" + saved.grantId, null);
            }
            if (code) {
                history.replaceState(
                    history.state,
                    "",
                    location.pathname + location.search,
                );
                writeGuestStorage(tabKey, null);
                setMessage("Đang kiểm tra mã tham gia…");
            }
            if (!code && !saved?.client) {
                setPending(false);
                return;
            }
            // A new QR gets a distinct cookie selector. Never fall back to a different
            // invitation remembered for this table if the exchange fails.
            const client = code ? createRequestKey() : saved!.client;
            let joined = !code;
            const end = (reason: string) => {
                if (!active()) return;
                stop();
                writeGuestStorage(tabKey, null);
                setAccess(null);
                setMessage(reason);
                setPending(false);
            };
            async function check() {
                if (!active()) return;
                clearTimeout(timer);
                controller?.abort();
                const request = new AbortController();
                controller = request;
                const timeout = setTimeout(() => request.abort(), 12000);
                try {
                    if (!joined) {
                        await guestRequest("exchange", client, {
                            method: "POST",
                            signal: request.signal,
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ tableCode, joinCode: code }),
                        });
                        if (!active()) return;
                        joined = true;
                        writeGuestStorage(tabKey, { client });
                    }
                    const response = await guestRequest("session", client, {
                        signal: request.signal,
                    });
                    const session: Session = await response.json();
                    if (!active() || controller !== request) return;
                    const ms = Date.parse(session.expiresAt) - Date.now();
                    if (!session.grantId || !Number.isFinite(ms) || ms <= 0)
                        return end(errors["qr.token.expired"]);
                    if (
                        !code &&
                        saved?.grantId &&
                        saved.grantId !== session.grantId
                    )
                        return end(errors["qr.token.revoked"]);
                    writeGuestStorage(tabKey, {
                        client,
                        grantId: session.grantId,
                    });
                    setAccess({
                        ...session,
                        client,
                        connected: true,
                        invalidate: (code) =>
                            end(
                                errors[code ?? ""] ??
                                    errors["qr.token.revoked"],
                            ),
                    });
                    setMessage("Đã vào phiên · " + session.tableName);
                    clearTimeout(expiry);
                    expiry = setTimeout(
                        () => end(errors["qr.token.expired"]),
                        ms,
                    );
                    timer = setTimeout(check, 15000);
                } catch (error) {
                    if (!active() || controller !== request) return;
                    if (error instanceof GuestAccessError && !error.retry)
                        return end(error.message);
                    setAccess((prev) => prev && { ...prev, connected: false });
                    setMessage(
                        error instanceof GuestAccessError
                            ? error.message
                            : "Mất kết nối. Đang kiểm tra lại phiên…",
                    );
                    timer = setTimeout(
                        check,
                        error instanceof GuestAccessError ? error.wait : 4000,
                    );
                } finally {
                    clearTimeout(timeout);
                    if (active()) setPending(false);
                }
            }
            await check();
        }
        const initial = generation.current;
        queueMicrotask(() => {
            if (initial === generation.current) void open();
        });
        window.addEventListener("hashchange", open);
        const resume = (e: PageTransitionEvent) => {
            if (e.persisted) void open();
        };
        window.addEventListener("pageshow", resume);
        return () => {
            stop();
            window.removeEventListener("hashchange", open);
            window.removeEventListener("pageshow", resume);
        };
    }, [tableCode]);
    return { access, message, pending };
}
