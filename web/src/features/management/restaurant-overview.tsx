"use client";

import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    Armchair,
    ArrowRight,
    CalendarDays,
    RefreshCw,
    ShoppingBag,
    Wallet,
    type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import { AnimatedValue } from "@/components/workspace-motion";
import { LiveQueryScope, liveInterval } from "@/lib/realtime/live-query";
import { readOperation } from "@/features/operations/operation-request";
import { localBusinessDate, type BusinessDay } from "@/features/sales-day/api";
import { displayDate } from "@/lib/vietnam-date";
import type { components } from "@/lib/api/generated";
import {
    readTableStatus,
    tableLink,
    tableStatusLabels,
    type TableStatus,
} from "@/features/seating/seating";
import {
    currency,
    revenueScale,
    revenueWeek,
    weekDates,
    type RevenueDay,
} from "./overview-model";
import s from "./overview.module.css";

type Kpis = components["schemas"]["CurrentDayKpis"];
type Report = components["schemas"]["BusinessReport"];
type Board = components["schemas"]["BoardAreaDto"][];
type Directory = components["schemas"]["OrderDirectoryPage"];
type Props = {
    day: BusinessDay | null | undefined;
    reloadDay: () => void;
    children: ReactNode;
};
const number = new Intl.NumberFormat("vi-VN");

export function RestaurantOverview(props: Props) {
    const { user } = useAuth();
    return (
        <LiveQueryScope key={user?.id}>
            <OverviewContent {...props} />
        </LiveQueryScope>
    );
}

function OverviewContent({ day, reloadDay, children }: Props) {
    const { user } = useAuth();
    const { can } = usePermissions();
    const canReport = Boolean(
        user?.roles.includes("Manager") && can("reporting.read"),
    );
    const canSeat = can("seating.sessions.manage");
    const canOrder = can("sales.orders.manage");
    const today = localBusinessDate();
    const anchor = day?.businessDate ?? today;
    const dates = weekDates(anchor);
    const queryOptions = {
        refetchInterval: 30_000,
        refetchOnWindowFocus: true,
        retry: false as const,
    };
    const live = useQuery({
        ...queryOptions,
        queryKey: ["overview", "current", user?.id],
        enabled: canReport,
        queryFn: ({ signal }) =>
            readOperation<Kpis | null>("/api/reporting/current", signal),
    });
    const history = useQuery({
        ...queryOptions,
        queryKey: ["overview", "week", user?.id, dates[0]],
        enabled: canReport,
        queryFn: ({ signal }) =>
            readOperation<Report>(
                `/api/reporting/range?from=${dates[0]}&to=${dates[6]}`,
                signal,
            ),
    });
    const board = useQuery({
        ...queryOptions,
        refetchInterval: liveInterval,
        queryKey: ["overview", "tables", user?.id],
        enabled: canSeat,
        queryFn: async ({ signal }) => {
            const areas = await readOperation<Board>(
                "/api/seating/board",
                signal,
            );
            for (const area of areas) {
                for (const table of area.tables)
                    readTableStatus(table.status, table.session);
            }
            return areas;
        },
    });
    const orders = useQuery({
        ...queryOptions,
        queryKey: ["overview", "orders", user?.id, anchor],
        enabled: canOrder,
        queryFn: ({ signal }) =>
            readOperation<Directory>(
                `/api/sales/orders/directory?from=${anchor}&to=${anchor}&page=0&pageSize=1`,
                signal,
            ),
    });
    const current =
        canReport && !live.isError && live.data?.businessDate === anchor
            ? live.data
            : null;
    const tables =
        !canSeat || board.isError
            ? undefined
            : board.data?.flatMap((area) =>
                  area.tables.map((table) => ({
                      ...table,
                      areaName: area.name,
                      state: readTableStatus(table.status, table.session),
                  })),
              );
    const counts = { unused: 0, free: 0, occupied: 0 };
    for (const table of tables ?? []) counts[table.state]++;
    const occupied = counts.occupied;
    const occupancy = tables?.length
        ? Math.round((occupied! / tables.length) * 100)
        : 0;
    const days = revenueWeek(
        anchor,
        !canReport || history.isError ? [] : (history.data?.days ?? []),
        current,
    );
    const fetching =
        (canSeat && board.isPending) ||
        [live, history, orders].some((query) => query.isFetching);
    function refresh() {
        reloadDay();
        if (canReport) {
            void live.refetch();
            void history.refetch();
        }
        if (canSeat) void board.refetch();
        if (canOrder) void orders.refetch();
    }
    const issue =
        (canReport && (live.isError || history.isError)) ||
        (canSeat && board.isError) ||
        (canOrder && orders.isError);
    const revenueNote = !canReport
        ? "Không có quyền xem"
        : live.isError
          ? "Cần tải lại dữ liệu"
          : live.isPending
            ? "Đang tải…"
            : current
              ? "Doanh thu thuần · Tạm tính"
              : "Chưa mở ngày bán";
    return (
        <div className={s.overview}>
            <header className={s.heading}>
                <div>
                    <h1>Tổng quan nhà hàng</h1>
                    <p>
                        Hoạt động kinh doanh{" "}
                        {anchor === today
                            ? "hôm nay"
                            : `ngày ${displayDate(anchor)}`}
                    </p>
                </div>
                <div className={s.actions}>
                    <Button
                        variant="outline"
                        size="icon"
                        title="Làm mới tổng quan"
                        aria-label="Làm mới tổng quan"
                        disabled={fetching}
                        onClick={refresh}
                    >
                        <RefreshCw
                            aria-hidden="true"
                            size={17}
                            className={fetching ? s.spinning : undefined}
                        />
                    </Button>
                    {can("salesday.manage") && (
                        <Button asChild variant="outline">
                            <Link href="/sales-day">
                                <CalendarDays aria-hidden="true" size={16} />
                                <span>Ngày bán</span>
                            </Link>
                        </Button>
                    )}
                </div>
            </header>
            {day && anchor !== today && (
                <p className={s.notice}>
                    Ngày bán {displayDate(anchor)} đang mở, khác ngày lịch hiện
                    tại.
                </p>
            )}
            {issue && (
                <div role="alert" className={s.notice}>
                    Một số dữ liệu chưa cập nhật được. Hãy làm mới để thử lại.
                </div>
            )}
            <dl className={s.metrics} aria-label="Thống kê nhà hàng">
                <Metric
                    label="Doanh thu"
                    numeric={current ? Number(current.netRevenue) : null}
                    value={
                        current
                            ? currency.format(Number(current.netRevenue))
                            : "—"
                    }
                    note={revenueNote}
                    icon={Wallet}
                />
                <Metric
                    label="Đơn hàng"
                    value={
                        canOrder && !orders.isError && orders.data
                            ? number.format(Number(orders.data.filteredCount))
                            : "—"
                    }
                    note={
                        !canOrder
                            ? "Không có quyền xem"
                            : orders.isError
                              ? "Cần tải lại dữ liệu"
                              : `Đơn tạo ngày ${displayDate(anchor)}`
                    }
                    icon={ShoppingBag}
                />
                <Metric
                    label="Bàn đang sử dụng"
                    value={tables ? `${occupied}/${tables.length}` : "—"}
                    note={
                        !canSeat
                            ? "Không có quyền xem"
                            : board.isError
                              ? "Cần tải lại dữ liệu"
                              : tables
                                ? `${occupancy}% công suất`
                                : "Đang tải…"
                    }
                    icon={Armchair}
                />
                <Metric
                    label="Thực thu ròng"
                    numeric={current ? Number(current.netCollected) : null}
                    value={
                        current
                            ? currency.format(Number(current.netCollected))
                            : "—"
                    }
                    note={current ? "Thu thành công trừ hoàn" : revenueNote}
                    icon={Wallet}
                />
            </dl>
            <div className={s.visuals} data-reveal-group>
                <RevenueChart
                    days={days}
                    loading={canReport && (history.isPending || live.isPending)}
                    denied={!canReport}
                    failed={history.isError}
                />
                <section
                    className={s.tables}
                    aria-labelledby="overview-tables-title"
                >
                    <header className={s.sectionHeading}>
                        <h2 id="overview-tables-title">Tình trạng bàn ăn</h2>
                        {canSeat && (
                            <Link href="/tables">
                                Xem tất cả{" "}
                                <ArrowRight aria-hidden="true" size={14} />
                            </Link>
                        )}
                    </header>
                    {!canSeat ? (
                        <p className={s.empty}>
                            Bạn chưa có quyền xem tình trạng bàn.
                        </p>
                    ) : board.isPending ? (
                        <p role="status" className={s.empty}>
                            Đang tải sơ đồ bàn…
                        </p>
                    ) : board.isError ? (
                        <p className={s.empty}>
                            Không thể tải tình trạng bàn. Hãy làm mới để thử
                            lại.
                        </p>
                    ) : tables?.length ? (
                        <>
                            <div
                                className="occupancy-summary"
                                data-reveal-group
                            >
                                <div
                                    className="occupancy-ring"
                                    style={
                                        {
                                            "--occupancy-target": occupancy,
                                        } as CSSProperties
                                    }
                                    role="img"
                                    aria-label={`${occupied} trên ${tables.length} bàn đang sử dụng, ${occupancy}%`}
                                >
                                    <strong aria-hidden="true">
                                        {occupancy}%
                                    </strong>
                                </div>
                                <div>
                                    <strong>{occupied} bàn đang sử dụng</strong>
                                    <p>
                                        {counts.free} đang trống ·{" "}
                                        {counts.unused} chưa sử dụng
                                    </p>
                                </div>
                            </div>
                            <div className={s.legend}>
                                {(Object.keys(counts) as TableStatus[]).map(
                                    (state) => (
                                        <span key={state}>
                                            <i className={s[`${state}Dot`]} />
                                            {tableStatusLabels[state]}
                                        </span>
                                    ),
                                )}
                            </div>
                            <div className={s.tableGrid}>
                                {tables.slice(0, 12).map((table) => (
                                    <Link
                                        key={String(table.id)}
                                        href={tableLink(table.id)}
                                        className={`${s.table} ${s[table.state]}`}
                                        aria-label={`${table.name}, ${table.areaName}, ${tableStatusLabels[table.state]}`}
                                    >
                                        <Armchair
                                            aria-hidden="true"
                                            size={21}
                                        />
                                        <strong>{table.name}</strong>
                                        <span>{table.areaName}</span>
                                        <span>
                                            {tableStatusLabels[table.state]}
                                        </span>
                                    </Link>
                                ))}
                            </div>
                            <p className={s.tableCount}>
                                {counts.unused} chưa sử dụng · {counts.free}{" "}
                                đang trống · {occupied} đang sử dụng
                            </p>
                        </>
                    ) : (
                        <p className={s.empty}>
                            Chưa có bàn ăn.{" "}
                            <Link href="/tables">Quản lý bàn</Link>
                        </p>
                    )}
                </section>
            </div>
            {current && (
                <details className={s.disclosure}>
                    <summary>Chi tiết doanh thu và thực thu</summary>
                    <dl className={s.finance}>
                        {[
                            ["Tiền đã thu", current.receipts],
                            ["Tiền đã hoàn", current.refunds],
                            ["Thực thu sau hoàn", current.netCollected],
                            ["Miễn thu", current.waivers],
                        ].map(([label, value]) => (
                            <div key={label}>
                                <dt>{label}</dt>
                                <dd>{currency.format(Number(value))}</dd>
                            </div>
                        ))}
                    </dl>
                    <p>
                        Doanh thu thuần là tiền món cộng điều chỉnh, trừ miễn
                        thu. Thực thu là tiền thu thành công trừ tiền hoàn thành
                        công, chưa trừ chi mua từ két.
                    </p>
                </details>
            )}
            <div className={`${s.operations} manager-operations`}>
                {children}
            </div>
        </div>
    );
}

function Metric({
    label,
    value,
    note,
    icon: Icon,
    numeric = null,
}: {
    label: string;
    value: string;
    note: string;
    icon: LucideIcon;
    numeric?: number | null;
}) {
    return (
        <div className={s.metric}>
            <dt>
                <span>{label}</span>
                <Icon aria-hidden="true" size={17} />
            </dt>
            <dd>
                <AnimatedValue
                    value={numeric}
                    display={value}
                    format={currency.format}
                />
            </dd>
            <p>{note}</p>
        </div>
    );
}

function RevenueChart({
    days,
    loading,
    denied,
    failed,
}: {
    days: RevenueDay[];
    loading: boolean;
    denied: boolean;
    failed: boolean;
}) {
    const [selectedDate, selectDate] = useState<string | null>(null);
    const selected =
        days.find((day) => day.date === selectedDate) ??
        [...days].reverse().find((day) => day.revenue !== null);
    const scale = revenueScale(days);
    const hasData = days.some((day) => day.revenue !== null);
    const message = denied
        ? "Bạn chưa có quyền xem doanh thu."
        : loading
          ? "Đang tải doanh thu…"
          : failed && !hasData
            ? "Không thể tải doanh thu tuần. Hãy làm mới để thử lại."
            : !hasData
              ? "Chưa có dữ liệu doanh thu trong tuần này."
              : null;
    return (
        <section className={s.chart} aria-labelledby="overview-revenue-title">
            <header className={s.chartHeading}>
                <div>
                    <h2 id="overview-revenue-title">Doanh thu trong tuần</h2>
                    <p>
                        {displayDate(days[0].date)} –{" "}
                        {displayDate(days[6].date)}
                    </p>
                </div>
                <span className={s.unit}>VND</span>
            </header>
            <div className={s.chartReadout} aria-live="polite">
                {selected ? (
                    <>
                        <strong>
                            {selected.revenue === null
                                ? "—"
                                : currency.format(selected.revenue)}
                        </strong>
                        <span>
                            {selected.label} · {displayDate(selected.date)}
                            {selected.revenue === null
                                ? " · Chưa có dữ liệu"
                                : selected.provisional
                                  ? " · Tạm tính"
                                  : ""}
                        </span>
                    </>
                ) : (
                    <strong>—</strong>
                )}
            </div>
            <div
                className={s.plot}
                style={{ "--baseline": `${scale.baseline}%` } as CSSProperties}
            >
                <div className={s.gridLines} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                </div>
                {message ? (
                    <p
                        className={s.chartMessage}
                        role={loading ? "status" : undefined}
                    >
                        {message}
                    </p>
                ) : (
                    <>
                        <div className={s.zeroLine} aria-hidden="true" />
                        <div className={s.columns}>
                            {days.map((day, index) => {
                                const value = day.revenue;
                                const description =
                                    value === null
                                        ? "Chưa có dữ liệu"
                                        : currency.format(value) +
                                          (day.provisional ? ", tạm tính" : "");
                                return (
                                    <button
                                        key={day.date}
                                        type="button"
                                        className={s.column}
                                        aria-label={`${day.label}, ${displayDate(day.date)}: ${description}`}
                                        aria-pressed={
                                            selected?.date === day.date
                                        }
                                        title={`${displayDate(day.date)}: ${description}`}
                                        onFocus={() => selectDate(day.date)}
                                        onClick={() => selectDate(day.date)}
                                    >
                                        <span
                                            className={`${s.bar} ${value === null ? s.missingBar : value < 0 ? s.negativeBar : ""}`}
                                            aria-hidden="true"
                                            style={
                                                {
                                                    top: `${value === null ? scale.baseline : ((scale.high - Math.max(0, value)) / scale.range) * 100}%`,
                                                    height:
                                                        value === null
                                                            ? "0"
                                                            : `${(Math.abs(value) / scale.range) * 100}%`,
                                                    "--bar-delay": `${index * 35}ms`,
                                                } as CSSProperties
                                            }
                                        />
                                        {(value === null || value === 0) && (
                                            <span
                                                className={s.barMarker}
                                                style={{
                                                    top: `${scale.baseline}%`,
                                                }}
                                                aria-hidden="true"
                                            >
                                                {value === null ? "—" : "0"}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </>
                )}
            </div>
            <div className={s.dayLabels} aria-hidden="true">
                {days.map((day) => (
                    <span key={day.date}>{day.label}</span>
                ))}
            </div>
            <p className={s.chartFootnote}>
                Ngày chưa có dữ liệu được đánh dấu —.
            </p>
        </section>
    );
}
