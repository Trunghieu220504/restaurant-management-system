"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
    ChevronLeft,
    ChevronRight,
    ListChecks,
    Plus,
    RefreshCw,
    Search,
    SlidersHorizontal,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { salesRequest } from "./live-api";

type Stage = "PENDING" | "PROCESSING" | "CHECKOUT" | "COMPLETED" | "CANCELLED";
type Payment = keyof typeof paymentLabels;

type OrderRow = {
    id: number;
    code: string;
    type: string;
    tableLabel: string | null;
    customerName: string | null;
    staff: string | null;
    createdAt: string;
    itemCount: number;
    total: number;
    isEstimate: boolean;
    stage: Stage;
    payment: Payment;
    readyToClose: boolean;
};
type Counts = {
    total: number;
    pending: number;
    processing: number;
    checkout: number;
    completed: number;
    cancelled: number;
};
type Directory = { items: OrderRow[]; filteredCount: number; counts: Counts };

const pageSize = 25;
const currency = new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
});
const dateTime = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
});
const paymentLabels = {
    UNPAID: "Chưa thu",
    PARTIALLY_PAID: "Thu một phần",
    PAID: "Đã thanh toán",
    TRANSFER_PENDING: "Chờ xác nhận chuyển khoản",
    REFUND_PENDING: "Đang hoàn tiền",
    PARTIALLY_REFUNDED: "Hoàn một phần",
    REFUNDED: "Đã hoàn tiền",
    NOT_REQUIRED: "Không cần thu",
};
const stages: { value: Stage | ""; text: string; count: keyof Counts }[] = [
    { value: "", text: "Tất cả", count: "total" },
    { value: "PENDING", text: "Chờ xác nhận", count: "pending" },
    { value: "PROCESSING", text: "Đang xử lý", count: "processing" },
    { value: "CHECKOUT", text: "Chờ thanh toán", count: "checkout" },
    { value: "COMPLETED", text: "Hoàn thành", count: "completed" },
    { value: "CANCELLED", text: "Đã hủy", count: "cancelled" },
];
const filterNames = [
    "q",
    "type",
    "stage",
    "payment",
    "staff",
    "from",
    "to",
    "sort",
    "page",
] as const;
const control = "min-h-11 w-full rounded-md border bg-background px-3 text-sm";

function replaceFilter(name: string, value: string) {
    const search = new URLSearchParams(location.search);
    if (name !== "page") search.delete("page");
    if (value) search.set(name, value);
    else search.delete(name);
    const query = search.toString();
    window.history.replaceState(
        null,
        "",
        query ? `/orders?${query}` : "/orders",
    );
}

export function OrderDirectory() {
    const params = useSearchParams();
    const { user } = useAuth();
    const { can } = usePermissions();
    const allowed = can("sales.orders.manage");
    const q = params.get("q") ?? "";
    const staff = params.get("staff") ?? "";
    const [search, setSearch] = useState({ source: q, value: q });
    const [staffSearch, setStaffSearch] = useState({
        source: staff,
        value: staff,
    });
    const queryText = search.source === q ? search.value : q;
    const staffText = staffSearch.source === staff ? staffSearch.value : staff;
    const requestedPage = Number(params.get("page") ?? "0");
    const page =
        Number.isInteger(requestedPage) &&
        requestedPage >= 0 &&
        requestedPage <= 10000
            ? requestedPage
            : 0;
    const stage = params.get("stage") ?? "";
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const invalidRange = Boolean(from && to && from > to);
    const query = new URLSearchParams();
    for (const name of filterNames) {
        const value = params.get(name);
        if (value && name !== "page") query.set(name, value);
    }
    query.set("page", String(page));
    query.set("pageSize", String(pageSize));
    const filters = query.toString();

    useEffect(() => {
        if (queryText.trim() === q) return;
        const timer = window.setTimeout(
            () => replaceFilter("q", queryText.trim()),
            300,
        );
        return () => window.clearTimeout(timer);
    }, [q, queryText]);
    useEffect(() => {
        if (staffText.trim() === staff) return;
        const timer = window.setTimeout(
            () => replaceFilter("staff", staffText.trim()),
            300,
        );
        return () => window.clearTimeout(timer);
    }, [staff, staffText]);

    const orders = useQuery({
        queryKey: ["order-directory", user?.id, filters],
        queryFn: ({ signal }) =>
            salesRequest<Directory>(
                `/api/sales/orders/directory?${filters}`,
                undefined,
                undefined,
                signal,
            ),
        enabled: allowed && !!user && !invalidRange,
        staleTime: 15000,
    });

    if (!allowed)
        return <p role="status">Bạn không có quyền quản lý đơn hàng.</p>;
    const total = orders.data?.filteredCount ?? 0;
    const hasFilters =
        filterNames.slice(0, -1).some((key) => params.has(key)) ||
        Boolean(queryText || staffText);
    return (
        <div className="mx-auto grid w-full min-w-0 max-w-screen-2xl gap-5">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-semibold">Quản lý đơn hàng</h1>
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline" className="min-h-11">
                        <Link href="/orders?view=work">
                            <ListChecks size={16} /> Xử lý đơn mở
                        </Link>
                    </Button>
                    <Button asChild className="min-h-11">
                        <Link href="/orders?view=create">
                            <Plus size={16} /> Tạo đơn hàng
                        </Link>
                    </Button>
                </div>
            </header>

            <dl
                aria-label="Thống kê đơn hàng theo bộ lọc"
                className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border bg-border xl:grid-cols-6"
            >
                {stages.map(({ value, text, count }) => (
                    <div
                        key={count}
                        className="flex min-h-13 flex-col justify-center gap-0.5 bg-card px-2.5 py-2 sm:min-h-16 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-4"
                    >
                        <dt className="text-xs text-muted-foreground sm:text-sm">
                            {value ? text : "Tổng đơn hàng"}
                        </dt>
                        <dd className="text-lg font-semibold tabular-nums">
                            {orders.data?.counts[count].toLocaleString(
                                "vi-VN",
                            ) ?? "–"}
                        </dd>
                    </div>
                ))}
            </dl>

            <section
                className="min-w-0 rounded-lg border bg-card"
                aria-label="Danh sách đơn hàng"
            >
                <nav
                    aria-label="Trạng thái đơn hàng"
                    className="flex gap-1 overflow-x-auto border-b px-3 py-2 sm:flex-wrap"
                >
                    {stages.map(({ value, text, count }) => (
                        <button
                            type="button"
                            key={count}
                            aria-pressed={stage === value}
                            onClick={() => replaceFilter("stage", value)}
                            className={cn(
                                "min-h-10 shrink-0 whitespace-nowrap rounded-md px-2.5 text-sm hover:bg-muted",
                                stage === value
                                    ? "bg-primary/10 font-semibold text-primary"
                                    : "text-muted-foreground",
                            )}
                        >
                            {text}{" "}
                            {orders.data && (
                                <span className="ml-1 tabular-nums">
                                    {orders.data.counts[count]}
                                </span>
                            )}
                        </button>
                    ))}
                </nav>

                <div className="grid gap-3 border-b p-3 sm:p-4">
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="relative min-w-0 flex-[1_1_16rem]">
                            <Search
                                size={16}
                                aria-hidden
                                className="absolute left-3 top-3.5 text-muted-foreground"
                            />
                            <span className="sr-only">
                                Tìm theo mã đơn, khách hàng, số điện thoại hoặc
                                bàn
                            </span>
                            <input
                                className={control}
                                style={{ paddingInlineStart: "2.25rem" }}
                                type="search"
                                maxLength={150}
                                value={queryText}
                                placeholder="Tìm mã đơn, khách hàng, số điện thoại hoặc bàn"
                                onChange={(event) =>
                                    setSearch({
                                        source: q,
                                        value: event.target.value,
                                    })
                                }
                            />
                        </label>
                        <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            disabled={orders.isFetching || invalidRange}
                            onClick={() => void orders.refetch()}
                            aria-label="Làm mới dữ liệu"
                            title="Làm mới dữ liệu"
                        >
                            <RefreshCw size={16} />
                        </Button>
                        {hasFilters && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="min-h-11"
                                onClick={() => {
                                    setSearch({ source: "", value: "" });
                                    setStaffSearch({ source: "", value: "" });
                                    window.history.replaceState(
                                        null,
                                        "",
                                        "/orders",
                                    );
                                }}
                            >
                                Xóa bộ lọc
                            </Button>
                        )}
                    </div>
                    <details className="text-sm">
                        <summary className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 font-medium hover:bg-muted">
                            <SlidersHorizontal size={16} aria-hidden /> Bộ lọc
                            và sắp xếp
                        </summary>
                        <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Filter
                                name="type"
                                label="Loại đơn"
                                value={params.get("type") ?? ""}
                                options={{
                                    "": "Tất cả",
                                    TAI_BAN: "Tại bàn",
                                    MANG_DI: "Mang về",
                                }}
                            />
                            <Filter
                                name="payment"
                                label="Thanh toán"
                                value={params.get("payment") ?? ""}
                                options={{ "": "Tất cả", ...paymentLabels }}
                            />
                            <Filter
                                name="sort"
                                label="Sắp xếp"
                                value={params.get("sort") ?? ""}
                                options={{
                                    "": "Mới nhất",
                                    oldest: "Cũ nhất",
                                    "total-desc": "Tổng tiền giảm dần",
                                    "total-asc": "Tổng tiền tăng dần",
                                }}
                            />
                            <label className="grid gap-1.5">
                                Nhân viên tạo đơn
                                <input
                                    className={control}
                                    value={staffText}
                                    maxLength={150}
                                    onChange={(event) =>
                                        setStaffSearch({
                                            source: staff,
                                            value: event.target.value,
                                        })
                                    }
                                />
                            </label>
                            <label className="grid gap-1.5">
                                Từ ngày
                                <input
                                    type="date"
                                    className={control}
                                    value={from}
                                    max={to || undefined}
                                    onChange={(event) =>
                                        replaceFilter(
                                            "from",
                                            event.target.value,
                                        )
                                    }
                                />
                            </label>
                            <label className="grid gap-1.5">
                                Đến ngày
                                <input
                                    type="date"
                                    className={control}
                                    value={to}
                                    min={from || undefined}
                                    onChange={(event) =>
                                        replaceFilter("to", event.target.value)
                                    }
                                />
                            </label>
                        </div>
                    </details>
                </div>
                {invalidRange ? (
                    <p className="p-5 text-sm text-destructive" role="alert">
                        Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.
                    </p>
                ) : orders.isPending ? (
                    <div
                        className="grid gap-3 p-4"
                        role="status"
                        aria-label="Đang tải đơn hàng"
                    >
                        {[1, 2, 3, 4].map((id) => (
                            <div
                                key={id}
                                className="h-11 animate-pulse rounded-md bg-muted"
                            />
                        ))}
                    </div>
                ) : orders.isError ? (
                    <div
                        className="flex flex-wrap items-center gap-3 p-5"
                        role="alert"
                    >
                        <p className="text-sm text-destructive">
                            Không tải được danh sách đơn hàng.
                        </p>
                        <Button
                            variant="outline"
                            onClick={() => void orders.refetch()}
                        >
                            Thử lại
                        </Button>
                    </div>
                ) : orders.data.items.length === 0 ? (
                    <p className="px-4 py-12 text-center text-sm text-muted-foreground">
                        Không có đơn phù hợp.
                    </p>
                ) : (
                    <OrderRows
                        rows={orders.data.items}
                        canPay={can("billing.payments.collect")}
                        canConfirm={can("sales.batches.confirm")}
                    />
                )}
                {!invalidRange && (total > 0 || page > 0) && (
                    <footer className="flex flex-wrap items-center justify-between gap-2 border-t p-3 text-sm text-muted-foreground sm:px-4">
                        <p aria-live="polite">
                            {total > page * pageSize
                                ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} / `
                                : ""}
                            {total.toLocaleString("vi-VN")} đơn
                        </p>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                className="min-h-10"
                                disabled={page === 0}
                                onClick={() =>
                                    replaceFilter(
                                        "page",
                                        page === 1 ? "" : String(page - 1),
                                    )
                                }
                            >
                                <ChevronLeft size={16} /> Trước
                            </Button>
                            <Button
                                variant="outline"
                                className="min-h-10"
                                disabled={(page + 1) * pageSize >= total}
                                onClick={() =>
                                    replaceFilter("page", String(page + 1))
                                }
                            >
                                Sau <ChevronRight size={16} />
                            </Button>
                        </div>
                    </footer>
                )}
            </section>
        </div>
    );
}

function Filter({
    name,
    label,
    value,
    options,
}: {
    name: string;
    label: string;
    value: string;
    options: Record<string, string>;
}) {
    return (
        <label className="grid gap-1.5">
            {label}
            <select
                className={control}
                value={value}
                onChange={(event) => replaceFilter(name, event.target.value)}
            >
                {Object.entries(options).map(([key, text]) => (
                    <option key={key} value={key}>
                        {text}
                    </option>
                ))}
            </select>
        </label>
    );
}

function OrderRows({
    rows,
    canPay,
    canConfirm,
}: {
    rows: OrderRow[];
    canPay: boolean;
    canConfirm: boolean;
}) {
    return (
        <>
            <table className="hidden w-full table-fixed text-sm lg:table">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                    <tr>
                        <th scope="col" className="w-[12%] px-3 py-3">
                            Mã đơn
                        </th>
                        <th scope="col" className="w-[12%] px-2 py-3">
                            Thời gian
                        </th>
                        <th scope="col" className="w-[19%] px-2 py-3">
                            Bàn / khách
                        </th>
                        <th scope="col" className="w-[10%] px-2 py-3">
                            Nhân viên
                        </th>
                        <th
                            scope="col"
                            className="w-[7%] px-2 py-3"
                            style={{ textAlign: "right" }}
                        >
                            Số phần
                        </th>
                        <th
                            scope="col"
                            className="w-[14%] px-2 py-3"
                            style={{ textAlign: "right" }}
                        >
                            Tổng tiền
                        </th>
                        <th scope="col" className="w-[16%] px-2 py-3">
                            Trạng thái
                        </th>
                        <th scope="col" className="px-3 py-3 text-right">
                            Thao tác
                        </th>
                    </tr>
                </thead>
                <tbody className="divide-y">
                    {rows.map((row) => (
                        <tr
                            key={row.id}
                            className="align-middle hover:bg-muted/30"
                        >
                            <td className="break-words px-3 py-3">
                                <OrderLink row={row} />
                            </td>
                            <td className="px-2 py-3 text-xs tabular-nums">
                                {dateTime.format(new Date(row.createdAt))}
                            </td>
                            <td className="break-words px-2 py-3">
                                <Destination row={row} />
                            </td>
                            <td className="px-2 py-3 text-muted-foreground">
                                <p
                                    className="truncate"
                                    title={row.staff ?? undefined}
                                >
                                    {row.staff ?? "–"}
                                </p>
                            </td>
                            <td className="px-2 py-3 text-right tabular-nums">
                                {row.itemCount}
                            </td>
                            <td className="px-2 py-3 text-right">
                                <Amount row={row} />
                            </td>
                            <td className="px-2 py-3">
                                <State row={row} />
                            </td>
                            <td className="px-3 py-3 text-right">
                                <OrderAction
                                    row={row}
                                    canPay={canPay}
                                    canConfirm={canConfirm}
                                />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <ul className="divide-y lg:hidden">
                {rows.map((row) => (
                    <li
                        key={row.id}
                        className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2 p-4 text-sm"
                    >
                        <div className="min-w-0 break-words">
                            <OrderLink row={row} />
                            <p className="mt-1 text-xs text-muted-foreground">
                                {dateTime.format(new Date(row.createdAt))}
                            </p>
                        </div>
                        <div className="text-right">
                            <Amount row={row} />
                            <p className="text-xs text-muted-foreground">
                                {row.itemCount} phần
                            </p>
                        </div>
                        <div className="break-words">
                            <Destination row={row} />
                            {row.staff && (
                                <p className="text-xs text-muted-foreground">
                                    {row.staff}
                                </p>
                            )}
                        </div>
                        <div className="justify-self-end text-right">
                            <State row={row} />
                        </div>
                        <div className="col-span-2 justify-self-end">
                            <OrderAction
                                row={row}
                                canPay={canPay}
                                canConfirm={canConfirm}
                            />
                        </div>
                    </li>
                ))}
            </ul>
        </>
    );
}
function OrderLink({ row }: { row: OrderRow }) {
    return (
        <Link
            className="font-semibold text-primary underline-offset-4 hover:underline"
            href={`/orders/view?orderId=${row.id}`}
        >
            {row.code}
        </Link>
    );
}
function Destination({ row }: { row: OrderRow }) {
    return (
        <>
            <p>{row.tableLabel ?? row.customerName ?? "Mang về"}</p>
            <p className="text-xs text-muted-foreground">
                {row.tableLabel && row.customerName
                    ? row.customerName
                    : row.type === "TAI_BAN"
                      ? "Tại bàn"
                      : row.customerName
                        ? "Mang về"
                        : ""}
            </p>
        </>
    );
}
function Amount({ row }: { row: OrderRow }) {
    return (
        <>
            <p className="break-words font-medium tabular-nums">
                {currency.format(row.total)}
            </p>
            {row.isEstimate && (
                <p className="text-xs text-muted-foreground">Tạm tính</p>
            )}
        </>
    );
}
function State({ row }: { row: OrderRow }) {
    return (
        <>
            <p
                className={cn(
                    "text-sm font-medium",
                    row.stage === "CANCELLED" && "text-destructive",
                    row.stage === "COMPLETED" &&
                        "text-emerald-700 dark:text-emerald-400",
                )}
            >
                {row.readyToClose
                    ? "Chờ đóng đơn"
                    : stages.find((stage) => stage.value === row.stage)?.text}
            </p>
            <p className="text-xs text-muted-foreground">
                {paymentLabels[row.payment]}
            </p>
        </>
    );
}
function OrderAction({
    row,
    canPay,
    canConfirm,
}: {
    row: OrderRow;
    canPay: boolean;
    canConfirm: boolean;
}) {
    if (row.stage === "COMPLETED" || row.stage === "CANCELLED") {
        return (
            <Link
                aria-label={`Xem đơn ${row.code}`}
                className="text-primary hover:underline"
                href={`/orders/view?orderId=${row.id}`}
            >
                Xem đơn
            </Link>
        );
    }
    const pay = canPay && row.stage === "CHECKOUT";
    const confirm = canConfirm && row.stage === "PENDING";
    const tab = confirm ? "confirm" : pay ? "pay" : "order";
    return (
        <Link
            className="font-medium text-primary hover:underline"
            href={`/orders?orderId=${row.id}&tab=${tab}`}
        >
            {confirm ? "Xác nhận" : pay ? "Thu tiền" : "Xử lý"}
        </Link>
    );
}
