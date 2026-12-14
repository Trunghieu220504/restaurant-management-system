"use client";
import { ValidatedInput } from "@/components/ui/validated-control";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Send, Trash2, UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuantityStepper, money } from "@/components/ops/controls";
import { createRequestKey } from "@/lib/request-key";
import { MenuPhoto, menuPhotoSource } from "@/features/catalog/menu-photo";
import { type CatalogMenu, formatPrice } from "@/features/catalog/api";
import {
    type Availability,
    unavailableChoice,
    unavailableItem,
} from "@/features/catalog/availability";
import { quote, type Line } from "./batches";

const emptyDraft: Line[] = [];

export function OrderComposer({
    orderId,
    menu,
    availability,
    disabled,
    onSend,
    cartFields,
    submitLabel = "Gửi đợt món",
    submitDisabled = false,
    initialLines,
    onCartChange,
}: {
    orderId: number;
    menu: CatalogMenu | undefined;
    availability: Availability | undefined;
    disabled: boolean;
    onSend: (lines: Line[]) => Promise<boolean>;
    cartFields?: ReactNode;
    submitLabel?: string;
    submitDisabled?: boolean;
    initialLines?: Line[];
    onCartChange?: (lines: Line[]) => void;
}) {
    const [drafts, setDrafts] = useState<Record<number, Line[]>>(() =>
        initialLines ? { [orderId]: initialLines } : {},
    );
    const [menuGroup, setMenuGroup] = useState("");
    const [search, setSearch] = useState("");
    const [itemId, setItem] = useState("");
    const [variantId, setVariant] = useState("");
    const [options, setOptions] = useState<string[]>([]);
    const [quantity, setQuantity] = useState(1);
    const [note, setNote] = useState("");
    const [error, setError] = useState("");
    const [sending, setSending] = useState(false);
    const lock = useRef(false);
    const lines = drafts[orderId] ?? emptyDraft;
    const item = menu?.items.find((value) => value.id === itemId);
    const variant =
        item?.variants.find((value) => value.id === variantId) ??
        item?.variants.find((value) => value.active);
    const items =
        menu?.items.filter(
            (value) =>
                value.active &&
                menu.groups.some(
                    (group) => group.id === value.groupId && group.active,
                ),
        ) ?? [];
    const blocked = disabled || sending;
    const portions = lines.reduce((sum, line) => sum + line.quantity, 0);
    const dirty = Object.values(drafts).some((draft) => draft.length > 0);
    useEffect(() => {
        onCartChange?.(lines);
    }, [lines, onCartChange]);
    useEffect(() => {
        if (!dirty) return;
        function preventLoss(event: BeforeUnloadEvent) {
            event.preventDefault();
        }
        window.addEventListener("beforeunload", preventLoss);
        return () => window.removeEventListener("beforeunload", preventLoss);
    }, [dirty]);

    function choose(id: string) {
        setItem(id);
        setVariant("");
        setOptions([]);
        setQuantity(1);
        setNote("");
        setError("");
    }
    function editLine(id: string, next: number) {
        setDrafts((current) => ({
            ...current,
            [orderId]: (current[orderId] ?? [])
                .map((line) =>
                    line.id === id ? { ...line, quantity: next } : line,
                )
                .filter((line) => line.quantity > 0),
        }));
    }
    return (
        <div className="pos-composer grid min-w-0 gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(21rem,2fr)]">
            <section
                data-reveal-group
                className="min-w-0 space-y-4"
                aria-label="Thực đơn hôm nay"
            >
                <label className="grid gap-2 text-sm font-medium">
                    Tìm món
                    <input
                        className="min-h-11 min-w-0 w-full rounded-md border bg-background px-3"
                        placeholder="Tên hoặc mã món"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </label>
                <div className="menu-categories" aria-label="Danh mục thực đơn">
                    {[
                        { id: "", name: "Tất cả" },
                        ...(menu?.groups.filter((group) => group.active) ?? []),
                    ].map((group) => (
                        <button
                            key={group.id}
                            type="button"
                            aria-pressed={menuGroup === group.id}
                            onClick={() => setMenuGroup(group.id)}
                        >
                            {group.name}
                        </button>
                    ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    {items
                        .filter(
                            (value) =>
                                !menuGroup || value.groupId === menuGroup,
                        )
                        .filter((value) =>
                            `${value.name} ${value.code}`
                                .toLocaleLowerCase("vi")
                                .includes(search.toLocaleLowerCase("vi")),
                        )
                        .map((value) => {
                            const photo = menuPhotoSource(
                                value.id,
                                value.imageObjectKey,
                            );
                            const sold =
                                !availability ||
                                unavailableItem(availability, menu!, value);
                            const prices = value.variants
                                .filter((row) => row.active)
                                .map((row) => row.price);
                            return (
                                <button
                                    type="button"
                                    key={value.id}
                                    disabled={sold || blocked}
                                    aria-pressed={itemId === value.id}
                                    className="pos-menu-item flex min-w-0 gap-3 rounded-md border bg-card p-3 text-left disabled:opacity-50 aria-pressed:border-primary"
                                    onClick={() => choose(value.id)}
                                >
                                    {photo && (
                                        <div className="w-24 shrink-0">
                                            <MenuPhoto src={photo} />
                                        </div>
                                    )}
                                    <span className="min-w-0 break-words">
                                        <strong>
                                            {value.name}
                                            {sold ? " · Hết món" : ""}
                                        </strong>
                                        <span className="mt-1 block text-xs text-muted-foreground">
                                            {value.station === "BEP"
                                                ? "Bếp"
                                                : "Bar"}
                                        </span>
                                        <span className="mt-2 block text-sm font-semibold tabular-nums">
                                            {prices.length
                                                ? formatPrice(
                                                      Math.min(...prices),
                                                  )
                                                : "Chưa có giá bán"}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                </div>
                {items.length === 0 && <p>Chưa có món đang sử dụng.</p>}
                <form
                    className="grid gap-3 border-t pt-4 sm:grid-cols-2"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (
                            !menu ||
                            !item ||
                            !variant ||
                            blocked ||
                            !availability
                        )
                            return;
                        const choice = {
                            itemId: item.id,
                            variantId: variant.id,
                            options,
                        };
                        try {
                            if (unavailableChoice(availability, choice))
                                throw Error(
                                    "Lựa chọn hiện không thể bán. Hãy chọn lại món.",
                                );
                            if (portions + quantity > 20)
                                throw Error(
                                    "Một đợt tối đa 20 phần. Gửi đợt hiện tại trước khi thêm.",
                                );
                            const line: Line = {
                                ...choice,
                                ...quote(menu, choice),
                                id: createRequestKey(),
                                quantity,
                                note: note.trim(),
                            };
                            setDrafts((current) => ({
                                ...current,
                                [orderId]: [...(current[orderId] ?? []), line],
                            }));
                            setError("");
                            setNote("");
                        } catch (cause) {
                            setError(
                                cause instanceof Error
                                    ? cause.message
                                    : "Không thể thêm món.",
                            );
                        }
                    }}
                >
                    <label className="grid min-w-0 gap-1 text-sm">
                        Món
                        <select
                            aria-label="Món"
                            className="min-h-11 min-w-0 w-full rounded-md border bg-background p-2"
                            value={itemId}
                            disabled={blocked}
                            onChange={(event) => choose(event.target.value)}
                        >
                            <option value="">Chọn món</option>
                            {items.map((value) => (
                                <option key={value.id} value={value.id}>
                                    {value.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="grid min-w-0 gap-1 text-sm">
                        Size / biến thể
                        <select
                            aria-label="Size / biến thể"
                            className="min-h-11 min-w-0 w-full rounded-md border bg-background p-2"
                            value={variant?.id ?? ""}
                            disabled={blocked}
                            onChange={(event) => setVariant(event.target.value)}
                        >
                            {item?.variants
                                .filter((value) => value.active)
                                .map((value) => (
                                    <option key={value.id} value={value.id}>
                                        {value.name} ·{" "}
                                        {formatPrice(value.price)}
                                    </option>
                                ))}
                        </select>
                    </label>
                    {item?.optionGroups.map((assignment) => {
                        const group = menu?.optionGroups.find(
                            (value) =>
                                value.id === assignment.optionGroupId &&
                                value.active,
                        );
                        return (
                            group && (
                                <fieldset
                                    key={group.id}
                                    className="space-y-2 border-t pt-2 sm:col-span-2"
                                    disabled={blocked}
                                >
                                    <legend className="text-sm font-medium">
                                        {group.name} ({assignment.minSelections}
                                        –{assignment.maxSelections})
                                    </legend>
                                    {group.options
                                        .filter((value) => value.active)
                                        .map((value) => (
                                            <label
                                                key={value.id}
                                                className="flex min-h-11 items-center gap-2 text-sm"
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={options.includes(
                                                        value.id,
                                                    )}
                                                    onChange={(event) =>
                                                        setOptions(
                                                            event.target.checked
                                                                ? [
                                                                      ...options,
                                                                      value.id,
                                                                  ]
                                                                : options.filter(
                                                                      (id) =>
                                                                          id !==
                                                                          value.id,
                                                                  ),
                                                        )
                                                    }
                                                />
                                                {value.name} ·{" "}
                                                {formatPrice(value.extraPrice)}
                                            </label>
                                        ))}
                                </fieldset>
                            )
                        );
                    })}
                    <label className="grid min-w-0 gap-1 text-sm">
                        Số phần
                        <QuantityStepper
                            value={quantity}
                            onChange={setQuantity}
                            max={20}
                            disabled={blocked}
                        />
                    </label>
                    <label className="grid min-w-0 gap-1 text-sm">
                        Ghi chú
                        <ValidatedInput
                            aria-label="Ghi chú"
                            className="min-h-11 min-w-0 w-full rounded-md border bg-background px-3"
                            maxLength={500}
                            value={note}
                            disabled={blocked}
                            onChange={(event) => setNote(event.target.value)}
                        />
                    </label>
                    <Button
                        type="submit"
                        variant="outline"
                        disabled={blocked || !item || !variant || !availability}
                        className="sm:col-span-2"
                    >
                        <Plus size={16} />
                        Thêm vào đợt
                    </Button>
                </form>
            </section>
            <section
                data-reveal-group
                className="min-w-0 space-y-4 border-t pt-4 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-5"
                aria-label="Đợt món đang soạn"
            >
                <h3 className="flex items-center gap-2 text-lg font-semibold">
                    <UtensilsCrossed size={18} />
                    Đợt món đang soạn
                </h3>
                {cartFields}
                {error && (
                    <p
                        role="alert"
                        className="border-l-4 border-red-600 bg-red-50 p-3 text-sm"
                    >
                        {error}
                    </p>
                )}
                {lines.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        Chưa có món trong đợt này.
                    </p>
                )}
                <ul className="divide-y">
                    {lines.map((line) => (
                        <li key={line.id} className="space-y-3 py-3">
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <strong className="break-words text-sm">
                                        {line.label}
                                    </strong>
                                    {line.note && (
                                        <p className="text-xs text-muted-foreground">
                                            {line.note}
                                        </p>
                                    )}
                                    <p className="mt-1 text-sm tabular-nums">
                                        {money(line.unitPrice * line.quantity)}{" "}
                                        VND
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={blocked}
                                    aria-label={"Bỏ " + line.label}
                                    title="Bỏ món khỏi đợt"
                                    onClick={() => editLine(line.id, 0)}
                                >
                                    <Trash2 size={16} />
                                </Button>
                            </div>
                            <QuantityStepper
                                value={line.quantity}
                                onChange={(value) => editLine(line.id, value)}
                                max={Math.min(
                                    20,
                                    20 - portions + line.quantity,
                                )}
                                disabled={blocked}
                            />
                        </li>
                    ))}
                </ul>
                <div className="sticky bottom-0 z-10 space-y-3 border-t bg-background py-3">
                    <div className="flex justify-between gap-3">
                        <span>Tạm tính · {portions} phần</span>
                        <strong className="tabular-nums">
                            {money(
                                lines.reduce(
                                    (sum, line) =>
                                        sum + line.unitPrice * line.quantity,
                                    0,
                                ),
                            )}{" "}
                            VND
                        </strong>
                    </div>
                    <Button
                        className="min-h-11 w-full"
                        disabled={
                            blocked ||
                            submitDisabled ||
                            portions === 0 ||
                            portions > 20 ||
                            !availability
                        }
                        onClick={async () => {
                            if (
                                lock.current ||
                                blocked ||
                                submitDisabled ||
                                !availability
                            )
                                return;
                            try {
                                for (const line of lines) {
                                    const current = quote(menu!, line);
                                    if (
                                        current.unitPrice !== line.unitPrice ||
                                        current.label !== line.label
                                    )
                                        throw Error(
                                            "Giá hoặc lựa chọn đã thay đổi. Bỏ món và thêm lại để xác nhận.",
                                        );
                                }
                            } catch (cause) {
                                setError(
                                    cause instanceof Error
                                        ? cause.message
                                        : "Hãy chọn lại món.",
                                );
                                return;
                            }
                            if (
                                lines.some((line) =>
                                    unavailableChoice(availability, line),
                                )
                            ) {
                                setError(
                                    "Có món đã hết tạm. Đối chiếu lại đợt trước khi gửi.",
                                );
                                return;
                            }
                            lock.current = true;
                            setSending(true);
                            setError("");
                            const submittedOrder = orderId;
                            try {
                                if (await onSend(lines))
                                    setDrafts((current) => ({
                                        ...current,
                                        [submittedOrder]: [],
                                    }));
                            } finally {
                                lock.current = false;
                                setSending(false);
                            }
                        }}
                    >
                        <Send size={16} />
                        {sending ? "Đang gửi…" : submitLabel}
                    </Button>
                </div>
            </section>
        </div>
    );
}
