"use client";
import {
    ValidatedInput,
    ValidatedSelect,
} from "@/components/ui/validated-control";

import {
    cloneElement,
    useEffect,
    useId,
    useRef,
    useState,
    type ReactElement,
} from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    CatalogError,
    describeCatalogError,
    type Assignment,
    type CatalogChange,
    type CatalogMenu,
    type MenuGroup,
    type MenuItem,
    type MenuOption,
    type MenuVariant,
    type OptionGroup,
} from "./api";
import { integerValue, requiredText, selectionLimits } from "./validation";
import styles from "./catalog.module.css";

export type Editor =
    | { kind: "group"; existing?: MenuGroup }
    | { kind: "item"; existing?: MenuItem; groupId?: string }
    | { kind: "archiveItem"; existing: MenuItem }
    | { kind: "archiveGroup"; existing: MenuGroup }
    | { kind: "archiveOptionGroup"; existing: OptionGroup }
    | { kind: "archiveOption"; existing: MenuOption }
    | { kind: "variant"; itemId: string; existing?: MenuVariant }
    | { kind: "optionGroup"; existing?: OptionGroup }
    | { kind: "option"; groupId: string; existing?: MenuOption }
    | { kind: "assignment"; itemId: string; existing?: Assignment };

const titles = {
    group: "nhóm món",
    item: "món ăn",
    archiveItem: "món ăn",
    archiveGroup: "nhóm món",
    archiveOptionGroup: "nhóm tùy chọn",
    archiveOption: "lựa chọn",
    variant: "biến thể",
    optionGroup: "nhóm tùy chọn",
    option: "lựa chọn",
    assignment: "nhóm cho món",
};

function Field({
    label,
    children,
    hint,
}: {
    label: string;
    children: ReactElement<{
        id?: string;
        "aria-label"?: string;
        "aria-describedby"?: string;
    }>;
    hint?: string;
}) {
    const id = useId();
    return (
        <div className={styles.field}>
            <label htmlFor={id}>{label}</label>
            {cloneElement(children, {
                id,
                "aria-label": label,
                "aria-describedby": hint ? `${id}-hint` : undefined,
            })}
            {hint && <small id={`${id}-hint`}>{hint}</small>}
        </div>
    );
}

export function CatalogEditor({
    editor,
    menu,
    onClose,
    onSave,
}: {
    editor: Editor;
    menu: CatalogMenu;
    onClose: () => void;
    onSave: (change: CatalogChange, editor: Editor) => Promise<void>;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const archiveCancel = useRef<HTMLButtonElement>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const assigned =
        editor.kind === "assignment"
            ? (menu.items.find((item) => item.id === editor.itemId)
                  ?.optionGroups ?? [])
            : [];
    const availableOptionGroups = menu.optionGroups.filter(
        (group) =>
            (editor.kind === "assignment" &&
                editor.existing?.optionGroupId === group.id) ||
            (group.active &&
                group.options.some((option) => option.active) &&
                !assigned.some((link) => link.optionGroupId === group.id)),
    );
    const [optionGroupId, setOptionGroupId] = useState(
        editor.kind === "assignment"
            ? (editor.existing?.optionGroupId ??
                  availableOptionGroups[0]?.id ??
                  "")
            : "",
    );
    const selectedOptionGroup = menu.optionGroups.find(
        (group) => group.id === optionGroupId,
    );
    const availableOptions =
        selectedOptionGroup?.options.filter((option) => option.active).length ??
        0;
    const existing = editor.existing;
    const [minimum, setMinimum] = useState(
        editor.kind === "assignment"
            ? (editor.existing?.minSelections ?? 0)
            : 0,
    );
    const archive =
        editor.kind === "archiveItem" ||
        editor.kind === "archiveGroup" ||
        editor.kind === "archiveOptionGroup" ||
        editor.kind === "archiveOption";
    const archiveLabel =
        editor.kind === "archiveItem" ? "món" : titles[editor.kind];
    const title = archive
        ? `Xóa ${archiveLabel} ${editor.existing.name}`
        : `${existing ? "Chỉnh sửa" : editor.kind === "assignment" ? "Gắn" : "Thêm"} ${titles[editor.kind]}`;

    useEffect(() => {
        const element = dialog.current;
        if (element && !element.open) element.showModal();
        archiveCancel.current?.focus();
        return () => {
            element?.close();
        };
    }, []);

    function buildChange(data: FormData): CatalogChange {
        const name = () => requiredText(data.get("name"), "Tên");
        const code = () => {
            const value = requiredText(data.get("code"), "Mã", 50);
            if (!/^[A-Za-z0-9_-]+$/.test(value))
                throw new Error(
                    "Mã chỉ gồm chữ không dấu, số, dấu gạch ngang hoặc gạch dưới.",
                );
            return value;
        };
        const lifecycle =
            existing && "version" in existing
                ? {
                      version: existing.version,
                      active: data.get("active") === "on",
                  }
                : {};
        const method = existing ? "PUT" : "POST";
        switch (editor.kind) {
            case "group":
                return {
                    method,
                    path: `groups${editor.existing ? `/${editor.existing.id}` : ""}`,
                    body: {
                        name: name(),
                        sortOrder: integerValue(
                            data.get("sortOrder"),
                            "Thứ tự",
                            0,
                            2147483647,
                        ),
                        ...lifecycle,
                    },
                };
            case "item":
                return {
                    method,
                    path: `items${editor.existing ? `/${editor.existing.id}` : ""}`,
                    body: {
                        name: name(),
                        code: code(),
                        groupId: requiredText(data.get("groupId"), "Nhóm món"),
                        station: requiredText(
                            data.get("station"),
                            "Trạm chế biến",
                        ),
                        ...(!existing && {
                            initialVariant: {
                                code: "STD",
                                name: "Tiêu chuẩn",
                                price: integerValue(
                                    data.get("price"),
                                    "Giá bán",
                                ),
                            },
                        }),
                        ...lifecycle,
                    },
                };
            case "archiveItem": {
                const { id, groupId, code, name, station, version } =
                    editor.existing;
                return {
                    method: "PUT",
                    path: `items/${id}`,
                    body: {
                        groupId,
                        code,
                        name,
                        station,
                        version,
                        active: false,
                    },
                };
            }
            case "archiveGroup": {
                const { id, name, sortOrder, version } = editor.existing;
                return {
                    method: "PUT",
                    path: `groups/${id}`,
                    body: { name, sortOrder, version, active: false },
                };
            }
            case "archiveOptionGroup": {
                const { id, name, type, version } = editor.existing;
                return {
                    method: "PUT",
                    path: `option-groups/${id}`,
                    body: { name, type, version, active: false },
                };
            }
            case "archiveOption": {
                const { id, optionGroupId, name, extraPrice, version } =
                    editor.existing;
                return {
                    method: "PUT",
                    path: `option-groups/${optionGroupId}/options/${id}`,
                    body: { name, extraPrice, version, active: false },
                };
            }
            case "variant":
                return {
                    method,
                    path: `items/${editor.itemId}/variants${editor.existing ? `/${editor.existing.id}` : ""}`,
                    body: {
                        name: name(),
                        code: code(),
                        price: integerValue(data.get("price"), "Giá bán"),
                        ...lifecycle,
                    },
                };
            case "optionGroup":
                return {
                    method,
                    path: `option-groups${editor.existing ? `/${editor.existing.id}` : ""}`,
                    body: {
                        name: name(),
                        type: requiredText(data.get("type"), "Loại nhóm"),
                        ...lifecycle,
                    },
                };
            case "option":
                return {
                    method,
                    path: `option-groups/${editor.groupId}/options${editor.existing ? `/${editor.existing.id}` : ""}`,
                    body: {
                        name: name(),
                        extraPrice: integerValue(
                            data.get("extraPrice"),
                            "Giá cộng thêm",
                        ),
                        ...lifecycle,
                    },
                };
            case "assignment": {
                if (!optionGroupId)
                    throw new Error(
                        "Hãy tạo nhóm và ít nhất một lựa chọn trước khi gắn vào món.",
                    );
                return {
                    method: "PUT",
                    path: `items/${editor.itemId}/option-groups/${optionGroupId}`,
                    body: selectionLimits(
                        integerValue(data.get("minSelections"), "Tối thiểu"),
                        integerValue(data.get("maxSelections"), "Tối đa", 1),
                        availableOptions,
                    ),
                };
            }
        }
    }

    return (
        <dialog
            ref={dialog}
            className={styles.dialog}
            aria-labelledby="catalog-editor-title"
            onCancel={(event) => {
                event.preventDefault();
                if (!saving) onClose();
            }}
        >
            <div className={styles.dialogHeader}>
                <h2 id="catalog-editor-title">{title}</h2>
                <button
                    type="button"
                    className={styles.iconButton}
                    onClick={onClose}
                    disabled={saving}
                    aria-label="Đóng biểu mẫu"
                >
                    <X size={20} />
                </button>
            </div>
            <form
                onSubmit={async (event) => {
                    event.preventDefault();
                    setError("");
                    let change: CatalogChange;
                    try {
                        change = buildChange(new FormData(event.currentTarget));
                    } catch (failure) {
                        setError(
                            failure instanceof Error
                                ? failure.message
                                : "Kiểm tra thông tin đã nhập.",
                        );
                        return;
                    }
                    setSaving(true);
                    try {
                        await onSave(change, editor);
                    } catch (failure) {
                        setError(
                            failure instanceof CatalogError
                                ? describeCatalogError(failure)
                                : describeCatalogError(failure),
                        );
                        setSaving(false);
                    }
                }}
            >
                <fieldset className={styles.formFields} disabled={saving}>
                    {archive && (
                        <p>
                            {editor.kind === "archiveItem"
                                ? "Món sẽ được gỡ khỏi thực đơn bán hàng và chuyển sang mục Ngừng dùng."
                                : "Mục này sẽ được chuyển sang trạng thái Ngừng sử dụng trong thực đơn."}{" "}
                            Dữ liệu đơn hàng trước đây được lưu để tra cứu.
                        </p>
                    )}
                    {editor.kind !== "assignment" && !archive && (
                        <Field label={`Tên ${titles[editor.kind]}`}>
                            <ValidatedInput
                                name="name"
                                required
                                maxLength={200}
                                defaultValue={
                                    existing && "name" in existing
                                        ? existing.name
                                        : ""
                                }
                                autoFocus
                            />
                        </Field>
                    )}
                    {(editor.kind === "item" || editor.kind === "variant") && (
                        <Field
                            label={
                                editor.kind === "item"
                                    ? "Mã món"
                                    : "Mã biến thể"
                            }
                            hint="Chữ không dấu, số, gạch ngang hoặc gạch dưới. Tối đa 50 ký tự."
                        >
                            <ValidatedInput
                                name="code"
                                required
                                maxLength={50}
                                pattern="[A-Za-z0-9_\-]+"
                                title="Mã chỉ gồm chữ không dấu, số, dấu gạch ngang (-) hoặc gạch dưới (_)."
                                defaultValue={editor.existing?.code ?? ""}
                            />
                        </Field>
                    )}
                    {editor.kind === "group" && (
                        <Field label="Thứ tự hiển thị">
                            <ValidatedInput
                                name="sortOrder"
                                type="number"
                                min={0}
                                max={2147483647}
                                step={1}
                                required
                                defaultValue={editor.existing?.sortOrder ?? 0}
                            />
                        </Field>
                    )}
                    {editor.kind === "item" && (
                        <>
                            <Field label="Nhóm món">
                                <ValidatedSelect
                                    name="groupId"
                                    required
                                    defaultValue={
                                        editor.existing?.groupId ??
                                        editor.groupId ??
                                        menu.groups.find(
                                            (group) => group.active,
                                        )?.id ??
                                        ""
                                    }
                                >
                                    {menu.groups
                                        .filter(
                                            (group) =>
                                                group.active ||
                                                group.id ===
                                                    editor.existing?.groupId,
                                        )
                                        .map((group) => (
                                            <option
                                                key={group.id}
                                                value={group.id}
                                            >
                                                {group.name}
                                                {!group.active
                                                    ? " (ngừng sử dụng)"
                                                    : ""}
                                            </option>
                                        ))}
                                </ValidatedSelect>
                            </Field>
                            <Field label="Trạm chế biến">
                                <select
                                    name="station"
                                    defaultValue={
                                        editor.existing?.station ?? "BEP"
                                    }
                                >
                                    <option value="BEP">Bếp</option>
                                    <option value="BAR">Bar</option>
                                </select>
                            </Field>
                            {!existing && (
                                <Field label="Giá biến thể tiêu chuẩn (đ)">
                                    <ValidatedInput
                                        type="number"
                                        name="price"
                                        min="0"
                                        step="1"
                                        required
                                    />
                                </Field>
                            )}
                        </>
                    )}
                    {editor.kind === "variant" && (
                        <Field
                            label="Giá bán (đ)"
                            hint="Giá đầy đủ của biến thể, đơn vị đồng."
                        >
                            <ValidatedInput
                                name="price"
                                type="number"
                                min={0}
                                max={Number.MAX_SAFE_INTEGER}
                                step={1}
                                required
                                defaultValue={editor.existing?.price ?? ""}
                            />
                        </Field>
                    )}
                    {editor.kind === "optionGroup" && (
                        <Field label="Loại nhóm">
                            <select
                                name="type"
                                defaultValue={
                                    editor.existing?.type ?? "TOPPING"
                                }
                            >
                                <option value="TOPPING">Topping</option>
                                <option value="TUY_CHON">Tùy chọn</option>
                            </select>
                        </Field>
                    )}
                    {editor.kind === "option" && (
                        <Field
                            label="Giá cộng thêm (đ)"
                            hint="Nhập 0 cho lựa chọn không tính thêm tiền."
                        >
                            <ValidatedInput
                                name="extraPrice"
                                type="number"
                                min={0}
                                max={Number.MAX_SAFE_INTEGER}
                                step={1}
                                required
                                defaultValue={editor.existing?.extraPrice ?? 0}
                            />
                        </Field>
                    )}
                    {editor.kind === "assignment" && (
                        <>
                            <Field label="Nhóm tùy chọn / topping">
                                <ValidatedSelect
                                    value={optionGroupId}
                                    onChange={(event) =>
                                        setOptionGroupId(event.target.value)
                                    }
                                    required
                                    disabled={!!existing}
                                    autoFocus
                                >
                                    {!availableOptionGroups.length && (
                                        <option value="">
                                            Chưa có nhóm phù hợp
                                        </option>
                                    )}
                                    {availableOptionGroups.map((group) => (
                                        <option key={group.id} value={group.id}>
                                            {group.name}
                                        </option>
                                    ))}
                                </ValidatedSelect>
                            </Field>
                            <p className={styles.hint}>
                                {availableOptionGroups.length
                                    ? `Nhóm có ${availableOptions} lựa chọn đang sử dụng. Nhập tối thiểu 0 nếu khách không bắt buộc chọn.`
                                    : "Tạo nhóm và thêm lựa chọn tại mục Tùy chọn & topping trước khi gắn vào món."}
                            </p>
                            <div className={styles.twoColumns}>
                                <Field label="Số lựa chọn tối thiểu">
                                    <ValidatedInput
                                        name="minSelections"
                                        onChange={(event) =>
                                            setMinimum(
                                                event.currentTarget
                                                    .valueAsNumber,
                                            )
                                        }
                                        type="number"
                                        required
                                        min={0}
                                        max={availableOptions}
                                        step={1}
                                        defaultValue={
                                            editor.existing?.minSelections ?? 0
                                        }
                                    />
                                </Field>
                                <Field label="Số lựa chọn tối đa">
                                    <ValidatedInput
                                        name="maxSelections"
                                        type="number"
                                        required
                                        min={
                                            Number.isFinite(minimum)
                                                ? Math.max(1, minimum)
                                                : 1
                                        }
                                        max={availableOptions || 1}
                                        step={1}
                                        defaultValue={
                                            editor.existing?.maxSelections ?? 1
                                        }
                                    />
                                </Field>
                            </div>
                        </>
                    )}
                    {!archive && existing && "active" in existing && (
                        <label className={styles.checkbox}>
                            <input
                                name="active"
                                type="checkbox"
                                defaultChecked={existing.active}
                            />
                            <span>
                                Đang sử dụng
                                <small>
                                    Bỏ chọn để ngừng sử dụng trong thực đơn.
                                </small>
                            </span>
                        </label>
                    )}
                </fieldset>
                {error && (
                    <p role="alert" className={styles.error}>
                        {error}
                    </p>
                )}
                <div className={styles.dialogFooter}>
                    <button
                        type="button"
                        className={styles.secondary}
                        disabled={saving}
                        onClick={onClose}
                        ref={archive ? archiveCancel : undefined}
                    >
                        Hủy
                    </button>
                    {archive ? (
                        <Button
                            type="submit"
                            variant="destructive"
                            disabled={saving}
                        >
                            {saving
                                ? "Đang xóa…"
                                : `Xác nhận xóa ${archiveLabel}`}
                        </Button>
                    ) : (
                        <button
                            type="submit"
                            className={styles.primary}
                            disabled={
                                saving ||
                                (editor.kind === "assignment" && !optionGroupId)
                            }
                        >
                            {saving ? "Đang lưu…" : "Lưu"}
                        </button>
                    )}
                </div>
            </form>
        </dialog>
    );
}
