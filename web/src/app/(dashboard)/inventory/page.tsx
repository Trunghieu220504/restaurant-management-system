"use client";
import { ValidatedInput } from "@/components/ui/validated-control";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCheck, Package, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { readOperation } from "@/features/operations/operation-request";
import type { BusinessDay } from "@/features/sales-day/api";
import { createInventoryApi, type StockCount } from "@/features/inventory/api";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { StockAdjustment } from "@/features/inventory/stock-adjustment";
import { InventoryCatalogForms } from "@/features/inventory/inventory-catalog-forms";
import { InventoryCatalogManager } from "@/features/inventory/catalog-manager";
import { InventoryPurchases } from "@/features/inventory/inventory-purchases";
import { displayDate } from "@/lib/vietnam-date";

export default function InventoryPage() {
    const { user } = useAuth();
    if (!user) return null;
    return (
        <LiveQueryScope key={user.id}>
            <InventoryWorkspace />
        </LiveQueryScope>
    );
}

function InventoryWorkspace() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const canCatalog = can("inventory.catalog.manage");
    const canEnter = can("inventory.counts.enter");
    const canApprove = can("inventory.counts.approve");
    const canCount = canEnter || canApprove;
    const canPurchase = can("inventory.purchases.manage");
    const canAdjust =
        user?.roles.includes("Manager") && can("inventory.adjustments.approve");
    const currentDay = useQuery({
        queryKey: ["stock-adjustment", "day"],
        queryFn: ({ signal }) =>
            readOperation<BusinessDay | null>("/api/salesday/current", signal),
    });
    const day = currentDay.data?.id ?? "";
    const dayOpen =
        !currentDay.isError && currentDay.data?.status === "DANG_BAN";
    const api = createInventoryApi();
    const client = useQueryClient();
    const refreshInventory = () =>
        client.invalidateQueries({ queryKey: ["inventory"] });
    const [tab, setTab] = useState<
        "catalog" | "purchases" | "counts" | "adjust"
    >(
        canCatalog
            ? "catalog"
            : canPurchase
              ? "purchases"
              : canCount
                ? "counts"
                : "adjust",
    );
    const catalog = useQuery({
        queryKey: ["inventory", "catalog"],
        queryFn: api.catalog,
        enabled: (tab === "catalog" || tab === "purchases") && canCatalog,
        retry: false,
    });
    const counts = useQuery({
        queryKey: ["inventory", "counts", day],
        queryFn: () => api.counts(day),
        enabled: canCount && tab === "counts" && Boolean(day),
        retry: false,
    });
    async function update(row: StockCount, quantity: number, approve: boolean) {
        if (approve && row.version)
            await api.approveCount(day, row.ingredientId, row.version);
        else await api.saveCount(day, row.ingredientId, quantity, row.version);
        // The write already succeeded, even if reading the new snapshot fails.
        const result = await counts.refetch();
        return !result.isError;
    }

    return (
        <section className="inventory-workspace space-y-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-semibold">
                        <Package size={22} /> Kho nguyên liệu
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {currentDay.data
                            ? "Ngày bán " +
                              displayDate(currentDay.data.businessDate)
                            : "Chưa mở ngày bán"}
                    </p>
                </div>
                <Button
                    size="icon"
                    variant="outline"
                    aria-label="Tải lại kho"
                    title="Tải lại kho"
                    onClick={() => {
                        if (
                            (tab === "catalog" || tab === "purchases") &&
                            canCatalog
                        )
                            void catalog.refetch();
                        if (tab === "purchases")
                            void client.invalidateQueries({
                                queryKey: ["inventory", "purchases"],
                            });
                        void currentDay.refetch();
                        if (tab === "counts" && canCount && day)
                            void counts.refetch();
                    }}
                >
                    <RefreshCw size={16} />
                </Button>
            </header>
            <nav
                aria-label="Nghiệp vụ kho"
                className="workspace-panel flex flex-wrap gap-2"
            >
                {canCatalog && (
                    <Button
                        variant={tab === "catalog" ? "default" : "ghost"}
                        aria-pressed={tab === "catalog"}
                        onClick={() => setTab("catalog")}
                    >
                        Danh mục kho
                    </Button>
                )}
                {canPurchase && (
                    <Button
                        variant={tab === "purchases" ? "default" : "ghost"}
                        aria-pressed={tab === "purchases"}
                        onClick={() => setTab("purchases")}
                    >
                        Phiếu nhập
                    </Button>
                )}
                {canCount && (
                    <Button
                        variant={tab === "counts" ? "default" : "ghost"}
                        aria-pressed={tab === "counts"}
                        onClick={() => setTab("counts")}
                    >
                        Số đếm cuối ngày
                    </Button>
                )}
                {canAdjust && (
                    <Button
                        variant={tab === "adjust" ? "default" : "ghost"}
                        aria-pressed={tab === "adjust"}
                        onClick={() => setTab("adjust")}
                    >
                        Điều chỉnh tồn
                    </Button>
                )}
            </nav>
            {tab === "purchases" && canPurchase && (
                <InventoryPurchases
                    key={day}
                    dayId={day}
                    dayOpen={dayOpen}
                    catalog={catalog.data}
                />
            )}
            {tab === "adjust" && user && canAdjust && (
                <StockAdjustment key={user.id} />
            )}
            {(tab === "catalog" || tab === "purchases") &&
                canCatalog &&
                catalog.isError && (
                    <p role="alert" className="text-red-700">
                        {catalog.error.message}
                    </p>
                )}
            {tab === "catalog" && canCatalog && catalog.isPending && (
                <p role="status">Đang tải danh mục kho…</p>
            )}
            {tab === "catalog" &&
                canCatalog &&
                catalog.data &&
                !catalog.isError && (
                    <>
                        <InventoryCatalogForms
                            catalog={catalog.data}
                            dayId={dayOpen ? day : null}
                            refresh={refreshInventory}
                        />
                        <InventoryCatalogManager
                            catalog={catalog.data}
                            dayId={dayOpen ? day : null}
                            canManage={canCatalog}
                            allowCreate={false}
                            onSaved={refreshInventory}
                        />
                    </>
                )}
            {tab === "counts" && (
                <section
                    className="workspace-panel space-y-3"
                    aria-labelledby="stock-count-heading"
                >
                    <h2
                        id="stock-count-heading"
                        className="text-lg font-semibold"
                    >
                        Kiểm kê cuối ngày
                    </h2>
                    {currentDay.isError && (
                        <p role="alert">{currentDay.error.message}</p>
                    )}
                    {!dayOpen &&
                        !currentDay.isPending &&
                        !currentDay.isError && (
                            <p className="rounded border bg-amber-50 p-3 text-sm">
                                Cần mở ngày bán trước khi nhập số đếm.
                            </p>
                        )}
                    {counts.isError && (
                        <p role="alert" className="text-red-700">
                            {counts.error.message}
                        </p>
                    )}
                    {counts.data?.map((row) => (
                        <CountRow
                            key={String(row.ingredientId) + ":" + day}
                            row={row}
                            disabled={!dayOpen || counts.isError}
                            refreshFailed={counts.isError}
                            canEnter={canEnter}
                            canApprove={canApprove}
                            onSave={(quantity, approve) =>
                                update(row, quantity, approve)
                            }
                        />
                    ))}
                </section>
            )}
        </section>
    );
}

const countFormat = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 8,
});

function CountRow({
    row,
    disabled,
    refreshFailed,
    onSave,
    canEnter,
    canApprove,
}: {
    row: StockCount;
    disabled: boolean;
    refreshFailed: boolean;
    canEnter: boolean;
    canApprove: boolean;
    onSave: (quantity: number, approve: boolean) => Promise<boolean>;
}) {
    const [edit, setEdit] = useState<{
        value: string;
        version: StockCount["version"];
    } | null>(null);
    const [pending, setPending] = useState<"save" | "approve" | null>(null);
    const [error, setError] = useState("");
    const [unrefreshedWrite, setUnrefreshedWrite] = useState<{
        version: StockCount["version"];
        message: string;
    } | null>(null);
    const inFlight = useRef(false);
    const saved = row.draft ?? row.approved ?? row.openingQuantity;
    const value =
        edit?.version === row.version
            ? (edit?.value ?? String(saved))
            : String(saved);
    const quantity = Number(value);
    const valid =
        value !== "" &&
        Number.isFinite(quantity) &&
        quantity >= 0 &&
        quantity < 1e20;
    const changed = !valid || quantity !== Number(saved);
    const canSave = canEnter && valid && (row.draft == null || changed);
    const canReview =
        canApprove &&
        row.approved == null &&
        row.draft != null &&
        !!row.version &&
        !changed;
    const busy = disabled || pending !== null;
    const status =
        pending === "save"
            ? "Đang lưu nháp…"
            : pending === "approve"
              ? "Đang duyệt…"
              : refreshFailed &&
                  unrefreshedWrite &&
                  unrefreshedWrite.version === row.version
                ? unrefreshedWrite.message
                : changed
                  ? "Chưa lưu thay đổi"
                  : row.approved != null
                    ? "Đã duyệt số đếm " +
                      countFormat.format(Number(row.approved))
                    : row.draft != null
                      ? "Đã lưu nháp " +
                        countFormat.format(Number(row.draft)) +
                        " · Chờ duyệt"
                      : "Chưa kiểm kê";

    async function submit(approve: boolean) {
        if (busy || inFlight.current || !(approve ? canReview : canSave))
            return;
        inFlight.current = true;
        setPending(approve ? "approve" : "save");
        setError("");
        setUnrefreshedWrite(null);
        try {
            const refreshed = await onSave(quantity, approve);
            if (refreshed) setEdit(null);
            else
                setUnrefreshedWrite({
                    version: row.version,
                    message: approve
                        ? "Đã duyệt. Chưa tải lại được số đếm."
                        : "Đã lưu nháp. Chưa tải lại được số đếm.",
                });
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Không thể cập nhật số đếm.",
            );
        } finally {
            inFlight.current = false;
            setPending(null);
        }
    }

    return (
        <div
            role="group"
            aria-label={row.name}
            className="grid min-w-0 gap-3 rounded-md border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_auto]"
        >
            <div>
                <strong>{row.name}</strong>
                <p className="text-sm text-muted-foreground">
                    Tồn đầu ngày {row.openingQuantity}
                    {row.approved != null
                        ? " · Số đã duyệt " + row.approved
                        : row.draft != null
                          ? " · Số nháp " + row.draft
                          : ""}
                </p>
                <p
                    role="status"
                    className={
                        row.approved != null && !changed
                            ? "flex items-center gap-1 text-sm font-medium text-emerald-700"
                            : "text-sm font-medium text-foreground"
                    }
                >
                    {row.approved != null && !changed && (
                        <Check size={16} aria-hidden="true" />
                    )}
                    {status}
                </p>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <ValidatedInput
                    aria-label={"Số đếm " + row.name}
                    className="w-24 rounded border p-2 text-right"
                    type="number"
                    min="0"
                    disabled={busy || !canEnter}
                    step="any"
                    value={value}
                    onChange={(event) => {
                        setError("");
                        setEdit({
                            value: event.target.value,
                            version: row.version,
                        });
                    }}
                />
                {canEnter && (
                    <Button
                        disabled={busy || !canSave}
                        onClick={() => void submit(false)}
                    >
                        <Save aria-hidden="true" />
                        {pending === "save" ? "Đang lưu…" : "Lưu nháp"}
                    </Button>
                )}
                {canApprove && (
                    <Button
                        disabled={busy || !canReview}
                        variant="outline"
                        onClick={() => void submit(true)}
                    >
                        <ClipboardCheck aria-hidden="true" />
                        {pending === "approve" ? "Đang duyệt…" : "Duyệt"}
                    </Button>
                )}
            </div>
            {error && (
                <p role="alert" className="text-sm text-red-700 lg:col-span-2">
                    {error}
                </p>
            )}
        </div>
    );
}
