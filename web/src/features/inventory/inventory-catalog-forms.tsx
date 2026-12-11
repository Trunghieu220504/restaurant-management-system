import { Fragment, useState, type FormEvent } from "react";
import type { InventoryCatalog } from "./api";
import { Button } from "@/components/ui/button";
import {
    ValidatedInput,
    ValidatedSelect,
} from "@/components/ui/validated-control";
import { useOperationCommand } from "@/features/operations/operation-request";

const field = "grid min-w-0 gap-1";
const input = "min-h-11 rounded-md border px-3";
const dimensions = {
    KHOI_LUONG: "Khối lượng",
    THE_TICH: "Thể tích",
    DEM: "Số đếm",
};
export const inventoryModes: Record<string, string> = {
    THEO_DOI_TON: "Theo dõi tồn",
    TINH_KHI_MUA: "Tính chi phí khi mua",
};
const value = (data: FormData, name: string) =>
    String(data.get(name) ?? "").trim();

export function InventoryCatalogForms({
    catalog,
    dayId,
    refresh,
}: {
    catalog: InventoryCatalog;
    dayId: string | null;
    refresh: () => Promise<unknown>;
}) {
    return (
        <div className="grid gap-3 lg:grid-cols-3">
            <CatalogForm
                title="Đơn vị tính"
                action="Tạo đơn vị"
                success="Đã tạo đơn vị tính thành công."
                path="units"
                refresh={refresh}
                fields={(data) => ({
                    code: value(data, "code"),
                    name: value(data, "name"),
                    dimension: value(data, "dimension"),
                })}
            >
                <label className={field}>
                    Mã đơn vị
                    <ValidatedInput
                        className={input}
                        name="code"
                        required
                        maxLength={32}
                    />
                </label>
                <label className={field}>
                    Tên đơn vị
                    <ValidatedInput
                        className={input}
                        name="name"
                        required
                        maxLength={150}
                    />
                </label>
                <label className={field}>
                    Loại đại lượng
                    <ValidatedSelect
                        className={input}
                        name="dimension"
                        required
                    >
                        {Object.entries(dimensions).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </ValidatedSelect>
                </label>
            </CatalogForm>
            <CatalogForm
                title="Nhà cung cấp"
                action="Tạo nhà cung cấp"
                success="Đã tạo nhà cung cấp thành công."
                path="suppliers"
                refresh={refresh}
                fields={(data) => ({
                    name: value(data, "name"),
                    phone: value(data, "phone") || null,
                    address: value(data, "address") || null,
                    active: true,
                })}
            >
                <label className={field}>
                    Tên nhà cung cấp
                    <ValidatedInput
                        className={input}
                        name="name"
                        required
                        maxLength={150}
                    />
                </label>
                <label className={field}>
                    Điện thoại
                    <ValidatedInput
                        className={input}
                        name="phone"
                        type="tel"
                        maxLength={32}
                    />
                </label>
                <label className={field}>
                    Địa chỉ
                    <ValidatedInput
                        className={input}
                        name="address"
                        maxLength={300}
                    />
                </label>
            </CatalogForm>
            <CatalogForm
                title="Nguyên liệu"
                action="Tạo nguyên liệu"
                success="Đã tạo nguyên liệu thành công."
                path="ingredients"
                refresh={refresh}
                disabled={!dayId || catalog.units.length === 0}
                fields={(data) => ({
                    dayId,
                    code: value(data, "code"),
                    name: value(data, "name"),
                    baseUnitId: value(data, "unit"),
                    mode: value(data, "mode"),
                    archived: false,
                })}
            >
                {!dayId && <p>Cần mở ngày bán để tạo nguyên liệu.</p>}
                {dayId && !catalog.units.length && (
                    <p>Tạo đơn vị tính trước khi thêm nguyên liệu.</p>
                )}
                <label className={field}>
                    Mã nguyên liệu
                    <ValidatedInput
                        className={input}
                        name="code"
                        required
                        maxLength={32}
                    />
                </label>
                <label className={field}>
                    Tên nguyên liệu
                    <ValidatedInput
                        className={input}
                        name="name"
                        required
                        maxLength={150}
                    />
                </label>
                <label className={field}>
                    Đơn vị chuẩn
                    <ValidatedSelect
                        className={input}
                        name="unit"
                        required
                        defaultValue=""
                    >
                        <option value="" disabled>
                            Chọn đơn vị
                        </option>
                        {catalog.units.map((unit) => (
                            <option key={unit.id} value={unit.id}>
                                {unit.ten}
                            </option>
                        ))}
                    </ValidatedSelect>
                </label>
                <label className={field}>
                    Chế độ tồn
                    <ValidatedSelect className={input} name="mode" required>
                        {Object.entries(inventoryModes).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </ValidatedSelect>
                </label>
            </CatalogForm>
        </div>
    );
}

function CatalogForm({
    title,
    action,
    success,
    path,
    refresh,
    disabled,
    fields,
    children,
}: {
    title: string;
    action: string;
    success: string;
    path: string;
    refresh: () => Promise<unknown>;
    disabled?: boolean;
    fields: (data: FormData) => Record<string, unknown>;
    children: React.ReactNode;
}) {
    const command = useOperationCommand(refresh);
    const [version, resetFields] = useState(0);
    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (disabled || command.isPending) return;
        const form = event.currentTarget;
        command.mutate(
            {
                path: "/api/inventory/" + path,
                body: fields(new FormData(form)),
            },
            {
                onSuccess: (ok) => {
                    if (ok) resetFields((current) => current + 1);
                },
            },
        );
    }
    return (
        <form
            onSubmit={submit}
            onChange={() => {
                if (command.data) command.reset();
            }}
            onInvalid={() => {
                if (command.data) command.reset();
            }}
            className="min-w-0 rounded-md border bg-card p-3"
        >
            <fieldset
                className="grid min-w-0 gap-2"
                disabled={disabled || command.isPending}
            >
                <legend className="mb-2 font-semibold">{title}</legend>
                <Fragment key={version}>{children}</Fragment>
                <Button type="submit" className="justify-self-start">
                    {command.isPending ? "Đang tạo…" : action}
                </Button>
            </fieldset>
            {command.error && <p role="alert">{command.error.message}</p>}
            {command.data && <p role="status">{success}</p>}
        </form>
    );
}
