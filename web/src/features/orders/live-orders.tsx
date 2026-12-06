"use client";
import { ValidatedInput } from "@/components/ui/validated-control";
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { usePermissions } from "@/components/permission-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { createRequestKey } from "@/lib/request-key";
import { cn } from "@/lib/utils";
import { catalogApi, formatPrice } from "@/features/catalog/api";
import { BillingLive } from "@/features/billing/billing-live";
import { KitchenLive } from "@/features/kitchen/kitchen-live";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { LivePortions } from "./live-portions";
import { useAvailability } from "@/features/catalog/availability";
import { OrderComposer } from "./order-composer";
import { salesRequest, type LiveOrder } from "./live-api";

type SessionTable = {
    id: number;
    name: string;
    session: { id: number } | null;
};
type Day = { id: string; status: string; businessDate: string };
const labels: Record<string, string> = {
    CHO_XAC_NHAN: "Chờ xác nhận",
    DA_XAC_NHAN: "Đã xác nhận",
    DA_TU_CHOI: "Đã từ chối",
    DA_HUY: "Đã hủy",
};
export function LiveOrders() {
    const { user } = useAuth();
    return user ? (
        <LiveQueryScope key={user.id}>
            <OrdersWorkspace />
        </LiveQueryScope>
    ) : null;
}
function OrdersWorkspace() {
    const router = useRouter();
    const { can } = usePermissions();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const allowed = can("sales.orders.manage");
    const availability = useAvailability(allowed);
    const [page, setPage] = useState(0);
    const orders = useQuery({
        queryKey: ["live-orders", user?.id, page],
        queryFn: () =>
            salesRequest<{ items: LiveOrder[]; total: number }>(
                `/api/sales/orders/?page=${page}&pageSize=50`,
            ),
        enabled: allowed,
        refetchInterval: 3000,
    });
    const day = useQuery({
        queryKey: ["live-day", user?.id],
        queryFn: () => salesRequest<Day | null>("/api/salesday/current"),
        enabled: allowed,
        refetchInterval: 5000,
    });
    const board = useQuery({
        queryKey: ["live-board", user?.id],
        queryFn: () =>
            salesRequest<{ tables: SessionTable[] }[]>("/api/seating/board"),
        enabled: allowed,
        refetchInterval: 5000,
    });
    const menu = useQuery({
        queryKey: ["live-menu", user?.id],
        queryFn: () => catalogApi.load(),
        enabled: allowed,
        refetchInterval: 5000,
    });
    const params = useSearchParams();
    const [tab, setTab] = useState(() => {
        const requested = params.get("tab");
        if (requested === "serve" && can("fulfillment.portions.serve"))
            return requested;
        if (requested === "pay" && can("billing.payments.collect"))
            return requested;
        return requested === "confirm" ? "confirm" : "order";
    });
    const sessionId = params.get("sessionId");
    const [selected, select] = useState<number | null>(() => {
        const value = Number(params.get("orderId"));
        return Number.isSafeInteger(value) && value > 0 ? value : null;
    });
    const listedOrder = orders.data?.items.find((item) =>
        selected !== null
            ? Number(item.id) === selected
            : sessionId !== null && String(item.sessionId) === sessionId,
    );
    const lookup = useQuery<LiveOrder | null>({
        queryKey: ["live-orders", "lookup", user?.id, selected, sessionId],
        enabled:
            allowed &&
            !listedOrder &&
            !!orders.data &&
            (selected !== null || sessionId !== null),
        retry: false,
        refetchInterval: (query) => (query.state.data ? 3000 : false),
        queryFn: async ({ signal }) => {
            for (let index = 0; index <= 10000; index++) {
                const result = await salesRequest<{
                    items: LiveOrder[];
                    total: number;
                }>(
                    `/api/sales/orders/?page=${index}&pageSize=100`,
                    undefined,
                    undefined,
                    signal,
                );
                const match = result.items.find((value) =>
                    selected !== null
                        ? Number(value.id) === selected
                        : String(value.sessionId) === sessionId,
                );
                if (match) return match;
                if (
                    (index + 1) * 100 >= result.total ||
                    result.items.length === 0
                )
                    return null;
            }
            return null;
        },
    });
    const order = listedOrder ?? lookup.data;
    const scopedCode =
        order?.code ??
        (selected !== null || sessionId !== null ? "" : undefined);
    const [destination, setDestination] = useState("takeaway");
    const [customer, setCustomer] = useState("");
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
    const permissionKey = [
        "fulfillment.portions.serve",
        "fulfillment.kitchen.process",
        "fulfillment.bar.process",
    ]
        .filter(can)
        .join(",");
    const permissions = useMemo(
        () => (permissionKey ? permissionKey.split(",") : []),
        [permissionKey],
    );
    const tables =
        board.data
            ?.flatMap((area) => area.tables)
            .filter((table) => table.session) ?? [];
    async function update(action: () => Promise<unknown>, success: string) {
        if (busy) return false;
        setBusy(true);
        setError("");
        setMessage("");
        try {
            await action();
            setMessage(success);
            return true;
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Không thể xử lý yêu cầu.",
            );
            return false;
        } finally {
            await queryClient.invalidateQueries({ queryKey: ["live-orders"] });
            setBusy(false);
        }
    }
    async function completeOrder(target: LiveOrder) {
        const completed = await update(
            () =>
                salesRequest(`/api/billing/orders/${target.id}/close`, {
                    businessDayId: target.businessDayId,
                }),
            "Đơn đã hoàn thành.",
        );
        if (completed) router.push(`/orders/view?orderId=${target.id}`);
    }
    if (!allowed)
        return <p role="status">Bạn không có quyền quản lý đơn hàng.</p>;
    return (
        <div className="orders-workspace redesign-page">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-semibold">Đơn hàng</h1>
                <Link href="/tables" className="underline">
                    Mở phiên / chuyển bàn
                </Link>
            </header>
            <nav
                aria-label="Công việc đơn hàng"
                className="flex flex-wrap gap-1 border-b"
            >
                {[
                    ["order", "Gọi món", true],
                    ["confirm", "Chờ xác nhận", true],
                    ["serve", "Giao món", can("fulfillment.portions.serve")],
                    ["pay", "Thu tiền", can("billing.payments.collect")],
                ]
                    .filter(([, , permitted]) => permitted)
                    .map(([value, label]) => (
                        <button
                            key={String(value)}
                            type="button"
                            aria-pressed={tab === value}
                            className={cn(
                                "min-h-11 border-b-2 px-3 py-2 text-sm font-medium",
                                tab === value
                                    ? "border-primary text-primary"
                                    : "border-transparent text-muted-foreground",
                            )}
                            onClick={() => setTab(String(value))}
                        >
                            {label}
                        </button>
                    ))}
            </nav>
            {error && (
                <p
                    role="alert"
                    className="rounded border border-red-300 bg-red-50 p-3"
                >
                    {error}
                </p>
            )}
            {message && (
                <p role="status" className="rounded bg-emerald-50 p-3">
                    {message}
                </p>
            )}
            {(orders.isError ||
                day.isError ||
                board.isError ||
                menu.isError) && (
                <p role="alert">
                    Không tải được dữ liệu.{" "}
                    <Button
                        variant="outline"
                        onClick={() => void queryClient.invalidateQueries()}
                    >
                        Thử lại
                    </Button>
                </p>
            )}
            {day.data?.status !== "DANG_BAN" && (
                <p role="status">
                    Cần mở ngày bán trước khi gọi món.{" "}
                    <Link className="underline" href="/sales-day">
                        Đến ngày bán
                    </Link>
                </p>
            )}
            <div className="order-layout" data-stage={tab}>
                <aside className="order-list">
                    <div className="panel-heading">
                        <h2>Đơn đang mở</h2>
                        <span className="count-pill">
                            {orders.data?.total ?? "—"}
                        </span>
                    </div>
                    {orders.isLoading && <p role="status">Đang tải đơn…</p>}
                    {!orders.isLoading && orders.data?.items.length === 0 && (
                        <p>Chưa có đơn mở.</p>
                    )}
                    <ul className="flex gap-2 overflow-x-auto pb-2 lg:block lg:space-y-2">
                        {orders.data?.items.map((row) => (
                            <li key={row.id} className="min-w-36 lg:min-w-0">
                                <button
                                    aria-pressed={
                                        Number(order?.id) === Number(row.id)
                                    }
                                    className={`w-full rounded-md border bg-card p-3 text-left ${Number(order?.id) === Number(row.id) ? "border-primary bg-primary/10" : ""}`}
                                    disabled={busy}
                                    onClick={() => select(Number(row.id))}
                                >
                                    <strong>{row.code}</strong>
                                    <span className="block text-sm">
                                        {row.tableLabel ??
                                            row.customerName ??
                                            "Mang về"}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            disabled={page === 0}
                            onClick={() => setPage((value) => value - 1)}
                        >
                            Trước
                        </Button>
                        <Button
                            variant="outline"
                            disabled={
                                (page + 1) * 50 >= (orders.data?.total ?? 0)
                            }
                            onClick={() => setPage((value) => value + 1)}
                        >
                            Sau
                        </Button>
                    </div>
                    <details
                        open={!order}
                        hidden={tab !== "order"}
                        className="border-t pt-3"
                    >
                        <summary className="min-h-11 cursor-pointer text-sm font-semibold">
                            Tạo đơn mới
                        </summary>
                        <form
                            hidden={tab !== "order"}
                            className="grid gap-3 pt-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (!day.data) return;
                                void update(async () => {
                                    const created = await salesRequest<{
                                        id: number;
                                    }>("/api/sales/orders/", {
                                        type:
                                            destination === "takeaway"
                                                ? "MANG_DI"
                                                : "TAI_BAN",
                                        sessionId:
                                            destination === "takeaway"
                                                ? null
                                                : Number(destination),
                                        businessDayId:
                                            destination === "takeaway"
                                                ? day.data!.id
                                                : null,
                                        customerName:
                                            destination === "takeaway"
                                                ? customer.trim() || null
                                                : null,
                                    });
                                    select(Number(created.id));
                                    setPage(0);
                                }, "Đã tạo đơn. Chọn món để gửi đợt đầu tiên.");
                            }}
                        >
                            <label>
                                Phục vụ
                                <select
                                    aria-label="Phục vụ"
                                    className="mt-1 min-h-11 w-full rounded border p-2"
                                    value={destination}
                                    onChange={(event) =>
                                        setDestination(event.target.value)
                                    }
                                >
                                    <option value="takeaway">Mang về</option>
                                    {tables.map((table) => (
                                        <option
                                            key={table.id}
                                            value={String(table.session!.id)}
                                        >
                                            {table.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {destination === "takeaway" && (
                                <label>
                                    Tên khách
                                    <ValidatedInput
                                        className="mt-1 min-h-11 w-full rounded border p-2"
                                        value={customer}
                                        onChange={(event) =>
                                            setCustomer(event.target.value)
                                        }
                                        maxLength={150}
                                    />
                                </label>
                            )}
                            <Button
                                disabled={
                                    busy || day.data?.status !== "DANG_BAN"
                                }
                            >
                                Tạo đơn mới
                            </Button>
                        </form>
                    </details>
                </aside>
                <div className="order-detail space-y-6">
                    {order ? (
                        <>
                            <section className="space-y-4">
                                <h2 className="text-xl font-semibold">
                                    {order.code} ·{" "}
                                    {order.tableLabel ??
                                        order.customerName ??
                                        "Mang về"}
                                </h2>
                                <nav
                                    className="flex flex-wrap gap-4"
                                    aria-label="Xử lý đơn"
                                >
                                    <Link
                                        className="underline"
                                        href={`/orders/view?orderId=${order.id}`}
                                    >
                                        Xem đơn hàng
                                    </Link>
                                    {(can("billing.payments.collect") ||
                                        can("billing.waivers.approve")) && (
                                        <Link
                                            className="underline"
                                            href={`/orders/invoice?orderId=${order.id}`}
                                        >
                                            Xem hóa đơn
                                        </Link>
                                    )}
                                    {can("fulfillment.incidents.report") && (
                                        <Link
                                            className="underline"
                                            href={`/orders?view=incidents&orderId=${order.id}`}
                                        >
                                            Báo và xử lý sự cố món
                                        </Link>
                                    )}
                                    {["request", "approve", "pay"].some(
                                        (action) =>
                                            can("billing.refunds." + action),
                                    ) && (
                                        <Link
                                            className="underline"
                                            href={`/orders?view=refunds&orderId=${order.id}`}
                                        >
                                            Hoàn tiền đơn này
                                        </Link>
                                    )}
                                </nav>
                                <div hidden={tab !== "order"}>
                                    <OrderComposer
                                        orderId={Number(order.id)}
                                        menu={menu.data}
                                        availability={availability.data}
                                        disabled={
                                            busy ||
                                            day.data?.status !== "DANG_BAN"
                                        }
                                        onSend={async (lines) => {
                                            const body = {
                                                source: "NHAN_VIEN",
                                                lines: lines.flatMap((line) =>
                                                    Array.from(
                                                        {
                                                            length: line.quantity,
                                                        },
                                                        () => ({
                                                            menuItemId:
                                                                line.itemId,
                                                            variantId:
                                                                line.variantId,
                                                            optionIds:
                                                                line.options,
                                                            note:
                                                                line.note?.trim() ||
                                                                null,
                                                        }),
                                                    ),
                                                ),
                                            };
                                            const fingerprint = JSON.stringify([
                                                order.id,
                                                body,
                                            ]);
                                            if (
                                                attempt.current?.fingerprint !==
                                                fingerprint
                                            )
                                                attempt.current = {
                                                    fingerprint,
                                                    key: createRequestKey(),
                                                };
                                            return update(async () => {
                                                await salesRequest(
                                                    `/api/sales/orders/${order.id}/batches`,
                                                    body,
                                                    attempt.current!.key,
                                                );
                                                attempt.current = null;
                                            }, `Đợt món của ${order.code} đã gửi, đang chờ xác nhận.`);
                                        }}
                                    />
                                </div>
                                <label
                                    hidden={tab !== "confirm"}
                                    className="block"
                                >
                                    Lý do từ chối / hủy
                                    <input
                                        className="mt-1 min-h-11 w-full rounded border p-2"
                                        value={reason}
                                        onChange={(event) =>
                                            setReason(event.target.value)
                                        }
                                    />
                                </label>
                                <div
                                    hidden={tab !== "confirm"}
                                    className="space-y-4"
                                >
                                    {order.batches.length === 0 && (
                                        <p className="text-sm text-muted-foreground">
                                            Chưa có đợt món trong đơn này.
                                        </p>
                                    )}
                                    {order.batches.map((batch) => (
                                        <article
                                            key={batch.id}
                                            className="space-y-2 border-t pt-3"
                                        >
                                            <h3 className="font-semibold">
                                                Đợt {batch.number} ·{" "}
                                                {labels[batch.status] ??
                                                    batch.status}
                                            </h3>
                                            <ul>
                                                {batch.portions.map(
                                                    (portion) => (
                                                        <li key={portion.id}>
                                                            {
                                                                portion.menuItemName
                                                            }{" "}
                                                            ·{" "}
                                                            {
                                                                portion.variantName
                                                            }
                                                            {portion.optionNames
                                                                .length
                                                                ? " · " +
                                                                  portion.optionNames.join(
                                                                      ", ",
                                                                  )
                                                                : ""}{" "}
                                                            ·{" "}
                                                            {formatPrice(
                                                                Number(
                                                                    portion.unitPrice,
                                                                ),
                                                            )}
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                            <p>
                                                Tổng:{" "}
                                                {formatPrice(
                                                    Number(batch.total),
                                                )}
                                            </p>
                                            {batch.status ===
                                                "CHO_XAC_NHAN" && (
                                                <div className="flex flex-wrap gap-2">
                                                    {can(
                                                        "sales.batches.confirm",
                                                    ) && (
                                                        <>
                                                            <Button
                                                                disabled={busy}
                                                                onClick={() =>
                                                                    void update(
                                                                        () =>
                                                                            salesRequest(
                                                                                `/api/sales/orders/${order.id}/batches/${batch.number}/confirm`,
                                                                                {},
                                                                            ),
                                                                        "Đã xác nhận và chuyển món đến bếp/bar.",
                                                                    )
                                                                }
                                                            >
                                                                Xác nhận đợt{" "}
                                                                {batch.number}
                                                            </Button>
                                                            <Button
                                                                variant="outline"
                                                                disabled={
                                                                    busy ||
                                                                    !reason.trim()
                                                                }
                                                                onClick={() =>
                                                                    void update(
                                                                        () =>
                                                                            salesRequest(
                                                                                `/api/sales/orders/${order.id}/batches/${batch.number}/reject`,
                                                                                {
                                                                                    reason: reason.trim(),
                                                                                },
                                                                            ),
                                                                        "Đã từ chối đợt món.",
                                                                    )
                                                                }
                                                            >
                                                                Từ chối
                                                            </Button>
                                                        </>
                                                    )}
                                                    <Button
                                                        variant="outline"
                                                        disabled={busy}
                                                        onClick={() =>
                                                            void update(
                                                                () =>
                                                                    salesRequest(
                                                                        `/api/sales/orders/${order.id}/batches/${batch.number}/cancel`,
                                                                        {},
                                                                    ),
                                                                "Đã hủy đợt chưa xác nhận.",
                                                            )
                                                        }
                                                    >
                                                        Hủy đợt
                                                    </Button>
                                                </div>
                                            )}
                                        </article>
                                    ))}
                                </div>
                            </section>
                            <div hidden={tab !== "pay"} className="space-y-4">
                                {can("billing.payments.collect") && (
                                    <BillingLive
                                        key={order.id}
                                        orderId={Number(order.id)}
                                        businessDayId={day.data?.id}
                                    >
                                        <Button
                                            variant="outline"
                                            disabled={
                                                busy ||
                                                day.data?.status !== "DANG_BAN"
                                            }
                                            onClick={() =>
                                                void completeOrder(order)
                                            }
                                        >
                                            Đóng đơn đã xử lý xong
                                        </Button>
                                    </BillingLive>
                                )}
                            </div>
                        </>
                    ) : tab === "pay" &&
                      selected !== null &&
                      can("billing.payments.collect") ? (
                        <BillingLive
                            orderId={selected}
                            businessDayId={day.data?.id}
                        />
                    ) : (
                        <p className="rounded-xl border bg-white p-6">
                            {lookup.isFetching
                                ? "Đang tìm đơn của bàn…"
                                : lookup.isError
                                  ? "Không tìm được đơn. Hãy tải lại danh sách để thử lại."
                                  : sessionId
                                    ? "Phiên bàn chưa có đơn đang mở. Chọn bàn trong mục Tạo đơn để bắt đầu."
                                    : "Chọn một đơn đang mở hoặc tạo đơn mới."}
                        </p>
                    )}
                    <div hidden={tab !== "confirm"}>
                        <LivePortions orderCode={scopedCode} />
                    </div>
                    {can("fulfillment.portions.serve") && (
                        <div hidden={tab !== "serve"}>
                            <KitchenLive
                                key={order?.id}
                                permissions={permissions}
                                orderCode={scopedCode}
                                orderId={order ? Number(order.id) : undefined}
                            />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
