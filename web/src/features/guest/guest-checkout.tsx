import { useEffect, useRef, useState } from "react";
import { createRequestKey } from "@/lib/request-key";
import {
    guestBatchLimitMessage,
    guestItemLimitMessage,
    guestPortionCounts,
    maxGuestBatchPortions,
    maxGuestItemPortions,
} from "./order-limits";
import {
    guestHeaders,
    readGuestStorage,
    writeGuestStorage,
} from "./guest-storage";

type Line = {
    menuItemId: string;
    variantId: string;
    quantity: number;
    note: string;
    optionIds: string[];
};
type Progress = {
    status: string;
    total: number;
    served: number;
    cancelled: number;
};
type Receipt = { id: string; status: string; progress?: Progress | null };
type Request = { body: string; key: string };
type SavedCheckout = { receipt: Receipt | null; request: Request | null };
export const guestOrderStatuses: Record<string, string> = {
    CHO_XAC_NHAN: "Chờ xác nhận",
    DA_XAC_NHAN: "Đã xác nhận",
    DA_TU_CHOI: "Đã từ chối",
    DA_HUY: "Đã hủy",
    HUY: "Đã hủy",
    CHO_CHE_BIEN: "Chờ chế biến",
    DANG_LAM: "Đang chế biến",
    SAN_SANG: "Sẵn sàng phục vụ",
    DA_PHUC_VU: "Đã phục vụ",
    DA_HOAN_TAT: "Đã hoàn tất",
};
const finalStatuses = ["DA_TU_CHOI", "DA_HUY", "HUY"];
const isFinished = (receipt: Receipt) =>
    finalStatuses.includes(receipt.status) ||
    receipt.progress?.status === "DA_HOAN_TAT";
const endpoint = "/api/public/guest-access/batches";

function waitMs(r: Response) {
    const seconds = Number(r.headers.get("Retry-After") ?? 60);
    return 1000 * (Number.isFinite(seconds) ? Math.max(1, seconds) : 60);
}

export function GuestCheckout({
    client,
    grantId,
    count,
    total,
    lines,
    valid,
    onSent,
    onSoldOut,
    onBusy,
}: {
    client: string | null;
    grantId: string | null;
    count: number;
    total: number;
    lines: Line[];
    valid: boolean;
    onSent: () => void;
    onSoldOut: () => void;
    onBusy: (busy: boolean) => void;
}) {
    const storageKey = grantId ? "guest-checkout:" + grantId : null;
    const [saved] = useState(() =>
        storageKey ? readGuestStorage<SavedCheckout>(storageKey) : null,
    );
    const [receipt, setReceipt] = useState<Receipt | null>(
        saved?.receipt ?? null,
    );
    const [message, setMessage] = useState("");
    const [tracking, setTracking] = useState("");
    const [busy, setBusy] = useState(false);
    const [until, setUntil] = useState(0);
    const [denied, setDenied] = useState(false);
    const [withdrawing, setWithdrawing] = useState(false);
    const exceedsLimit =
        count > maxGuestBatchPortions ||
        [...guestPortionCounts(lines).values()].some(
            (quantity) => quantity > maxGuestItemPortions,
        );
    const request = useRef<Request | null>(saved?.request ?? null);
    useEffect(() => {
        if (storageKey)
            writeGuestStorage(storageKey, {
                receipt,
                request: request.current,
            });
    }, [storageKey, receipt]);
    const pending = useRef(false);
    useEffect(() => {
        if (!until) return;
        const timer = setTimeout(
            () => setUntil(0),
            Math.max(0, until - Date.now()),
        );
        return () => clearTimeout(timer);
    }, [until]);
    const id = receipt?.id;
    const finished = !!receipt && isFinished(receipt);
    useEffect(() => {
        // A poll still in flight must not overwrite the result of a cancellation.
        if (!client || !id || denied || withdrawing || finished) return;
        const headers = guestHeaders(client);
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        async function poll() {
            let delay = 5000;
            try {
                const res = await fetch(
                    endpoint + "/" + encodeURIComponent(id!),
                    {
                        headers,
                        signal: controller.signal,
                        credentials: "same-origin",
                        cache: "no-store",
                    },
                );
                if (res.status === 401 || res.status === 403) {
                    setDenied(true);
                    setTracking(
                        "Phiên không còn quyền theo dõi. Hãy quét mã mới.",
                    );
                    return;
                }
                if (res.status === 429) {
                    delay = waitMs(res);
                    setTracking("Đang chờ cập nhật theo giới hạn của máy chủ.");
                } else {
                    if (!res.ok) throw Error();
                    const data: Receipt = await res.json();
                    if (data.id !== id || typeof data.status !== "string")
                        throw Error();
                    if (controller.signal.aborted) return;
                    setReceipt(data);
                    setTracking("");
                    if (isFinished(data)) return;
                }
            } catch {
                if (controller.signal.aborted) return;
                setTracking("Chưa cập nhật được trạng thái. Đang thử lại.");
            }
            if (!controller.signal.aborted) timer = setTimeout(poll, delay);
        }
        void poll();
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [client, id, denied, withdrawing, finished]);
    async function withdraw() {
        if (!client || !id || withdrawing) return;
        setWithdrawing(true);
        setMessage("");
        try {
            const response = await fetch(
                endpoint + "/" + encodeURIComponent(id) + "/cancel",
                {
                    method: "POST",
                    credentials: "same-origin",
                    cache: "no-store",
                    headers: guestHeaders(client),
                },
            );
            if (response.status === 401 || response.status === 403) {
                setDenied(true);
                setMessage(
                    "Phiên không còn hiệu lực. Hãy xin nhân viên mã mới.",
                );
                return;
            }
            if (!response.ok) {
                setMessage(
                    response.status === 409
                        ? "Nhân viên đã xử lý đợt này nên không hủy được."
                        : response.status === 429
                          ? "Quá nhiều yêu cầu. Vui lòng thử lại sau."
                          : "Chưa hủy được đợt gọi món. Vui lòng thử lại.",
                );
                return;
            }
            const data: Receipt = await response.json();
            if (data.id !== id || typeof data.status !== "string")
                throw Error();
            setReceipt(data);
            setTracking("");
        } catch {
            setMessage("Chưa hủy được đợt gọi món. Vui lòng thử lại.");
        } finally {
            setWithdrawing(false);
        }
    }
    async function send() {
        if (
            !client ||
            !count ||
            !valid ||
            exceedsLimit ||
            pending.current ||
            until ||
            denied
        )
            return;
        pending.current = true;
        setBusy(true);
        onBusy(true);
        setMessage("");
        try {
            const body = JSON.stringify({
                lines: lines.flatMap(({ quantity, ...portion }) =>
                    Array.from({ length: quantity }, () => portion),
                ),
            });
            if (request.current?.body !== body)
                request.current = { body, key: createRequestKey() };
            if (storageKey)
                writeGuestStorage(storageKey, {
                    receipt,
                    request: request.current,
                });
            const response = await fetch(endpoint, {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: {
                    ...guestHeaders(client),
                    "Content-Type": "application/json",
                    "Idempotency-Key": request.current.key,
                },
                body,
            });
            if (response.status === 401 || response.status === 403) {
                setDenied(true);
                setMessage(
                    "Phiên không còn hiệu lực. Hãy xin nhân viên mã mới.",
                );
                return;
            }
            if (response.status === 429) {
                setUntil(Date.now() + waitMs(response));
                setMessage(
                    "Quá nhiều yêu cầu. Vui lòng chờ trước khi gửi lại.",
                );
                return;
            }
            const problem =
                response.status === 400
                    ? await response.json().catch(() => null)
                    : null;
            if (problem?.code === "sales.batch.guest_batch_limit") {
                setMessage(guestBatchLimitMessage);
                return;
            }
            if (problem?.code === "sales.batch.guest_item_limit") {
                setMessage(guestItemLimitMessage);
                return;
            }
            if (
                problem?.code === "sales.batch.line_invalid" ||
                response.status === 422
            ) {
                onSoldOut();
                setMessage(
                    "Thực đơn đã thay đổi. Kiểm tra món, giá và lựa chọn trước khi gửi lại.",
                );
                request.current = null;
                if (storageKey)
                    writeGuestStorage(storageKey, { receipt, request: null });
                return;
            }
            if (!response.ok) throw Error();
            const data: Receipt = await response.json();
            if (!data.id || typeof data.status !== "string") throw Error();
            setReceipt(data);
            setTracking("");
            request.current = null;
            if (storageKey)
                writeGuestStorage(storageKey, { receipt: data, request: null });
            onSent();
        } catch {
            setMessage(
                "Chưa xác nhận được kết quả. Hãy thử gửi lại cùng giỏ món.",
            );
        } finally {
            pending.current = false;
            setBusy(false);
            onBusy(false);
        }
    }
    return (
        <section
            aria-label="Giỏ và trạng thái gọi món"
            className="guest-checkout sticky z-20 mx-auto max-w-xl space-y-1 rounded-xl bg-white px-4 py-2 shadow-sm"
        >
            {client && count === 0 && <p>Tổng cộng 0 đ</p>}
            {count > 0 && (
                <>
                    <h2 className="font-bold">Giỏ món · {count} phần</h2>
                    <p>Tổng cộng {total.toLocaleString("vi-VN")} đ</p>
                    {!client && (
                        <p>
                            Giỏ tạm · Chưa gửi món. Hãy hỏi nhân viên nếu phiên
                            bàn chưa hỗ trợ gửi món.
                        </p>
                    )}
                    {count >= maxGuestBatchPortions ? (
                        <p>{guestBatchLimitMessage}</p>
                    ) : exceedsLimit ? (
                        <p>{guestItemLimitMessage}</p>
                    ) : null}
                    {!valid && (
                        <p>
                            Kiểm tra lại món trong giỏ và số tùy chọn cần chọn.
                        </p>
                    )}
                    <button
                        className="rounded-lg bg-primary px-4 py-3 font-semibold text-white disabled:bg-slate-600"
                        disabled={
                            !client ||
                            !valid ||
                            exceedsLimit ||
                            busy ||
                            !!until ||
                            denied
                        }
                        onClick={send}
                    >
                        {busy ? "Đang gửi…" : "Gửi đợt gọi món"}
                    </button>
                </>
            )}
            {message && <p role="alert">{message}</p>}
            {receipt && !denied && grantId && (
                <p aria-live="polite">
                    Đợt vừa gửi ·{" "}
                    {guestOrderStatuses[
                        receipt.progress?.status ?? receipt.status
                    ] ?? receipt.status}
                    {receipt.progress && receipt.progress.cancelled > 0 && (
                        <>
                            {" "}
                            · Đã phục vụ {receipt.progress.served}/
                            {receipt.progress.total} phần · Hủy{" "}
                            {receipt.progress.cancelled} phần
                        </>
                    )}
                </p>
            )}
            {tracking && <p aria-live="polite">{tracking}</p>}
            {client && !denied && receipt?.status === "CHO_XAC_NHAN" && (
                <button
                    className="min-h-11 rounded-lg px-3 text-sm underline disabled:opacity-60"
                    disabled={withdrawing || busy}
                    onClick={withdraw}
                >
                    {withdrawing ? "Đang hủy…" : "Hủy đợt đang chờ"}
                </button>
            )}
        </section>
    );
}
