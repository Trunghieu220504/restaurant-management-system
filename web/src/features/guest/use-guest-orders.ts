import { useCallback, useEffect, useRef, useState } from "react";
import type { components } from "@/lib/api/generated";
import { guestHeaders } from "./guest-storage";
import { guestBatchLimitMessage, guestItemLimitMessage } from "./order-limits";
import type { useGuestAccess } from "./guest-access";

type Schema = components["schemas"];
export type Cart = Schema["GuestCart"];
export type Line = Schema["CartItem"];
export type Change = Omit<Schema["CartChange"], "revision">;
export type Batch = Schema["GuestOrderBatch"];
export type Menu = Schema["PublicMenu"];
export type Dish = Schema["PublicItem"];
export type Variant = Schema["PublicVariant"];
type Access = ReturnType<typeof useGuestAccess>["access"];
export const money = (value: number | string) =>
    Number(value).toLocaleString("vi-VN") + " đ";
const errors: Record<string, string> = {
    "guest.cart.changed":
        "Giỏ hàng đã thay đổi trên thiết bị khác. Hãy kiểm tra lại trước khi tiếp tục.",
    "guest.cart.price_changed":
        "Giá đã thay đổi. Hãy mở từng món và lưu lại giá mới trước khi đặt.",
    "sales.batch.line_invalid":
        "Món hoặc tùy chọn đã hết. Vui lòng kiểm tra lại giỏ hàng.",
    "sales.batch.guest_item_limit": guestItemLimitMessage,
    "sales.batch.guest_batch_limit": guestBatchLimitMessage,
    "salesday.day.not_open": "Nhà hàng đang tạm ngừng nhận món.",
};
class GuestError extends Error {
    constructor(
        readonly code: string,
        readonly wait = 0,
    ) {
        super(
            wait
                ? "Quá nhiều yêu cầu. Vui lòng chờ " + wait + " giây."
                : (errors[code] ?? "Chưa thể thực hiện. Vui lòng thử lại."),
        );
    }
}
export function useGuestOrders(access: Access) {
    const client = access?.connected ? access.client : null;
    const allowed = !!(client && access?.canSubmitOrders);
    const [menu, setMenu] = useState<Menu | null>(null);
    const [menuError, setMenuError] = useState(false);
    const [reloadMenu, setReloadMenu] = useState(0);
    const [cart, setCart] = useState<Cart | null>(null);
    const [orders, setOrders] = useState<Batch[] | null>(null);
    const [error, setError] = useState("");
    const [syncError, setSyncError] = useState("");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [unread, setUnread] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const [waiting, setWaiting] = useState(0);
    const mutation = useRef<AbortController | null>(null);
    const poll = useRef<AbortController | null>(null);
    const cartSynced = useRef(false);
    const fingerprint = useRef<string | null>(null);
    const invalidate = useRef(access?.invalidate);
    useEffect(() => {
        invalidate.current = access?.invalidate;
    }, [access]);
    const call = useCallback(
        async <T>(
            path: string,
            signal: AbortSignal,
            init: RequestInit = {},
        ): Promise<T> => {
            const res = await fetch("/api/public/" + path, {
                ...init,
                headers: {
                    ...(client ? guestHeaders(client) : {}),
                    ...init.headers,
                },
                credentials: "same-origin",
                cache: "no-store",
                referrerPolicy: "no-referrer",
                signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
            });
            if (!res.ok) {
                const problem = await res.json().catch(() => null);
                if (
                    !signal.aborted &&
                    (res.status === 401 || res.status === 403)
                )
                    invalidate.current?.(problem?.code);
                throw new GuestError(
                    problem?.code ?? "",
                    res.status === 429
                        ? Math.max(
                              1,
                              Number(res.headers.get("Retry-After")) || 60,
                          )
                        : 0,
                );
            }
            return res.json();
        },
        [client],
    );
    useEffect(() => {
        const c = new AbortController();
        queueMicrotask(() => {
            if (c.signal.aborted) return;
            void call<Menu>("menu", c.signal)
                .then((data) => {
                    if (!c.signal.aborted) {
                        setMenu(data);
                        setMenuError(false);
                    }
                })
                .catch(() => {
                    if (!c.signal.aborted) setMenuError(true);
                });
        });
        return () => c.abort();
    }, [call, reloadMenu]);
    useEffect(() => {
        if (!allowed || busy || waiting) return;
        const c = new AbortController();
        poll.current = c;
        let timer: ReturnType<typeof setTimeout>;
        async function sync() {
            let delay = 8000;
            try {
                const [next, batches] = await Promise.all([
                    call<Cart>("guest-access/cart", c.signal),
                    call<Batch[]>("guest-access/batches", c.signal),
                ]);
                if (c.signal.aborted) return;
                setCart(next);
                setOrders(batches);
                setSyncError("");
                const signature = JSON.stringify(batches);
                if (
                    fingerprint.current !== null &&
                    signature !== fingerprint.current
                )
                    setUnread(true);
                fingerprint.current = signature;
            } catch (e) {
                if (c.signal.aborted) return;
                if (e instanceof GuestError && e.wait) delay = e.wait * 1000;
                setSyncError(
                    e instanceof GuestError
                        ? e.message
                        : "Mất kết nối. Đang đồng bộ lại giỏ hàng và đơn hàng…",
                );
            }
            if (!c.signal.aborted) timer = setTimeout(sync, delay);
        }
        queueMicrotask(() => {
            if (c.signal.aborted) return;
            // A successful PUT already returned the authoritative cart. Resume on the next tick.
            if (cartSynced.current) {
                cartSynced.current = false;
                timer = setTimeout(sync, 8000);
            } else void sync();
        });
        return () => {
            clearTimeout(timer);
            c.abort();
        };
    }, [allowed, busy, call, refresh, waiting]);
    useEffect(() => () => mutation.current?.abort(), []);
    useEffect(() => {
        if (!waiting) return;
        const timer = setTimeout(() => setWaiting(0), waiting * 1000);
        return () => clearTimeout(timer);
    }, [waiting]);
    async function change(line: Change | null, expectedRevision?: string) {
        if (
            !allowed ||
            !cart ||
            mutation.current ||
            waiting ||
            (!line && !cart.items.length)
        )
            return false;
        const c = new AbortController();
        mutation.current = c;
        poll.current?.abort();
        setBusy(true);
        setError("");
        setNotice("");
        try {
            if (line) {
                const put = (revision: string) =>
                    call<Cart>("guest-access/cart", c.signal, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ ...line, revision }),
                    });
                let data: Cart;
                try {
                    data = await put(expectedRevision ?? cart.revision);
                } catch (e) {
                    // Only an additive command rejected before it ran can safely rebase.
                    if (
                        line.id !== null ||
                        !(e instanceof GuestError) ||
                        e.code !== "guest.cart.changed"
                    )
                        throw e;
                    const fresh = await call<Cart>(
                        "guest-access/cart",
                        c.signal,
                    );
                    data = await put(fresh.revision);
                }
                if (c.signal.aborted) return false;
                cartSynced.current = true;
                setCart(data);
                if (!line.id) setNotice("Đã thêm vào giỏ hàng.");
            } else {
                // The server-generated revision is stable across retries and scoped to this grant.
                await call("guest-access/batches", c.signal, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Idempotency-Key": cart.revision,
                    },
                    body: JSON.stringify({ cartRevision: cart.revision }),
                });
                if (c.signal.aborted) return false;
                setCart(null);
                setOrders(null);
                setNotice("Đặt món thành công. Nhà hàng đã nhận yêu cầu.");
            }
            return true;
        } catch (e) {
            if (c.signal.aborted) return false;
            if (e instanceof GuestError) {
                if (e.wait) setWaiting(e.wait);
                if (
                    [
                        "sales.batch.line_invalid",
                        "guest.cart.price_changed",
                    ].includes(e.code)
                )
                    setReloadMenu((n) => n + 1);
            }
            setError(
                e instanceof GuestError
                    ? e.message
                    : "Chưa xác nhận được kết quả. Đang kiểm tra lại với nhà hàng.",
            );
            return false;
        } finally {
            if (!c.signal.aborted) {
                mutation.current = null;
                setBusy(false);
                setRefresh((n) => n + 1);
            }
        }
    }
    return {
        menu,
        menuError,
        cart,
        orders,
        change,
        busy,
        disabled: !allowed || busy || !!waiting || !!syncError || !cart,
        notice,
        error: error || syncError,
        unread,
        markRead: useCallback(() => setUnread(false), []),
        clear: () => {
            setNotice("");
            setError("");
        },
        retry: () => {
            setReloadMenu((n) => n + 1);
            setRefresh((n) => n + 1);
        },
    };
}
