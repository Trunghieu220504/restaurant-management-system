"use client";

import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSeatingBoard, useSeatingChange } from "./queries";
import { LayoutGrid, Plus, RefreshCw, Armchair } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuestInviteButton } from "./guest-invite";
import { cn } from "@/lib/utils";
import { createRequestKey } from "@/lib/request-key";
import Link from "next/link";
import { usePermissions } from "@/components/permission-provider";
import { canAccess } from "@/lib/auth/route-permissions";
import { SeatingEditor, type SeatingEditorAction } from "./seating-editor";
import { ServingPreview } from "./serving-preview";
import {
    describeSeatingFailure,
    SeatingFailure,
    tableStatus,
    tableStatusLabels,
    tableElementId,
    type TableStatus,
    type SeatingChange,
    type SeatingGateway,
    type SeatingTable,
} from "./seating";

type TableFilter = "all" | TableStatus;
const vietnamTime = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
});

function TableCard({
    table,
    canManageCatalog,
    canManageSessions,
    disabled,
    hasFreeTable,
    guestInvites,
    selected,
    onEdit,
}: {
    table: SeatingTable;
    canManageCatalog: boolean;
    canManageSessions: boolean;
    disabled: boolean;
    hasFreeTable: boolean;
    guestInvites?: boolean;
    selected: boolean;
    onEdit: (action: SeatingEditorAction) => void;
}) {
    const session = table.session;
    const status = tableStatus(table);
    const { can } = usePermissions();
    return (
        <article
            id={tableElementId(table.id)}
            tabIndex={-1}
            aria-label={table.name}
            className={cn("floor-table", session ? "border-primary/40" : "")}
            data-table-status={canManageSessions ? status : undefined}
            data-selected={selected}
        >
            <div className="table-symbol" aria-hidden="true">
                <Armchair size={34} />
            </div>
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                    <h3 className="break-words font-semibold">{table.name}</h3>
                    <p className="break-words text-xs text-muted-foreground">
                        {table.code}
                    </p>
                </div>
                <span className="table-state rounded-full px-2.5 py-1 text-xs font-medium">
                    {canManageSessions
                        ? tableStatusLabels[status]
                        : "Chưa có thông tin phiên"}
                </span>
            </div>
            {session && (
                <p className="text-xs text-muted-foreground">
                    Mở lúc{" "}
                    <time dateTime={session.openedAt}>
                        {vietnamTime.format(new Date(session.openedAt))}
                    </time>
                </p>
            )}
            {canManageSessions && (
                <div className="flex flex-wrap gap-2">
                    {session ? (
                        <>
                            {canAccess("/orders", can) && (
                                <Link
                                    href={`/orders?sessionId=${encodeURIComponent(session.id)}`}
                                    className="flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
                                >
                                    Mở đơn
                                </Link>
                            )}
                            {guestInvites && (
                                <GuestInviteButton
                                    key={session.id}
                                    sessionId={session.id}
                                    name={table.name}
                                />
                            )}
                            <details className="table-session-actions">
                                <summary className="flex min-h-11 cursor-pointer items-center rounded-md border px-3 text-sm">
                                    Thao tác phiên
                                </summary>
                                <div className="grid gap-2 rounded-md border bg-card p-3 shadow-md">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={disabled || !hasFreeTable}
                                        onClick={() =>
                                            onEdit({
                                                kind: "transfer",
                                                from: table,
                                                session,
                                            })
                                        }
                                    >
                                        Chuyển bàn
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={disabled}
                                        onClick={() =>
                                            onEdit({
                                                kind: "confirm",
                                                title: `Đóng phiên ${table.name}`,
                                                label: "Đóng phiên",
                                                description:
                                                    "Sau khi đóng phiên, bàn sẽ trở về trạng thái Chưa sử dụng.",
                                                change: {
                                                    kind: "closeSession",
                                                    session,
                                                },
                                            })
                                        }
                                    >
                                        Đóng phiên
                                    </Button>
                                </div>
                            </details>
                        </>
                    ) : (
                        <Button
                            size="sm"
                            disabled={disabled}
                            onClick={() =>
                                onEdit({
                                    kind: "confirm",
                                    title: `Mở phiên ${table.name}`,
                                    label: "Mở phiên",
                                    description:
                                        "Bàn sẽ chuyển sang trạng thái Đang trống để đón khách qua QR.",
                                    change: {
                                        kind: "openSession",
                                        tableId: table.id,
                                    },
                                })
                            }
                        >
                            Mở phiên
                        </Button>
                    )}
                </div>
            )}
            {canManageCatalog && (
                <div className="mt-auto flex flex-wrap gap-2 border-t pt-2">
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() =>
                            onEdit({ kind: "table", existing: table })
                        }
                    >
                        Sửa bàn
                    </Button>
                    <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() =>
                            onEdit({
                                kind: "confirm",
                                title: `Xóa bàn ${table.name}`,
                                label: "Xác nhận xóa bàn",
                                description:
                                    "Bàn sẽ được gỡ khỏi sơ đồ. Lịch sử phiên sử dụng bàn được lưu để tra cứu.",
                                destructive: true,
                                change: {
                                    kind: "archiveTable",
                                    existing: table,
                                },
                            })
                        }
                    >
                        Xóa bàn
                    </Button>
                </div>
            )}
        </article>
    );
}

type BoardProps = {
    focusTableId?: string;
    guestInvites?: boolean;
    gateway: SeatingGateway;
    canManageCatalog: boolean;
    canManageSessions: boolean;
};
// A new cache is mounted for each signed-in account and permission scope.
export function SeatingBoardView(props: BoardProps) {
    const [client] = useState(() => new QueryClient());
    return (
        <QueryClientProvider client={client}>
            <BoardContent {...props} />
        </QueryClientProvider>
    );
}
function BoardContent({
    guestInvites,
    gateway,
    canManageCatalog,
    canManageSessions,
    focusTableId,
}: BoardProps) {
    const { can } = usePermissions();
    const sidebar =
        can("fulfillment.portions.serve") ||
        canAccess("/orders", can) ||
        canAccess("/inventory", can);
    const query = useSeatingBoard(gateway, canManageSessions);
    const mutation = useSeatingChange(gateway);
    const board = query.data,
        loading = query.isLoading,
        saving = mutation.isPending;
    const loadError = query.error ? describeSeatingFailure(query.error) : null;
    const [editorError, setEditorError] = useState<string | null>(null);
    const [notice, setNotice] = useState("");
    const [reloading, setReloading] = useState(false);
    const targetTable = board?.tables.find(
        (table) => table.id === focusTableId,
    );
    const [areaFilter, setSelectedArea] = useState<string | null>(null);
    const requestedArea = areaFilter ?? targetTable?.areaId ?? "";
    const selectedArea = board?.areas.some((area) => area.id === requestedArea)
        ? requestedArea
        : "";
    const [statusFilter, setStatusFilter] = useState<TableFilter>("all");
    const [editor, setEditor] = useState<SeatingEditorAction | null>(null);
    const mutationPending = useRef(false);
    const intent = useRef<{ payload: string; key: string } | null>(null);
    const focused = useRef(false);

    useEffect(() => {
        if (!targetTable || focused.current) return;
        const element = document.getElementById(tableElementId(targetTable.id));
        if (!element) return;
        focused.current = true;
        element.focus({ preventScroll: true });
        element.scrollIntoView({ block: "center", behavior: "instant" });
    }, [targetTable]);

    async function reload() {
        setReloading(true);
        setNotice("");
        try {
            const result = await query.refetch();
            if (result.isSuccess) setNotice("Đã cập nhật sơ đồ bàn.");
        } finally {
            setReloading(false);
        }
    }

    function edit(action: SeatingEditorAction) {
        setEditorError(null);
        setNotice("");
        intent.current = null;
        setEditor(action);
    }

    async function apply(change: SeatingChange) {
        if (mutationPending.current) return;
        mutationPending.current = true;

        setEditorError(null);
        try {
            if (
                editor?.kind === "transfer" &&
                change.kind === "transferSession" &&
                (board?.tables.find((t) => t.id === editor.from.id)?.session
                    ?.id !== change.session.id ||
                    !board.tables.some(
                        (t) => t.id === change.targetTableId && !t.session,
                    ))
            ) {
                setEditorError(
                    "Phiên hoặc bàn đích đã thay đổi. Hãy chọn lại bàn.",
                );
                return;
            }
            const payload = JSON.stringify(change);
            if (intent.current?.payload !== payload)
                intent.current = { payload, key: createRequestKey() };
            await mutation.mutateAsync({ change, key: intent.current.key });
            setEditor(null);
            if (change.kind === "archiveTable")
                setNotice("Đã xóa bàn khỏi sơ đồ.");
            if (change.kind === "archiveArea")
                setNotice("Đã xóa khu vực khỏi sơ đồ.");
        } catch (error) {
            setEditorError(
                change.kind === "archiveTable" &&
                    error instanceof SeatingFailure &&
                    error.reason === "tableOccupied"
                    ? "Bàn đang có phiên sử dụng. Hãy đóng phiên trước khi xóa."
                    : describeSeatingFailure(error),
            );
        } finally {
            mutationPending.current = false;
        }
    }

    const visibleAreas =
        board?.areas.filter(
            (area) => !selectedArea || area.id === selectedArea,
        ) ?? [];
    const scopedTables =
        board?.tables.filter(
            (table) => !selectedArea || table.areaId === selectedArea,
        ) ?? [];
    const counts = { unused: 0, free: 0, occupied: 0 };
    for (const table of scopedTables) counts[tableStatus(table)]++;
    const hasFreeTable = board?.tables.some((table) => !table.session) ?? false;
    const disabled =
        !board || loading || reloading || saving || Boolean(loadError);

    return (
        <div className="seating-workspace redesign-page">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="flex items-center gap-2 text-xl font-semibold">
                    <LayoutGrid
                        aria-hidden="true"
                        className="size-5 text-primary"
                    />
                    Sơ đồ bàn và khu vực
                </h1>
                <div className="flex flex-wrap gap-2">
                    {can("sales.orders.manage") && (
                        <Button asChild>
                            <Link href="/orders?view=create">
                                <Plus aria-hidden="true" size={16} />
                                Tạo đơn
                            </Link>
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        disabled={loading || reloading || saving}
                        aria-busy={reloading}
                        onClick={() => void reload()}
                    >
                        <RefreshCw aria-hidden="true" className="size-4" />
                        {reloading ? "Đang tải sơ đồ…" : "Tải lại sơ đồ"}
                    </Button>
                    {canManageCatalog && (
                        <Button
                            disabled={disabled}
                            onClick={() => edit({ kind: "area" })}
                        >
                            <Plus aria-hidden="true" className="size-4" /> Thêm
                            khu vực
                        </Button>
                    )}
                </div>
            </header>
            {notice && (
                <p role="status" className="text-sm">
                    {notice}
                </p>
            )}
            {loading && (
                <p role="status" className="text-sm text-muted-foreground">
                    Đang tải sơ đồ bàn…
                </p>
            )}
            {loadError && (
                <p
                    role="alert"
                    className="rounded-md bg-red-50 p-3 text-sm text-red-800"
                >
                    {board ? "Chưa cập nhật được sơ đồ bàn. " : ""}
                    {loadError}
                </p>
            )}
            {board && (
                <>
                    <dl className="table-summary" aria-label="Tình trạng bàn">
                        <div>
                            <dt>Tổng số bàn</dt>
                            <dd>{scopedTables.length}</dd>
                        </div>
                        {canManageSessions &&
                            (Object.keys(counts) as TableStatus[]).map(
                                (status) => (
                                    <div key={status}>
                                        <dt>{tableStatusLabels[status]}</dt>
                                        <dd>{counts[status]}</dd>
                                    </div>
                                ),
                            )}
                    </dl>
                    {focusTableId && query.isSuccess && !targetTable && (
                        <p
                            role="status"
                            className="text-sm text-muted-foreground"
                        >
                            Không tìm thấy bàn được chọn. Bàn có thể đã được gỡ
                            khỏi sơ đồ.
                        </p>
                    )}
                    <section
                        className="workspace-panel flex flex-wrap items-end gap-3 text-sm"
                        aria-label="Bộ lọc sơ đồ bàn"
                    >
                        <label className="grid min-w-0 gap-2">
                            Khu vực
                            <select
                                aria-label="Khu vực"
                                value={selectedArea}
                                className="h-11 w-full min-w-0 max-w-56 rounded-md border bg-background px-2"
                                onChange={(event) =>
                                    setSelectedArea(event.target.value)
                                }
                            >
                                <option value="">Tất cả</option>
                                {board.areas.map((area) => (
                                    <option key={area.id} value={area.id}>
                                        {area.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {canManageSessions && (
                            <label className="grid min-w-0 gap-2">
                                Trạng thái
                                <select
                                    aria-label="Trạng thái"
                                    value={statusFilter}
                                    className="h-11 rounded-md border bg-background px-2"
                                    onChange={(event) =>
                                        setStatusFilter(
                                            event.target.value as TableFilter,
                                        )
                                    }
                                >
                                    <option value="all">
                                        Tất cả ({scopedTables.length})
                                    </option>
                                    {(Object.keys(counts) as TableStatus[]).map(
                                        (status) => (
                                            <option key={status} value={status}>
                                                {tableStatusLabels[status]} (
                                                {counts[status]})
                                            </option>
                                        ),
                                    )}
                                </select>
                            </label>
                        )}
                    </section>
                    {visibleAreas.length === 0 && (
                        <p className="text-sm text-muted-foreground">
                            Chưa có khu vực đang hoạt động.
                        </p>
                    )}
                    <div className="floor-layout" data-sidebar={sidebar}>
                        <div className="floor-areas">
                            {visibleAreas.map((area) => {
                                const tables = scopedTables.filter(
                                    (table) =>
                                        table.areaId === area.id &&
                                        (statusFilter === "all" ||
                                            tableStatus(table) ===
                                                statusFilter),
                                );
                                return (
                                    <section
                                        key={area.id}
                                        aria-label={area.name}
                                        className="floor-area workspace-panel space-y-3"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <h2 className="break-words font-semibold">
                                                    {area.name}
                                                </h2>
                                                <p className="break-words text-xs text-muted-foreground">
                                                    {area.code}
                                                </p>
                                            </div>
                                            {canManageCatalog && (
                                                <div className="flex flex-wrap gap-2">
                                                    <Button
                                                        size="sm"
                                                        variant="outline"
                                                        disabled={disabled}
                                                        onClick={() =>
                                                            edit({
                                                                kind: "table",
                                                                areaId: area.id,
                                                            })
                                                        }
                                                    >
                                                        Thêm bàn
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={disabled}
                                                        onClick={() =>
                                                            edit({
                                                                kind: "area",
                                                                existing: area,
                                                            })
                                                        }
                                                    >
                                                        Sửa khu vực
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        disabled={disabled}
                                                        onClick={() =>
                                                            edit({
                                                                kind: "confirm",
                                                                title: `Xóa khu vực ${area.name}`,
                                                                label: "Xác nhận xóa khu vực",
                                                                description:
                                                                    "Khu vực sẽ được gỡ khỏi sơ đồ. Hãy chuyển hoặc xóa các bàn còn hoạt động trước.",
                                                                destructive: true,
                                                                change: {
                                                                    kind: "archiveArea",
                                                                    existing:
                                                                        area,
                                                                },
                                                            })
                                                        }
                                                    >
                                                        Xóa khu vực
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                        {tables.length === 0 && (
                                            <p className="text-sm text-muted-foreground">
                                                Không có bàn phù hợp.
                                            </p>
                                        )}
                                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                            {tables.map((table) => (
                                                <TableCard
                                                    key={table.id}
                                                    table={table}
                                                    canManageCatalog={
                                                        canManageCatalog
                                                    }
                                                    canManageSessions={
                                                        canManageSessions
                                                    }
                                                    disabled={disabled}
                                                    hasFreeTable={hasFreeTable}
                                                    guestInvites={guestInvites}
                                                    selected={
                                                        table.id ===
                                                        focusTableId
                                                    }
                                                    onEdit={edit}
                                                />
                                            ))}
                                        </div>
                                    </section>
                                );
                            })}
                        </div>
                        {sidebar && <ServingPreview />}
                    </div>
                    {editor && (
                        <SeatingEditor
                            action={editor}
                            board={board}
                            pending={saving}
                            error={editorError}
                            onClose={() => setEditor(null)}
                            onSubmit={(change) => void apply(change)}
                        />
                    )}
                </>
            )}
        </div>
    );
}
