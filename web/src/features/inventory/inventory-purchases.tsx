import { useRef, useState } from "react";
import { useRevealEditor } from "@/lib/use-reveal-editor";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
    ValidatedInput,
    ValidatedSelect,
    ValidatedTextarea,
} from "@/components/ui/validated-control";
import { money } from "@/components/ops/controls";
import {
    readOperation,
    useOperationCommand,
} from "@/features/operations/operation-request";
import type { components } from "@/lib/api/generated";
import type { InventoryCatalog } from "./api";

type Schema = components["schemas"];
type Purchase = Schema["PurchaseView"];
type Line = {
    key: number;
    ingredient: string;
    unit: string;
    quantity: string;
    price: string;
};
const emptyLine = (key: number): Line => ({
    key,
    ingredient: "",
    unit: "",
    quantity: "",
    price: "",
});
const base = "/api/inventory/purchases";
const control = "min-h-11 min-w-0 rounded-md border bg-background px-3";
const field = "grid min-w-0 gap-1";
const sources = { drawer: "Chi từ két", external: "Chi ngoài két" };
const statuses: Record<string, string> = {
    NHAP: "Nháp",
    HIEU_LUC: "Đã ghi sổ",
    HUY: "Đã hủy",
};

export function InventoryPurchases({
    dayId,
    dayOpen,
    catalog,
}: {
    dayId: string;
    dayOpen: boolean;
    catalog?: InventoryCatalog;
}) {
    const [selected, setSelected] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [confirm, setConfirm] = useState<"post" | "cancel" | null>(null);
    const [message, setMessage] = useState("");
    const list = useQuery({
        queryKey: ["inventory", "purchases", dayId],
        queryFn: ({ signal }) =>
            readOperation<Schema["PurchaseHeader"][]>(
                base + "?dayId=" + encodeURIComponent(dayId),
                signal,
            ),
        enabled: !!dayId,
        retry: false,
    });
    const detail = useQuery({
        queryKey: ["inventory", "purchases", dayId, selected],
        queryFn: ({ signal }) =>
            readOperation<Purchase>(base + "/" + selected, signal),
        enabled: selected !== null,
        retry: false,
    });
    async function refresh() {
        await Promise.all([list.refetch(), selected ? detail.refetch() : null]);
    }
    const transition = useOperationCommand(
        async () => {
            setMessage(
                confirm === "post"
                    ? "Đã ghi sổ phiếu nhập."
                    : "Đã hủy phiếu nháp.",
            );
            setConfirm(null);
            await refresh();
        },
        async () => {
            setConfirm(null);
            await refresh();
        },
    );
    const purchase = detail.data;
    const canEdit =
        dayOpen &&
        purchase?.header.status === "NHAP" &&
        !!purchase.header.version &&
        !detail.isError &&
        !detail.isFetching;
    const ingredientsAvailable = catalog?.ingredients.some(
        (row) => !row.luuTru,
    );
    return (
        <section
            className="grid min-w-0 gap-4"
            aria-labelledby="purchase-title"
        >
            <h2 id="purchase-title" className="text-lg font-semibold">
                Phiếu nhập hàng
            </h2>
            {!dayOpen && (
                <p>Cần mở ngày bán để lập, sửa hoặc ghi sổ phiếu nhập.</p>
            )}
            {dayOpen && catalog && !ingredientsAvailable && (
                <p>Thêm nguyên liệu trong danh mục trước khi lập phiếu nhập.</p>
            )}
            {dayOpen && !catalog && (
                <p>Đang chờ dữ liệu danh mục kho để lập phiếu.</p>
            )}
            {dayOpen && catalog && ingredientsAvailable && !editing && (
                <Button
                    onClick={() => {
                        transition.reset();
                        setConfirm(null);
                        setSelected(null);
                        setMessage("");
                        setEditing(true);
                    }}
                    className="justify-self-start"
                >
                    Lập phiếu nhập
                </Button>
            )}
            {list.isLoading && <p role="status">Đang tải phiếu nhập…</p>}
            {list.error && <p role="alert">{list.error.message}</p>}
            {list.data?.length === 0 && (
                <p>Chưa có phiếu nhập trong ngày bán.</p>
            )}
            {!!list.data?.length && (
                <ul className="grid gap-2">
                    {list.data.map((row) => (
                        <li key={row.id}>
                            <Button
                                variant="outline"
                                aria-pressed={String(row.id) === selected}
                                onClick={() => {
                                    transition.reset();
                                    setConfirm(null);
                                    setEditing(false);
                                    setMessage("");
                                    setSelected(String(row.id));
                                }}
                            >
                                Phiếu #{row.id} ·{" "}
                                {statuses[row.status] ?? row.status}
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            {message && <p role="status">{message}</p>}
            {selected && detail.isPending && (
                <p role="status">Đang tải chi tiết phiếu…</p>
            )}
            {detail.error && <p role="alert">{detail.error.message}</p>}
            {transition.error && <p role="alert">{transition.error.message}</p>}
            {editing && catalog && dayOpen && (!selected || purchase) && (
                <PurchaseEditor
                    key={selected ?? "new"}
                    catalog={catalog}
                    dayId={dayId}
                    draft={purchase}
                    onCancel={() => setEditing(false)}
                    onConflict={refresh}
                    onSaved={async () => {
                        setEditing(false);
                        setMessage(
                            selected
                                ? "Đã lưu thay đổi của phiếu nháp."
                                : "Đã lưu phiếu nháp.",
                        );
                        await refresh();
                    }}
                />
            )}
            {purchase && !editing && (
                <article
                    className="grid gap-3 rounded-md border bg-card p-4"
                    aria-label={"Phiếu nhập #" + purchase.header.id}
                >
                    <h3 className="font-semibold">
                        Phiếu #{purchase.header.id} ·{" "}
                        {statuses[purchase.header.status] ??
                            purchase.header.status}
                    </h3>
                    <p>
                        {purchase.header.cashDrawer
                            ? sources.drawer
                            : sources.external}{" "}
                        · {money(Number(purchase.total))} VND
                    </p>
                    {purchase.header.supplierId != null && (
                        <p>
                            Nhà cung cấp{" "}
                            {catalog?.suppliers.find(
                                (row) =>
                                    String(row.id) ===
                                    String(purchase.header.supplierId),
                            )?.ten ?? "#" + purchase.header.supplierId}
                        </p>
                    )}
                    {purchase.header.note && <p>{purchase.header.note}</p>}
                    <ul className="divide-y">
                        {purchase.lines.map((row) => (
                            <li className="py-2" key={row.id}>
                                {catalog?.ingredients.find(
                                    (item) =>
                                        String(item.id) ===
                                        String(row.nguyenLieuId),
                                )?.ten ??
                                    "Nguyên liệu #" + row.nguyenLieuId}{" "}
                                · {row.soLuong}{" "}
                                {catalog?.units.find(
                                    (unit) =>
                                        String(unit.id) === String(row.donViId),
                                )?.ten ?? ""}{" "}
                                · {money(Number(row.donGiaNhap))} VND/đơn vị
                            </li>
                        ))}
                    </ul>
                    {canEdit && !confirm && (
                        <div className="flex flex-wrap gap-2">
                            {catalog && (
                                <Button
                                    variant="outline"
                                    onClick={() => setEditing(true)}
                                >
                                    Sửa phiếu nháp
                                </Button>
                            )}
                            <Button onClick={() => setConfirm("post")}>
                                Ghi sổ
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => setConfirm("cancel")}
                            >
                                Hủy phiếu nháp
                            </Button>
                        </div>
                    )}
                    {confirm && (
                        <fieldset
                            className="flex flex-wrap gap-2"
                            disabled={!canEdit || transition.isPending}
                        >
                            <legend>
                                {confirm === "post"
                                    ? "Xác nhận ghi sổ phiếu nhập?"
                                    : "Xác nhận hủy phiếu nháp?"}
                            </legend>
                            <Button
                                onClick={() => {
                                    setMessage("");
                                    transition.mutate({
                                        path:
                                            base +
                                            "/" +
                                            purchase.header.id +
                                            "/" +
                                            confirm,
                                        body: {
                                            dayId,
                                            version: purchase.header.version,
                                        },
                                    });
                                }}
                            >
                                {confirm === "post"
                                    ? "Xác nhận ghi sổ"
                                    : "Xác nhận hủy phiếu"}
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => setConfirm(null)}
                            >
                                Quay lại
                            </Button>
                        </fieldset>
                    )}
                </article>
            )}
        </section>
    );
}

function PurchaseEditor({
    catalog,
    dayId,
    draft,
    onSaved,
    onCancel,
    onConflict,
}: {
    catalog: InventoryCatalog;
    dayId: string;
    draft?: Purchase;
    onSaved: () => Promise<unknown>;
    onCancel: () => void;
    onConflict: () => Promise<unknown>;
}) {
    const [supplier, setSupplier] = useState(
        draft?.header.supplierId?.toString() ?? "",
    );
    const [source, setSource] = useState(
        draft?.header.cashDrawer ? "drawer" : "external",
    );
    const [note, setNote] = useState(draft?.header.note ?? "");
    const [lines, setLines] = useState<Line[]>(() =>
        draft?.lines.length
            ? draft.lines.map((row, key) => ({
                  key,
                  ingredient: String(row.nguyenLieuId),
                  unit: String(row.donViId),
                  quantity: String(row.soLuong),
                  price: String(row.donGiaNhap),
              }))
            : [emptyLine(0)],
    );
    const nextLine = useRef(lines.length);
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const command = useOperationCommand(onSaved, async () => {
        if (draft) setStale(true);
        await onConflict();
    });
    function update(key: number, patch: Partial<Line>) {
        setLines((rows) =>
            rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
        );
    }
    const activeIngredients = catalog.ingredients.filter((row) => !row.luuTru);
    const formRef = useRevealEditor();
    return (
        <form
            ref={formRef}
            tabIndex={-1}
            data-inline-editor
            aria-label={draft ? "Sửa phiếu nháp" : "Lập phiếu nhập"}
            className="grid min-w-0 gap-3 rounded-md border bg-card p-4"
            onSubmit={(event) => {
                event.preventDefault();
                if (command.isPending || stale) return;
                const rows = lines.map((row) => ({
                    ingredientId: row.ingredient,
                    unitId: row.unit,
                    quantity: Number(row.quantity),
                    unitPrice: Number(row.price),
                }));
                if (
                    !rows.every(
                        (row) =>
                            row.ingredientId &&
                            row.unitId &&
                            Number.isFinite(row.quantity) &&
                            row.quantity > 0 &&
                            Number.isSafeInteger(row.unitPrice) &&
                            row.unitPrice >= 0,
                    )
                ) {
                    setError(
                        "Kiểm tra nguyên liệu, đơn vị, số lượng và đơn giá của mỗi dòng.",
                    );
                    return;
                }
                setError("");
                const purchase = {
                    dayId,
                    supplierId: supplier || null,
                    cashDrawer: source === "drawer",
                    note: note.trim() || null,
                    lines: rows,
                } satisfies Schema["PurchaseInput"];
                command.mutate(
                    draft
                        ? {
                              method: "PUT",
                              path: base + "/" + draft.header.id,
                              body: { purchase, version: draft.header.version },
                          }
                        : { path: base, body: purchase },
                );
            }}
        >
            <fieldset
                disabled={command.isPending || stale}
                className="grid min-w-0 gap-3"
            >
                <legend className="mb-2 font-semibold">
                    {draft ? "Sửa phiếu nháp" : "Lập phiếu nhập"}
                </legend>
                <div className="grid gap-2 sm:grid-cols-2">
                    <label className={field}>
                        Nhà cung cấp
                        <ValidatedSelect
                            className={control}
                            value={supplier}
                            onChange={(event) =>
                                setSupplier(event.target.value)
                            }
                        >
                            <option value="">Không chọn nhà cung cấp</option>
                            {catalog.suppliers
                                .filter(
                                    (row) =>
                                        row.hoatDong ||
                                        String(row.id) === supplier,
                                )
                                .map((row) => (
                                    <option key={row.id} value={row.id}>
                                        {row.ten}
                                    </option>
                                ))}
                        </ValidatedSelect>
                    </label>
                    <label className={field}>
                        Nguồn chi
                        <ValidatedSelect
                            className={control}
                            value={source}
                            onChange={(event) => setSource(event.target.value)}
                        >
                            {Object.entries(sources).map(([key, label]) => (
                                <option key={key} value={key}>
                                    {label}
                                </option>
                            ))}
                        </ValidatedSelect>
                    </label>
                </div>
                {lines.map((line, index) => {
                    const item = activeIngredients.find(
                        (row) => String(row.id) === line.ingredient,
                    );
                    const validUnitIds = new Set(
                        catalog.conversions
                            .filter(
                                (row) =>
                                    String(row.nguyenLieuId) ===
                                    line.ingredient,
                            )
                            .map((row) => String(row.donViNhapId)),
                    );
                    if (item) validUnitIds.add(String(item.donViChuanId));
                    if (line.unit) validUnitIds.add(line.unit);
                    return (
                        <fieldset
                            key={line.key}
                            className="grid min-w-0 gap-2 rounded-md border p-3 sm:grid-cols-2"
                        >
                            <legend className="px-1">
                                Dòng nhập {index + 1}
                            </legend>
                            <label className={field}>
                                Nguyên liệu
                                <ValidatedSelect
                                    className={control}
                                    required
                                    value={line.ingredient}
                                    onChange={(event) => {
                                        const id = event.target.value;
                                        const selected = activeIngredients.find(
                                            (row) => String(row.id) === id,
                                        );
                                        update(line.key, {
                                            ingredient: id,
                                            unit:
                                                selected?.donViChuanId?.toString() ??
                                                "",
                                        });
                                    }}
                                >
                                    <option value="">Chọn nguyên liệu</option>
                                    {activeIngredients.map((row) => (
                                        <option key={row.id} value={row.id}>
                                            {row.ten}
                                        </option>
                                    ))}
                                </ValidatedSelect>
                            </label>
                            <label className={field}>
                                Đơn vị nhập
                                <ValidatedSelect
                                    className={control}
                                    required
                                    value={line.unit}
                                    disabled={!item}
                                    onChange={(event) =>
                                        update(line.key, {
                                            unit: event.target.value,
                                        })
                                    }
                                >
                                    <option value="">Chọn đơn vị</option>
                                    {catalog.units
                                        .filter((row) =>
                                            validUnitIds.has(String(row.id)),
                                        )
                                        .map((row) => (
                                            <option key={row.id} value={row.id}>
                                                {row.ten}
                                            </option>
                                        ))}
                                </ValidatedSelect>
                            </label>
                            <label className={field}>
                                Số lượng
                                <ValidatedInput
                                    className={control}
                                    type="number"
                                    required
                                    min="0.0001"
                                    step="0.0001"
                                    value={line.quantity}
                                    onChange={(event) =>
                                        update(line.key, {
                                            quantity: event.target.value,
                                        })
                                    }
                                />
                            </label>
                            <label className={field}>
                                Đơn giá (VND)
                                <ValidatedInput
                                    className={control}
                                    type="number"
                                    required
                                    min="0"
                                    step="1"
                                    value={line.price}
                                    onChange={(event) =>
                                        update(line.key, {
                                            price: event.target.value,
                                        })
                                    }
                                />
                            </label>
                            {lines.length > 1 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="justify-self-start"
                                    onClick={() =>
                                        setLines((rows) =>
                                            rows.filter(
                                                (row) => row.key !== line.key,
                                            ),
                                        )
                                    }
                                >
                                    Bỏ dòng {index + 1}
                                </Button>
                            )}
                        </fieldset>
                    );
                })}
                <Button
                    type="button"
                    variant="outline"
                    className="justify-self-start"
                    onClick={() => {
                        const line = emptyLine(nextLine.current++);
                        setLines((rows) => [...rows, line]);
                    }}
                >
                    Thêm dòng nhập
                </Button>
                <label className={field}>
                    Ghi chú
                    <ValidatedTextarea
                        className="rounded-md border p-2"
                        maxLength={2000}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                    />
                </label>
            </fieldset>
            {(error || command.error) && (
                <p role="alert">{error || command.error?.message}</p>
            )}
            <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={command.isPending || stale}>
                    {draft ? "Lưu thay đổi" : "Lưu phiếu nháp"}
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    disabled={command.isPending}
                    onClick={onCancel}
                >
                    {stale ? "Quay lại phiếu đã tải lại" : "Bỏ qua"}
                </Button>
            </div>
        </form>
    );
}
