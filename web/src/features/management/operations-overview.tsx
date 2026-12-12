"use client";

import Link from "next/link";
import {
    ArrowRight,
    CalendarDays,
    RefreshCw,
    UtensilsCrossed,
    BarChart2,
    Users,
    Package,
    ReceiptText,
    Armchair,
    ChefHat,
    UserRound,
} from "lucide-react";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import { canAccess, homeForPermissions } from "@/lib/auth/route-permissions";
import { displayDate } from "@/lib/vietnam-date";
import {
    describeBlocker,
    localBusinessDate,
    type BusinessDay,
    type CloseChecklist,
} from "@/features/sales-day/api";
import { blockerDestination } from "@/features/sales-day/blocker-destination";
import { ReadState, useRead } from "./api";
import { CurrentDayKpis } from "@/features/reporting/current-day-kpis";
import type { LiveOrder } from "@/features/orders/live-api";

export function OperationsOverview() {
    const { can } = usePermissions();
    return can("salesday.manage") ? <ManagerOverview /> : <StaffOverview />;
}

function StaffOverview() {
    const { can } = usePermissions();
    const destinations = [
        { href: "/tables", label: "Bàn", icon: Armchair },
        { href: "/orders", label: "Đơn hàng", icon: ReceiptText },
        { href: "/kitchen", label: "Bếp và Bar", icon: ChefHat },
        { href: "/menu", label: "Thực đơn", icon: UtensilsCrossed },
        { href: "/inventory", label: "Kho", icon: Package },
        { href: "/staff", label: "Tài khoản", icon: Users },
        { href: "/profile", label: "Hồ sơ", icon: UserRound },
    ].filter(({ href }) => canAccess(href, can));
    const home = homeForPermissions(
        (permission) => permission !== "reporting.read" && can(permission),
    );
    const primary = destinations.find(({ href }) => href === home);

    return (
        <div className="redesign-page">
            <header>
                <h1 className="text-2xl font-semibold">Không gian làm việc</h1>
            </header>
            <CurrentDayKpis />
            {primary && (
                <section
                    className="workspace-panel"
                    aria-labelledby="staff-work-title"
                >
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <h2 id="staff-work-title" className="font-semibold">
                                Công việc của tôi
                            </h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {primary.label}
                            </p>
                        </div>
                        <Link
                            href={primary.href}
                            className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
                        >
                            Mở công việc của tôi{" "}
                            <ArrowRight aria-hidden="true" size={18} />
                        </Link>
                    </div>
                </section>
            )}
            <nav
                className="workspace-panel"
                aria-labelledby="staff-shortcuts-title"
            >
                <h2 id="staff-shortcuts-title" className="font-semibold">
                    Truy cập nhanh
                </h2>
                <div className="quick-action-grid">
                    {destinations.map(({ href, label, icon: Icon }) => (
                        <Link className="quick-action" href={href} key={href}>
                            <Icon aria-hidden="true" size={23} />
                            {label}
                            <ArrowRight aria-hidden="true" size={14} />
                        </Link>
                    ))}
                </div>
            </nav>
        </div>
    );
}

function ManagerOverview() {
    const { can } = usePermissions();
    const day = useRead<BusinessDay | null>("/api/salesday/current");
    return (
        <div className="overview-workspace redesign-page">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold">
                        Tổng quan vận hành
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Ngày lịch {displayDate(localBusinessDate())}
                    </p>
                </div>
                <Link
                    href="/sales-day"
                    className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-white"
                >
                    <CalendarDays aria-hidden="true" size={16} />
                    Ngày bán
                </Link>
            </header>
            <div className="overview-layout">
                <div className="overview-main">
                    <CurrentDayKpis />
                    <ReadState {...day} />
                    {day.data === null && (
                        <div className="day-empty">
                            <CalendarDays aria-hidden="true" size={32} />
                            <h2 className="text-xl font-semibold">
                                Sẵn sàng cho ngày bán mới
                            </h2>
                            <p className="text-muted-foreground">
                                Mở ngày bán để bắt đầu nhận đơn và theo dõi vận
                                hành.
                            </p>
                            <p className="text-sm">
                                Chưa có ngày bán đang mở.{" "}
                                <Link
                                    className="text-primary underline"
                                    href="/sales-day"
                                >
                                    Mở ngày bán
                                </Link>
                            </p>
                        </div>
                    )}
                    {can("sales.orders.manage") && <OpenOrdersSummary />}
                </div>
                <div className="overview-side">
                    {day.data && (
                        <>
                            <section
                                className="overview-day"
                                aria-label="Trạng thái ngày bán"
                            >
                                <CalendarDays aria-hidden="true" size={22} />
                                <h2 className="font-semibold">
                                    {day.data.status === "CHO_CHOT"
                                        ? "Đang chờ chốt"
                                        : "Đang bán"}
                                </h2>
                                <p className="text-sm">
                                    Ngày nghiệp vụ{" "}
                                    <strong>
                                        {displayDate(day.data.businessDate)}
                                    </strong>
                                    {day.data.businessDate !==
                                        localBusinessDate() && (
                                        <span className="block">
                                            Khác ngày lịch hiện tại
                                        </span>
                                    )}
                                </p>
                                <Link
                                    href="/sales-day"
                                    className="min-h-11 rounded-lg px-3 py-2 text-center text-sm font-semibold"
                                >
                                    Xem ngày bán
                                </Link>
                            </section>
                            <DayWork
                                key={day.data.id + day.data.status}
                                day={day.data}
                            />
                        </>
                    )}
                    <section className="quick-actions">
                        <h2 className="text-sm font-semibold">
                            Truy cập nhanh
                        </h2>
                        <div className="quick-action-grid">
                            {[
                                {
                                    href: "/menu",
                                    label: "Thực đơn",
                                    icon: UtensilsCrossed,
                                },
                                {
                                    href: "/reports",
                                    label: "Báo cáo kinh doanh",
                                    icon: BarChart2,
                                },
                                {
                                    href: "/staff",
                                    label: "Tài khoản nhân viên",
                                    icon: Users,
                                },
                                {
                                    href: "/inventory",
                                    label: "Kho",
                                    icon: Package,
                                },
                            ]
                                .filter(({ href }) => canAccess(href, can))
                                .map(({ href, label, icon: Icon }) => (
                                    <Link
                                        key={href}
                                        href={href}
                                        className="quick-action"
                                    >
                                        <Icon size={23} aria-hidden="true" />
                                        {label}
                                        <ArrowRight
                                            aria-hidden="true"
                                            size={14}
                                        />
                                    </Link>
                                ))}
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}

function DayWork({ day }: { day: BusinessDay }) {
    const { can } = usePermissions();
    const result = useRead<CloseChecklist>(
        `/api/salesday/${day.id}/close-checklist`,
    );
    const data = result.data?.status === day.status ? result.data : undefined;
    const metrics = [
        ["salesday.open_orders", "Đơn chưa đóng"],
        ["salesday.pending_batches", "Đợt chưa hoàn tất"],
        ["salesday.open_sessions", "Phiên bàn đang mở"],
        ["salesday.pending_fulfillment", "Phần chưa phục vụ"],
    ];
    return (
        <section
            className="workspace-panel space-y-5"
            aria-labelledby="day-work-title"
        >
            <header className="flex items-center justify-between gap-3">
                <h2 id="day-work-title" className="text-lg font-semibold">
                    Việc cần xử lý
                </h2>
                <Button
                    variant="outline"
                    size="icon"
                    aria-label="Cập nhật tổng quan"
                    title="Cập nhật tổng quan"
                    onClick={result.reload}
                >
                    <RefreshCw aria-hidden="true" size={16} />
                </Button>
            </header>
            <ReadState {...result} />
            {result.data && !data && (
                <p role="status">
                    Ngày bán vừa thay đổi.{" "}
                    <Link className="underline" href="/sales-day">
                        Mở trạng thái mới
                    </Link>
                </p>
            )}
            {data && (
                <>
                    <dl className="grid grid-cols-2 gap-4 border-y py-5 lg:grid-cols-4">
                        {metrics.map(([code, label]) => (
                            <div key={code}>
                                <dt className="text-sm text-muted-foreground">
                                    {label}
                                </dt>
                                <dd className="mt-2 text-2xl font-semibold tabular-nums">
                                    {data.blockers.find(
                                        (item) => item.code === code,
                                    )?.count ?? 0}
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <ul className="divide-y">
                        {data.blockers.map((item) => {
                            const destination = blockerDestination(item.code);
                            return (
                                <li
                                    key={item.code}
                                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                                >
                                    <span className="text-sm font-medium">
                                        {describeBlocker(
                                            item.code,
                                            Number(item.count),
                                        )}
                                    </span>
                                    {destination &&
                                        canAccess(destination.href, can) && (
                                            <Link
                                                href={destination.href}
                                                className="blocker-link"
                                            >
                                                {destination.label}
                                                <ArrowRight
                                                    aria-hidden="true"
                                                    size={16}
                                                />
                                            </Link>
                                        )}
                                </li>
                            );
                        })}
                    </ul>
                    {data.blockers.length === 0 && (
                        <p className="text-success">
                            Không còn điều kiện chặn trong lần đối chiếu này.
                        </p>
                    )}
                </>
            )}
        </section>
    );
}

function OpenOrdersSummary() {
    const orders = useRead<{ items: LiveOrder[]; total: number }>(
        "/api/sales/orders/?page=0&pageSize=5",
    );
    return (
        <section className="workspace-panel">
            <div className="panel-heading">
                <h2>Đơn đang phục vụ</h2>
                <Link href="/orders/view">
                    Xem tất cả <ArrowRight size={15} />
                </Link>
            </div>
            <ReadState {...orders} />
            {orders.data &&
                (orders.data.items.length ? (
                    <div className="table-scroll">
                        <table>
                            <thead>
                                <tr>
                                    <th>Mã đơn</th>
                                    <th>Bàn / khách hàng</th>
                                    <th>Loại đơn</th>
                                    <th>Đợt món</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {orders.data.items.map((order) => (
                                    <tr key={order.id}>
                                        <td>
                                            <strong>{order.code}</strong>
                                        </td>
                                        <td>
                                            {order.tableLabel ??
                                                order.customerName ??
                                                "Mang về"}
                                        </td>
                                        <td>
                                            {order.type === "MANG_DI"
                                                ? "Mang về"
                                                : "Tại bàn"}
                                        </td>
                                        <td>{order.batches.length}</td>
                                        <td>
                                            <Link
                                                href={
                                                    "/orders/view?orderId=" +
                                                    order.id
                                                }
                                            >
                                                Xem đơn <ArrowRight size={14} />
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="empty-workspace">
                        <ReceiptText size={32} />
                        <h3>Chưa có đơn đang phục vụ</h3>
                        <p>
                            Đơn mới sẽ xuất hiện tại đây khi bắt đầu nhận món.
                        </p>
                        <Link href="/orders">
                            Tạo đơn hàng <ArrowRight size={15} />
                        </Link>
                    </div>
                ))}
        </section>
    );
}
