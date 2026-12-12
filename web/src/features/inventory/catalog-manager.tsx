"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRevealEditor } from "@/lib/use-reveal-editor";
import { Button } from "@/components/ui/button";
import {
    ValidatedInput,
    ValidatedSelect,
} from "@/components/ui/validated-control";
import { createInventoryApi, type InventoryCatalog } from "./api";

const field = "min-h-11 w-full rounded-md border bg-background px-3 py-2";
type Ingredient = InventoryCatalog["ingredients"][number];
type Supplier = InventoryCatalog["suppliers"][number];

function Field({ label, children }: { label: string; children: ReactNode }) {
    return (
        <label className="grid gap-1 text-sm font-medium">
            {label}
            {children}
        </label>
    );
}

export function InventoryCatalogManager({
    catalog,
    dayId,
    canManage,
    allowCreate = true,
    onSaved,
}: {
    catalog: InventoryCatalog;
    dayId: string | null;
    canManage: boolean;
    allowCreate?: boolean;
    onSaved: () => Promise<unknown>;
}) {
    const [section, setSection] = useState("ingredients");
    const [ingredient, setIngredient] = useState<
        Ingredient | null | undefined
    >();
    const [supplier, setSupplier] = useState<Supplier | null | undefined>();
    const [filter, setFilter] = useState("active");
    const [notice, setNotice] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const api = createInventoryApi();

    async function save(write: () => Promise<unknown>) {
        if (inFlight.current || !canManage) return;
        inFlight.current = true;
        setBusy(true);
        setError("");
        setNotice("");
        try {
            await write();
            setIngredient(undefined);
            setSupplier(undefined);
            setNotice("Đã lưu danh mục kho.");
            await onSaved();
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : "Không thể lưu danh mục kho.",
            );
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    }
    const visibleIngredients = catalog.ingredients.filter(
        (row) =>
            filter === "all" ||
            (filter === "archived" ? row.luuTru : !row.luuTru),
    );
    return (
        <div className="space-y-4 [&_button]:min-h-11 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-ring [&_button]:focus-visible:outline-offset-2">
            <h2 className="sr-only">Danh mục kho</h2>
            <div className="flex flex-wrap gap-2" aria-label="Danh mục kho">
                {[
                    ["ingredients", "Nguyên liệu"],
                    ["suppliers", "Nhà cung cấp"],
                    ["conversions", "Quy đổi"],
                ].map(([id, label]) => (
                    <Button
                        key={id}
                        variant={section === id ? "secondary" : "ghost"}
                        aria-pressed={section === id}
                        disabled={busy}
                        onClick={() => {
                            setSection(id);
                            setError("");
                            setNotice("");
                            setIngredient(undefined);
                            setSupplier(undefined);
                        }}
                    >
                        {label}
                    </Button>
                ))}
            </div>
            {notice && (
                <p role="status" className="rounded border bg-muted p-3">
                    {notice}
                </p>
            )}
            {error && (
                <p
                    role="alert"
                    className="rounded border border-destructive p-3 text-destructive"
                >
                    {error}
                </p>
            )}
            {canManage && !dayId && (
                <p className="rounded border p-3 text-sm">
                    Mở ngày bán để sửa nguyên liệu hoặc hệ số quy đổi. Vẫn có
                    thể sửa nhà cung cấp.
                </p>
            )}
            {section === "ingredients" && (
                <>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <Field label="Trạng thái nguyên liệu">
                            <ValidatedSelect
                                className={field}
                                value={filter}
                                onChange={(e) => setFilter(e.target.value)}
                            >
                                <option value="active">Đang dùng</option>
                                <option value="archived">Ngừng dùng</option>
                                <option value="all">Tất cả</option>
                            </ValidatedSelect>
                        </Field>
                        {canManage && allowCreate && (
                            <Button
                                disabled={busy || !dayId}
                                onClick={() => {
                                    setIngredient(null);
                                    setError("");
                                }}
                            >
                                Thêm nguyên liệu
                            </Button>
                        )}
                    </div>
                    <div className="overflow-x-auto rounded border bg-card">
                        <table className="w-full text-left text-sm">
                            <thead>
                                <tr className="border-b bg-muted">
                                    <th className="p-3">Mã / nguyên liệu</th>
                                    <th className="p-3">Đơn vị chuẩn</th>
                                    <th className="p-3">Chế độ</th>
                                    <th className="p-3">Trạng thái</th>
                                    {canManage && (
                                        <th className="p-3">Thao tác</th>
                                    )}
                                </tr>
                            </thead>
                            <tbody>
                                {visibleIngredients.map((row) => (
                                    <tr
                                        key={String(row.id)}
                                        className="border-b"
                                    >
                                        <th scope="row" className="p-3">
                                            <span className="block font-mono text-xs">
                                                {row.ma}
                                            </span>
                                            {row.ten}
                                        </th>
                                        <td className="p-3">
                                            {catalog.units.find(
                                                (unit) =>
                                                    String(unit.id) ===
                                                    String(row.donViChuanId),
                                            )?.ten ?? "Chưa rõ"}
                                        </td>
                                        <td className="p-3">
                                            {row.cheDo === "THEO_DOI_TON"
                                                ? "Theo dõi tồn"
                                                : "Tính khi mua"}
                                        </td>
                                        <td className="p-3">
                                            {row.luuTru
                                                ? "Ngừng dùng"
                                                : "Đang dùng"}
                                        </td>
                                        {canManage && (
                                            <td className="p-3">
                                                <div className="flex flex-wrap gap-2">
                                                    <Button
                                                        variant="outline"
                                                        disabled={
                                                            busy || !dayId
                                                        }
                                                        aria-label={`Sửa nguyên liệu ${row.ten}`}
                                                        onClick={() => {
                                                            setIngredient(row);
                                                            setError("");
                                                        }}
                                                    >
                                                        Sửa
                                                    </Button>
                                                    <Button
                                                        variant="outline"
                                                        disabled={
                                                            busy || !dayId
                                                        }
                                                        aria-label={`${row.luuTru ? "Khôi phục" : "Ngừng dùng"} ${row.ten}`}
                                                        onClick={() => {
                                                            setIngredient({
                                                                ...row,
                                                                luuTru: !row.luuTru,
                                                            });
                                                            setError("");
                                                        }}
                                                    >
                                                        {row.luuTru
                                                            ? "Khôi phục"
                                                            : "Ngừng dùng"}
                                                    </Button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {visibleIngredients.length === 0 && (
                        <p>Không có nguyên liệu trong bộ lọc này.</p>
                    )}
                    {canManage && ingredient !== undefined && (
                        <IngredientEditor
                            key={
                                String(ingredient?.id) +
                                String(ingredient?.luuTru)
                            }
                            item={ingredient}
                            catalog={catalog}
                            disabled={busy || !dayId}
                            onCancel={() => {
                                setIngredient(undefined);
                                setError("");
                            }}
                            onSubmit={(form) => {
                                if (!dayId) return;
                                void save(() =>
                                    api.saveIngredient(ingredient?.id ?? null, {
                                        dayId,
                                        code: String(form.get("code")).trim(),
                                        name: String(form.get("name")).trim(),
                                        baseUnitId: String(form.get("unit")),
                                        mode: String(form.get("mode")),
                                        archived: form.has("archived"),
                                    }),
                                );
                            }}
                        />
                    )}
                </>
            )}
            {section === "suppliers" && (
                <>
                    {canManage && allowCreate && (
                        <Button
                            disabled={busy}
                            onClick={() => {
                                setSupplier(null);
                                setError("");
                            }}
                        >
                            Thêm nhà cung cấp
                        </Button>
                    )}
                    <ul className="grid gap-3">
                        {catalog.suppliers.map((row) => (
                            <li
                                key={String(row.id)}
                                className="flex flex-wrap items-center justify-between gap-3 rounded border bg-card p-4"
                            >
                                <div className="min-w-0 break-words">
                                    <h3 className="font-semibold">{row.ten}</h3>
                                    <p>
                                        {row.dienThoai ||
                                            "Chưa có số điện thoại"}
                                    </p>
                                    <p>{row.diaChi}</p>
                                    <p className="text-sm text-muted-foreground">
                                        {row.hoatDong
                                            ? "Đang hoạt động"
                                            : "Ngừng hoạt động"}
                                    </p>
                                </div>
                                {canManage && (
                                    <Button
                                        variant="outline"
                                        disabled={busy}
                                        aria-label={`Sửa nhà cung cấp ${row.ten}`}
                                        onClick={() => {
                                            setSupplier(row);
                                            setError("");
                                        }}
                                    >
                                        Sửa
                                    </Button>
                                )}
                            </li>
                        ))}
                    </ul>
                    {catalog.suppliers.length === 0 && (
                        <p>Chưa có nhà cung cấp.</p>
                    )}
                    {canManage && supplier !== undefined && (
                        <SupplierEditor
                            key={String(supplier?.id)}
                            item={supplier}
                            disabled={busy}
                            onCancel={() => {
                                setSupplier(undefined);
                                setError("");
                            }}
                            onSubmit={(form) =>
                                void save(() =>
                                    api.saveSupplier(supplier?.id ?? null, {
                                        name: String(form.get("name")).trim(),
                                        phone:
                                            String(form.get("phone")).trim() ||
                                            null,
                                        address:
                                            String(
                                                form.get("address"),
                                            ).trim() || null,
                                        active: form.has("active"),
                                    }),
                                )
                            }
                        />
                    )}
                </>
            )}
            {section === "conversions" && (
                <ConversionEditor
                    catalog={catalog}
                    disabled={busy || !dayId || !canManage}
                    onSubmit={(ingredientId, unit, factor) => {
                        if (!dayId) return;
                        void save(() =>
                            api.saveConversion(ingredientId, unit, {
                                dayId,
                                factor,
                            }),
                        );
                    }}
                />
            )}
        </div>
    );
}

function Editor({
    title,
    disabled,
    onCancel,
    onSubmit,
    children,
}: {
    title: string;
    disabled: boolean;
    onCancel: () => void;
    onSubmit: (data: FormData) => void;
    children: ReactNode;
}) {
    const formRef = useRevealEditor();
    return (
        <form
            ref={formRef}
            tabIndex={-1}
            data-inline-editor
            aria-label={title}
            className="grid max-w-2xl gap-4 rounded-lg border bg-card p-4"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
                event.preventDefault();
                onSubmit(new FormData(event.currentTarget));
            }}
        >
            <h3 className="font-semibold">{title}</h3>
            <fieldset disabled={disabled} className="grid gap-3">
                {children}
                <div className="flex flex-wrap gap-2">
                    <Button type="submit">Lưu thay đổi</Button>
                    <Button type="button" variant="outline" onClick={onCancel}>
                        Hủy chỉnh sửa
                    </Button>
                </div>
            </fieldset>
        </form>
    );
}

function IngredientEditor({
    item,
    catalog,
    ...props
}: {
    item: Ingredient | null;
    catalog: InventoryCatalog;
    disabled: boolean;
    onCancel: () => void;
    onSubmit: (data: FormData) => void;
}) {
    return (
        <Editor
            title={item ? `Sửa nguyên liệu ${item.ten}` : "Thêm nguyên liệu"}
            {...props}
        >
            <Field label="Mã nguyên liệu">
                <ValidatedInput
                    className={field}
                    name="code"
                    required
                    maxLength={32}
                    defaultValue={item?.ma ?? ""}
                />
            </Field>
            <Field label="Tên nguyên liệu">
                <ValidatedInput
                    className={field}
                    name="name"
                    required
                    maxLength={150}
                    defaultValue={item?.ten ?? ""}
                />
            </Field>
            <Field label="Đơn vị chuẩn">
                <ValidatedSelect
                    className={field}
                    name="unit"
                    required
                    defaultValue={String(item?.donViChuanId ?? "")}
                >
                    <option value="">Chọn đơn vị</option>
                    {catalog.units.map((unit) => (
                        <option key={String(unit.id)} value={unit.id}>
                            {unit.ten} ({unit.ma})
                        </option>
                    ))}
                </ValidatedSelect>
            </Field>
            <Field label="Chế độ theo dõi">
                <ValidatedSelect
                    className={field}
                    name="mode"
                    defaultValue={item?.cheDo ?? "THEO_DOI_TON"}
                >
                    <option value="THEO_DOI_TON">Theo dõi tồn</option>
                    <option value="TINH_KHI_MUA">
                        Tính vào chi phí khi mua
                    </option>
                </ValidatedSelect>
            </Field>
            <label className="flex min-h-11 items-center gap-2">
                <ValidatedInput
                    type="checkbox"
                    name="archived"
                    defaultChecked={item?.luuTru ?? false}
                />
                Ngừng dùng nguyên liệu
            </label>
            <p className="text-sm text-muted-foreground">
                Không thể ngừng dùng hoặc đổi đơn vị/chế độ khi còn tồn hay đã
                có phát sinh. Thao tác không thay đổi phiếu nhập đã lưu.
            </p>
        </Editor>
    );
}

function SupplierEditor({
    item,
    ...props
}: {
    item: Supplier | null;
    disabled: boolean;
    onCancel: () => void;
    onSubmit: (data: FormData) => void;
}) {
    return (
        <Editor
            title={item ? `Sửa nhà cung cấp ${item.ten}` : "Thêm nhà cung cấp"}
            {...props}
        >
            <Field label="Tên nhà cung cấp">
                <ValidatedInput
                    className={field}
                    name="name"
                    required
                    maxLength={150}
                    defaultValue={item?.ten ?? ""}
                />
            </Field>
            <Field label="Số điện thoại">
                <ValidatedInput
                    className={field}
                    name="phone"
                    type="tel"
                    maxLength={32}
                    defaultValue={item?.dienThoai ?? ""}
                />
            </Field>
            <Field label="Địa chỉ">
                <ValidatedInput
                    className={field}
                    name="address"
                    maxLength={300}
                    defaultValue={item?.diaChi ?? ""}
                />
            </Field>
            <label className="flex min-h-11 items-center gap-2">
                <ValidatedInput
                    type="checkbox"
                    name="active"
                    defaultChecked={item?.hoatDong ?? true}
                />
                Đang hoạt động
            </label>
        </Editor>
    );
}

function ConversionEditor({
    catalog,
    disabled,
    onSubmit,
}: {
    catalog: InventoryCatalog;
    disabled: boolean;
    onSubmit: (ingredient: string, unit: string, factor: string) => void;
}) {
    const [ingredient, setIngredient] = useState("");
    const [unit, setUnit] = useState("");
    const [factor, setFactor] = useState("");
    const row = catalog.ingredients.find(
        (item) => String(item.id) === ingredient,
    );
    const conversion = catalog.conversions.find(
        (item) =>
            String(item.nguyenLieuId) === ingredient &&
            String(item.donViNhapId) === unit,
    );
    const baseUnit = catalog.units.find(
        (item) => String(item.id) === String(row?.donViChuanId),
    );
    const isBase = Boolean(row) && String(row?.donViChuanId) === unit;
    const value = isBase ? "1" : factor.replace(",", ".");
    const valid = /^\d{1,12}(?:\.\d{1,6})?$/.test(value) && Number(value) > 0;
    return (
        <form
            aria-label="Cấu hình quy đổi"
            className="grid max-w-2xl gap-4 rounded-lg border bg-card p-4"
            onSubmit={(e) => {
                e.preventDefault();
                if (ingredient && unit && valid && !disabled)
                    onSubmit(ingredient, unit, value);
            }}
        >
            <h3 className="font-semibold">Cấu hình hệ số quy đổi</h3>
            <fieldset disabled={disabled} className="grid gap-3">
                <Field label="Nguyên liệu quy đổi">
                    <ValidatedSelect
                        className={field}
                        required
                        value={ingredient}
                        onChange={(e) => {
                            setIngredient(e.target.value);
                            setUnit("");
                            setFactor("");
                        }}
                    >
                        <option value="">Chọn nguyên liệu</option>
                        {catalog.ingredients
                            .filter((item) => !item.luuTru)
                            .map((item) => (
                                <option key={String(item.id)} value={item.id}>
                                    {item.ten}
                                </option>
                            ))}
                    </ValidatedSelect>
                </Field>
                <Field label="Đơn vị nhập">
                    <ValidatedSelect
                        className={field}
                        required
                        value={unit}
                        onChange={(e) => {
                            const next = e.target.value;
                            setUnit(next);
                            const saved = catalog.conversions.find(
                                (item) =>
                                    String(item.nguyenLieuId) === ingredient &&
                                    String(item.donViNhapId) === next,
                            );
                            setFactor(saved ? String(saved.heSoVeChuan) : "");
                        }}
                    >
                        <option value="">Chọn đơn vị nhập</option>
                        {catalog.units.map((item) => (
                            <option key={String(item.id)} value={item.id}>
                                {item.ten}
                            </option>
                        ))}
                    </ValidatedSelect>
                </Field>
                {row && unit && (
                    <p>
                        Hệ số hiện tại:{" "}
                        {conversion
                            ? String(conversion.heSoVeChuan)
                            : "Chưa cấu hình"}
                        . 1 đơn vị nhập = {value || "…"} {baseUnit?.ten}.
                    </p>
                )}
                <Field label="Hệ số về đơn vị chuẩn">
                    <ValidatedInput
                        className={field}
                        inputMode="decimal"
                        value={isBase ? "1" : factor}
                        readOnly={isBase}
                        required
                        maxLength={19}
                        onChange={(e) => setFactor(e.target.value)}
                    />
                </Field>
                {factor && !valid && (
                    <p role="alert">
                        Nhập hệ số lớn hơn 0, tối đa 12 chữ số nguyên và 6 chữ
                        số thập phân.
                    </p>
                )}
                <p className="text-sm text-muted-foreground">
                    Hệ số mới áp dụng cho lần nhập tiếp theo; phiếu nhập đã lưu
                    giữ nguyên hệ số cũ. Đơn vị chuẩn luôn có hệ số 1.
                </p>
                <Button
                    className="justify-self-start"
                    disabled={!row || !unit || !valid}
                >
                    Lưu hệ số quy đổi
                </Button>
            </fieldset>
        </form>
    );
}
