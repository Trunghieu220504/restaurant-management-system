"use client";

import { useQuery } from "@tanstack/react-query";
import {
    ChartNoAxesCombined,
    CircleDollarSign,
    RotateCcw,
    Wallet,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { readOperation } from "@/features/operations/operation-request";
import { displayDate } from "@/lib/vietnam-date";
import type { components } from "@/lib/api/generated";

type Kpis = components["schemas"]["CurrentDayKpis"];
const money = (value: number | string) =>
    Number(value).toLocaleString("vi-VN") + " đ";

export function CurrentDayKpis() {
    const { user } = useAuth();
    const { can } = usePermissions();
    if (!user?.roles.includes("Manager") || !can("reporting.read")) return null;
    return (
        <LiveQueryScope key={user.id}>
            <KpiContent />
        </LiveQueryScope>
    );
}

function KpiContent() {
    const result = useQuery({
        queryKey: ["reporting", "current"],
        queryFn: ({ signal }) =>
            readOperation<Kpis | null>("/api/reporting/current", signal),
        refetchInterval: 30_000,
        refetchOnWindowFocus: true,
        retry: false,
    });
    const data = result.data;
    return (
        <section
            aria-labelledby="current-kpi-title"
            className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2
                        id="current-kpi-title"
                        className="text-lg font-semibold"
                    >
                        KPI ngày bán
                    </h2>
                    <p className="text-sm text-muted-foreground">
                        Tạm tính trong ngày đang bán · Tự cập nhật mỗi 30 giây
                    </p>
                </div>
                <Button
                    className="min-h-11"
                    variant="outline"
                    disabled={result.isFetching}
                    onClick={() => void result.refetch()}
                >
                    {result.isFetching ? "Đang cập nhật…" : "Cập nhật KPI"}
                </Button>
            </div>
            {result.isPending && (
                <p role="status">Đang tải doanh thu và thực thu…</p>
            )}
            {result.isError && (
                <p role="alert" className="text-destructive">
                    Không thể cập nhật KPI. Hãy thử lại; số liệu cũ đã được ẩn
                    để tránh nhầm lẫn.
                </p>
            )}
            {!result.isPending && !result.isError && !data && (
                <p>Chưa mở ngày bán. KPI sẽ xuất hiện khi quản lý mở ngày.</p>
            )}
            {!result.isError && data && (
                <>
                    <p className="text-sm">
                        Ngày bán {displayDate(data.businessDate)} ·{" "}
                        {data.status === "CHO_CHOT"
                            ? "Đang chờ chốt"
                            : "Đang bán"}
                    </p>
                    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {(
                            [
                                [
                                    "Doanh thu thuần",
                                    data.netRevenue,
                                    ChartNoAxesCombined,
                                ],
                                ["Tiền đã thu", data.receipts, Wallet],
                                ["Tiền đã hoàn", data.refunds, RotateCcw],
                                [
                                    "Thực thu sau hoàn",
                                    data.netCollected,
                                    CircleDollarSign,
                                ],
                            ] as const
                        ).map(([label, value, Icon]) => (
                            <div
                                key={label}
                                className="overview-kpi min-w-0 p-4"
                            >
                                <Icon
                                    aria-hidden="true"
                                    size={20}
                                    className="mb-2"
                                />
                                <dt className="text-sm text-muted-foreground">
                                    {label}
                                </dt>
                                <dd className="mt-2 break-words text-xl font-semibold tabular-nums">
                                    {money(value)}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <p className="text-sm text-muted-foreground">
                        Doanh thu = tiền món + điều chỉnh − miễn thu. Thực thu =
                        tiền thu thành công − tiền hoàn thành công; chưa trừ chi
                        mua từ két. Chuyển khoản chờ xác nhận chưa được tính.
                    </p>
                    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                        <div>
                            <dt className="inline">Điều chỉnh: </dt>
                            <dd className="inline tabular-nums">
                                {money(data.adjustments)}
                            </dd>
                        </div>
                        <div>
                            <dt className="inline">Miễn thu: </dt>
                            <dd className="inline tabular-nums">
                                {money(data.waivers)}
                            </dd>
                        </div>
                    </dl>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {data.methods.map((method) => (
                            <div
                                key={method.method}
                                className="rounded-lg border p-3 text-sm"
                            >
                                <h3 className="font-semibold">
                                    {method.method === "TIEN_MAT"
                                        ? "Tiền mặt"
                                        : method.method === "CHUYEN_KHOAN"
                                          ? "Chuyển khoản"
                                          : method.method}
                                </h3>
                                <p>
                                    Thu {money(method.receipts)} · Hoàn{" "}
                                    {money(method.refunds)} · Ròng{" "}
                                    {money(method.net)}
                                </p>
                            </div>
                        ))}
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Cập nhật lúc{" "}
                        {new Date(data.updatedAt).toLocaleTimeString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                        })}{" "}
                        (giờ Việt Nam). Số liệu chính thức được lưu khi chốt
                        ngày bán.
                    </p>
                </>
            )}
        </section>
    );
}
