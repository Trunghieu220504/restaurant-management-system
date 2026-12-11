"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Forbidden } from "@/components/forbidden";
import { Button } from "@/components/ui/button";
import { ValidatedInput } from "@/components/ui/validated-control";
import { ReadState, useRead } from "@/features/management/api";
import type { components } from "@/lib/api/generated";
import { vietnamDateTime } from "@/lib/vietnam-date";

type AuditPage = components["schemas"]["AuditLogPage"];
const actions: Record<string, string> = {
    "billing.cash.collected": "Thu tiền mặt",
    "billing.transfer.requested": "Tạo khoản chuyển khoản",
    "billing.transfer.confirmed": "Xác nhận chuyển khoản",
    "billing.transfer.cancelled": "Hủy chuyển khoản",
    "billing.waiver.approved": "Duyệt miễn thu",
    "billing.refund.requested": "Đề nghị hoàn tiền",
    "billing.refund.da_duyet": "Duyệt hoàn tiền",
    "billing.refund.tu_choi": "Từ chối hoàn tiền",
    "billing.refund.dang_chi": "Bắt đầu chi hoàn tiền",
    "billing.refund.cho_doi_soat": "Chờ đối soát hoàn tiền",
    "billing.refund.thanh_cong": "Xác nhận đã hoàn tiền",
    "billing.refund.huy": "Hủy hoàn tiền",
    "billing.obligation.adjusted": "Điều chỉnh khoản phải thu",
};
const entities: Record<string, string> = {
    ThanhToan: "Khoản thu",
    MienThu: "Miễn thu",
    HoanTien: "Hoàn tiền",
    DieuChinhNghiaVu: "Điều chỉnh",
};
const field = "min-h-11 w-full min-w-0 rounded-md border bg-background px-3";
const actorPattern =
    "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}";

function dayBoundary(date: string, nextDay = false) {
    const midnight = new Date(date + "T00:00:00+07:00");
    if (nextDay) midnight.setUTCDate(midnight.getUTCDate() + 1);
    return midnight.toISOString();
}

export default function BillingAuditPage() {
    const { user } = useAuth();
    return user?.roles.includes("Manager") ? (
        <BillingAudit key={user.id} />
    ) : (
        <Forbidden />
    );
}

function BillingAudit() {
    const [filters, setFilters] = useState("");
    const [page, setPage] = useState(1);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const params = new URLSearchParams(filters);
    params.set("sourceModule", "Billing");
    params.set("page", String(page));
    const result = useRead<AuditPage>("/api/audit/logs?" + params.toString());
    const data = result.data;
    const pages = Math.max(
        1,
        Math.ceil(Number(data?.total ?? 0) / Number(data?.pageSize ?? 20)),
    );

    function search(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const actor = String(fields.get("actor") ?? "");
        const next = new URLSearchParams();
        if (from) next.set("fromUtc", dayBoundary(from));
        if (to) next.set("toUtc", dayBoundary(to, true));
        if (actor) next.set("actorId", actor);
        if (page === 1 && next.toString() === filters) result.reload();
        setPage(1);
        setFilters(next.toString());
    }

    return (
        <div className="redesign-page min-w-0 space-y-5">
            <header className="workspace-heading">
                <h1>Nhật ký Billing</h1>
                <Link href="/more" className="underline">
                    Về mục Thêm
                </Link>
            </header>
            <form
                onSubmit={search}
                aria-labelledby="audit-filters-title"
                className="workspace-panel grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)_auto]"
            >
                <h2
                    id="audit-filters-title"
                    className="col-span-full font-semibold"
                >
                    Bộ lọc nhật ký
                </h2>
                <label className="grid gap-1 text-sm">
                    Từ ngày
                    <ValidatedInput
                        className={field}
                        type="date"
                        value={from}
                        max={to || "9999-12-30"}
                        min="0002-01-01"
                        onChange={(e) => setFrom(e.target.value)}
                    />
                </label>
                <label className="grid gap-1 text-sm">
                    Đến ngày
                    <ValidatedInput
                        className={field}
                        type="date"
                        value={to}
                        min={from || "0002-01-01"}
                        max="9999-12-30"
                        onChange={(e) => setTo(e.target.value)}
                    />
                </label>
                <label className="grid gap-1 text-sm">
                    ID người thực hiện
                    <ValidatedInput
                        className={field}
                        name="actor"
                        pattern={actorPattern}
                        maxLength={36}
                        title="Nhập ID dạng UUID gồm 36 ký tự."
                    />
                </label>
                <Button className="min-h-11">
                    <Search aria-hidden="true" /> Lọc nhật ký
                </Button>
            </form>
            <section
                className="workspace-panel grid gap-4"
                aria-labelledby="audit-results-title"
            >
                <h2 id="audit-results-title" className="font-semibold">
                    Kết quả
                </h2>
                <ReadState {...result} />
                {data &&
                    (data.items.length ? (
                        <div
                            className="overflow-x-auto rounded-md border"
                            role="region"
                            aria-label="Bảng nhật ký Billing"
                            tabIndex={0}
                        >
                            <table className="w-full min-w-[38rem] text-left text-sm">
                                <thead className="bg-muted">
                                    <tr>
                                        {[
                                            "Thời điểm (giờ Việt Nam)",
                                            "Thao tác",
                                            "Đối tượng",
                                            "ID người thực hiện",
                                            "Lý do",
                                        ].map((label) => (
                                            <th
                                                key={label}
                                                scope="col"
                                                className="p-3"
                                            >
                                                {label}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.items.map((row) => (
                                        <tr
                                            key={row.eventId}
                                            className="border-t align-top"
                                        >
                                            <td className="whitespace-nowrap p-3">
                                                <time
                                                    dateTime={row.occurredAtUtc}
                                                >
                                                    {vietnamDateTime.format(
                                                        new Date(
                                                            row.occurredAtUtc,
                                                        ),
                                                    )}
                                                </time>
                                            </td>
                                            <td className="p-3 font-medium">
                                                {actions[row.action] ??
                                                    row.action}
                                            </td>
                                            <td className="p-3">
                                                {entities[row.entityType] ??
                                                    row.entityType}{" "}
                                                #{row.entityId}
                                            </td>
                                            <td className="min-w-32 break-all p-3">
                                                {row.actorId ?? "Hệ thống"}
                                            </td>
                                            <td className="min-w-32 p-3 [overflow-wrap:anywhere]">
                                                {row.reason || "—"}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p role="status">
                            Không có bản ghi Billing trong phạm vi đã chọn.
                        </p>
                    ))}
                {data && (pages > 1 || page > 1) && (
                    <nav
                        aria-label="Phân trang nhật ký"
                        className="flex flex-wrap items-center justify-end gap-3"
                    >
                        <span role="status">
                            Trang {page} / {pages}
                        </span>
                        <Button
                            variant="outline"
                            className="min-h-11"
                            disabled={page === 1}
                            onClick={() => setPage(page - 1)}
                        >
                            <ChevronLeft aria-hidden="true" /> Trước
                        </Button>
                        <Button
                            variant="outline"
                            className="min-h-11"
                            disabled={page >= pages}
                            onClick={() => setPage(page + 1)}
                        >
                            Sau <ChevronRight aria-hidden="true" />
                        </Button>
                    </nav>
                )}
            </section>
        </div>
    );
}
