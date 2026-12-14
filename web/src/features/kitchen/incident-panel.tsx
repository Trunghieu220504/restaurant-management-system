"use client";
import {
    ValidatedSelect,
    ValidatedTextarea,
} from "@/components/ui/validated-control";

import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/components/permission-provider";
import { useAuth } from "@/components/auth/auth-provider";
import {
    OperationError,
    readOperation,
    useOperationCommand,
} from "@/features/operations/operation-request";
import type { components } from "@/lib/api/generated";
import { incidentDecisions, type IncidentDecision } from "./incident-decisions";

type Ticket = components["schemas"]["TicketView"];
type PendingIncident = components["schemas"]["IncidentView"];

const ticketStatuses: Record<string, string> = {
    MOI: "Mới",
    DANG_LAM: "Đang làm",
    SAN_SANG: "Sẵn sàng",
    DA_GIAO: "Đã giao",
};
const field = "min-h-11 min-w-0 rounded-md border bg-background px-3 py-2";
const incidentTicketsKey = ["fulfillment", "incident-tickets"] as const;

export function IncidentPanel({
    orderId,
    initialTicketId,
}: {
    orderId?: string;
    initialTicketId?: string;
}) {
    const { can } = usePermissions();
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const title = useId();
    const approve =
        can("fulfillment.incidents.approve") && user?.roles.includes("Manager");
    const [ticketId, selectTicket] = useState(initialTicketId ?? "");
    const [incident, selectIncident] = useState<PendingIncident | null>(null);
    const [decision, setDecision] = useState<IncidentDecision | "">("");
    const [reportReason, setReportReason] = useState("");
    const [reportFormVersion, advanceReportForm] = useState(0);
    const [decisionReason, setDecisionReason] = useState("");
    const [notice, setNotice] = useState("");
    const [reloading, setReloading] = useState(false);
    const incidents = useQuery({
        queryKey: ["fulfillment", "pending-incidents"],
        refetchInterval: 3000,
        queryFn: ({ signal }) =>
            readOperation<PendingIncident[]>(
                "/api/fulfillment/incidents",
                signal,
            ),
    });
    const candidates = useQuery({
        queryKey: [...incidentTicketsKey, orderId],
        refetchInterval: 3000,
        queryFn: ({ signal }) =>
            readOperation<Ticket[]>(
                "/api/fulfillment/incident-tickets" +
                    (orderId ? "?orderId=" + encodeURIComponent(orderId) : ""),
                signal,
            ),
    });
    const refresh = () =>
        Promise.all([candidates.refetch(), incidents.refetch()]);
    const command = useOperationCommand(async () => {
        setNotice(incident ? "Đã xử lý sự cố." : "Đã gửi báo cáo sự cố.");
        if (incident) {
            selectIncident(null);
            setDecision("");
            setDecisionReason("");
            await refresh();
            return;
        }

        // Discard any candidate read that started before the report was saved.
        await queryClient.cancelQueries({ queryKey: incidentTicketsKey });
        queryClient.setQueriesData<Ticket[]>(
            { queryKey: incidentTicketsKey },
            (items) => items?.filter((item) => String(item.id) !== ticketId),
        );
        selectTicket("");
        setReportReason("");
        advanceReportForm((version) => version + 1);
        void refresh();
    }, refresh);
    async function reload() {
        command.reset();
        setNotice("");
        setReloading(true);
        try {
            const results = await refresh();
            if (results.every((result) => result.isSuccess))
                setNotice("Đã cập nhật danh sách phiếu và sự cố.");
        } finally {
            setReloading(false);
        }
    }
    const pendingTickets = new Set(
        incidents.data?.map((row) => String(row.ticketId)),
    );
    const tickets =
        candidates.data?.filter((row) => !pendingTickets.has(String(row.id))) ??
        [];
    const ticket = tickets.find((row) => String(row.id) === ticketId);
    const currentIncident = incidents.data?.find(
        (row) => String(row.id) === String(incident?.id),
    );
    const changed = incident && currentIncident?.version !== incident.version;
    const error = command.error ?? incidents.error ?? candidates.error;
    const loading = incidents.isPending || candidates.isPending;
    const disabled = command.isPending;
    return (
        <section
            className="grid max-w-3xl gap-4 border-t pt-5"
            aria-labelledby={title}
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={title} className="text-xl font-semibold">
                    Sự cố món
                </h2>
                <Button
                    variant="outline"
                    className="min-h-11"
                    disabled={command.isPending || reloading}
                    aria-busy={reloading}
                    onClick={() => void reload()}
                >
                    {reloading ? "Đang tải…" : "Tải lại"}
                </Button>
            </div>
            {loading && <p role="status">Đang tải phiếu và sự cố…</p>}
            {notice && <p role="status">{notice}</p>}
            {error && (
                <p role="alert" className="text-sm text-red-700">
                    {error instanceof OperationError &&
                    error.status === 404 &&
                    (error === incidents.error || error === candidates.error)
                        ? "Máy chủ hiện tại chưa cung cấp API sự cố món."
                        : error.message}
                </p>
            )}
            {incidents.data && (
                <section className="grid gap-2">
                    <h3 className="font-semibold">Sự cố chờ duyệt</h3>
                    {incidents.data.length === 0 && (
                        <p>Chưa có sự cố chờ duyệt.</p>
                    )}
                    {incidents.data.map((row) => (
                        <article
                            key={row.id}
                            className="flex flex-wrap items-center justify-between gap-2 border-b py-2"
                        >
                            <div className="min-w-0">
                                <strong>
                                    Sự cố #{row.id} · Phiếu #{row.ticketId}
                                </strong>
                                <p className="break-words text-sm">
                                    {row.reason}
                                </p>
                            </div>
                            {approve && (
                                <Button
                                    variant="outline"
                                    className="min-h-11"
                                    disabled={disabled}
                                    onClick={() => {
                                        command.reset();
                                        setNotice("");
                                        selectIncident(row);
                                        setDecisionReason("");
                                        setDecision("");
                                    }}
                                >
                                    Xử lý
                                </Button>
                            )}
                        </article>
                    ))}
                </section>
            )}
            {incident ? (
                <form
                    className="grid max-w-md gap-2 border-t pt-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (
                            disabled ||
                            !approve ||
                            changed ||
                            !decision ||
                            !decisionReason.trim()
                        )
                            return;
                        command.mutate({
                            path: `/api/fulfillment/incidents/${incident.id}/decision`,
                            keyInBody: true,
                            body: {
                                version: incident.version,
                                decision:
                                    decision === "reject" ? null : decision,
                                reason: decisionReason.trim(),
                            },
                        });
                    }}
                >
                    <h3 className="font-semibold">
                        Xử lý sự cố #{incident.id}
                    </h3>
                    {changed && (
                        <p role="alert">
                            Sự cố đã thay đổi. Hãy chọn lại từ danh sách.
                        </p>
                    )}
                    <label className="grid gap-1">
                        Quyết định
                        <ValidatedSelect
                            aria-label="Quyết định"
                            className={field}
                            required
                            disabled={disabled}
                            value={decision}
                            onChange={(event) =>
                                setDecision(
                                    event.target.value as IncidentDecision | "",
                                )
                            }
                        >
                            <option value="">Chọn quyết định</option>
                            {incidentDecisions.map((item) => (
                                <option key={item.code} value={item.code}>
                                    {item.label}
                                </option>
                            ))}
                        </ValidatedSelect>
                    </label>
                    <label className="grid gap-1">
                        Lý do xử lý
                        <ValidatedTextarea
                            className={field}
                            required
                            maxLength={1000}
                            disabled={disabled}
                            value={decisionReason}
                            onChange={(event) =>
                                setDecisionReason(event.target.value)
                            }
                        />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <Button
                            className="min-h-11"
                            disabled={
                                disabled ||
                                !decision ||
                                !decisionReason.trim() ||
                                !!changed
                            }
                        >
                            {command.isPending
                                ? "Đang lưu…"
                                : "Xác nhận quyết định"}
                        </Button>
                        <Button
                            variant="outline"
                            type="button"
                            className="min-h-11"
                            disabled={command.isPending}
                            onClick={() => {
                                selectIncident(null);
                                setDecisionReason("");
                            }}
                        >
                            Quay lại
                        </Button>
                    </div>
                </form>
            ) : (
                candidates.data && (
                    <form
                        key={reportFormVersion}
                        className="grid max-w-md gap-2 border-t pt-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (disabled || !ticket || !reportReason.trim())
                                return;
                            setNotice("");
                            command.mutate({
                                path: `/api/fulfillment/tickets/${ticket.id}/incidents`,
                                keyInBody: true,
                                body: {
                                    version: ticket.version,
                                    station: ticket.station,
                                    reason: reportReason.trim(),
                                },
                            });
                        }}
                    >
                        <h3 className="font-semibold">Báo sự cố</h3>
                        {tickets.length ? (
                            <>
                                <label className="grid gap-1">
                                    Phiếu chế biến
                                    <ValidatedSelect
                                        aria-label="Phiếu chế biến"
                                        className={field}
                                        required
                                        disabled={disabled}
                                        value={ticket ? ticketId : ""}
                                        onChange={(event) => {
                                            selectTicket(event.target.value);
                                            setReportReason("");
                                            command.reset();
                                        }}
                                    >
                                        <option value="">Chọn phiếu</option>
                                        {tickets.map((row) => (
                                            <option key={row.id} value={row.id}>
                                                {row.dishName ?? "Phiếu"} ·{" "}
                                                {row.orderCode ?? ""} · #
                                                {row.id} · Phần món #
                                                {row.portionId} ·{" "}
                                                {row.station === "BAR"
                                                    ? "Bar"
                                                    : "Bếp"}{" "}
                                                · {ticketStatuses[row.status]}
                                            </option>
                                        ))}
                                    </ValidatedSelect>
                                </label>
                                <label className="grid gap-1">
                                    Lý do báo sự cố
                                    <ValidatedTextarea
                                        className={field}
                                        required
                                        maxLength={1000}
                                        disabled={disabled || !ticket}
                                        value={reportReason}
                                        onChange={(event) =>
                                            setReportReason(event.target.value)
                                        }
                                    />
                                </label>
                                <Button
                                    className="min-h-11 justify-self-start"
                                    disabled={
                                        disabled ||
                                        !ticket ||
                                        !reportReason.trim()
                                    }
                                >
                                    {command.isPending
                                        ? "Đang gửi…"
                                        : "Gửi báo cáo"}
                                </Button>
                            </>
                        ) : (
                            <p>Không có phiếu đủ điều kiện báo sự cố.</p>
                        )}
                    </form>
                )
            )}
        </section>
    );
}
