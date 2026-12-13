import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { MenuPhoto, menuPhotoSource } from "@/features/catalog/menu-photo";
import { maxGuestBatchPortions, maxGuestItemPortions } from "./order-limits";
import {
    money,
    type Dish,
    type Line,
    type Variant,
    type useGuestOrders,
} from "./use-guest-orders";
type Orders = ReturnType<typeof useGuestOrders>;
export type Edit = {
    dish: Dish;
    variant: Variant;
    line?: Line;
    revision: string;
};
export function DishEditor({
    edit,
    close,
    orders,
}: {
    edit: Edit;
    close: () => void;
    orders: Orders;
}) {
    const { dish, line, revision } = edit;
    const modal = useRef<HTMLDialogElement>(null);
    const [variant, setVariant] = useState(edit.variant);
    const [options, setOptions] = useState(line?.optionIds ?? []);
    const [note, setNote] = useState(line?.note ?? "");
    const [quantity, setQuantity] = useState(Number(line?.quantity ?? 1));
    const otherLines =
        orders.cart?.items.filter((item) => item.id !== line?.id) ?? [];
    const limit = Math.max(
        0,
        Math.min(
            maxGuestBatchPortions -
                otherLines.reduce(
                    (sum, item) => sum + Number(item.quantity),
                    0,
                ),
            maxGuestItemPortions -
                otherLines
                    .filter((item) => item.menuItemId === dish.id)
                    .reduce((sum, item) => sum + Number(item.quantity), 0),
        ),
    );
    useEffect(() => {
        const dialog = modal.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    const extras = dish.optionGroups
        .flatMap((g) => g.options)
        .filter((o) => options.includes(o.id));
    const valid =
        extras.length === options.length &&
        dish.optionGroups.every((g) => {
            const n = g.options.filter((o) => options.includes(o.id)).length;
            return n >= Number(g.min) && n <= Number(g.max);
        });
    const stale = !!line && orders.cart?.revision !== revision;
    return (
        <dialog
            className="qr-dialog"
            ref={modal}
            onCancel={close}
            aria-labelledby="edit-title"
        >
            <div className="qr-between">
                <h2 id="edit-title">{dish.name}</h2>
                <button className="qr-icon" aria-label="Đóng" onClick={close}>
                    <X />
                </button>
            </div>
            <MenuPhoto src={menuPhotoSource(dish.id, dish.imageObjectKey)} />
            <fieldset>
                <legend>Phân loại</legend>
                {dish.variants.map((v) => (
                    <label key={v.id}>
                        <input
                            type="radio"
                            disabled={v.soldOut}
                            checked={v.id === variant.id}
                            onChange={() => setVariant(v)}
                        />
                        {v.name} · {v.soldOut ? "Hết hàng" : money(v.price)}
                    </label>
                ))}
            </fieldset>
            {dish.optionGroups.map((g) => (
                <fieldset key={g.id}>
                    <legend>
                        {g.name} · Chọn {g.min}–{g.max}
                    </legend>
                    {g.options.map((o) => (
                        <label key={o.id}>
                            <input
                                type="checkbox"
                                checked={options.includes(o.id)}
                                onChange={(e) =>
                                    setOptions(
                                        e.target.checked
                                            ? [
                                                  ...options.filter(
                                                      (id) =>
                                                          Number(g.max) !== 1 ||
                                                          !g.options.some(
                                                              (v) =>
                                                                  v.id === id,
                                                          ),
                                                  ),
                                                  o.id,
                                              ]
                                            : options.filter(
                                                  (id) => id !== o.id,
                                              ),
                                    )
                                }
                            />
                            {o.name} · +{money(o.extraPrice)}
                        </label>
                    ))}
                </fieldset>
            ))}
            <label className="qr-note">
                Ghi chú cho {dish.name}
                <textarea
                    maxLength={2000}
                    placeholder="Ví dụ: ít đá, không hành"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                />
            </label>
            <div className="qr-between qr-detail-quantity">
                <span>Số lượng</span>
                <div className="qr-counter">
                    <button
                        type="button"
                        aria-label="Giảm số lượng"
                        disabled={quantity <= 1 || orders.disabled}
                        onClick={() => setQuantity((value) => value - 1)}
                    >
                        <Minus aria-hidden="true" size={18} />
                    </button>
                    <output aria-live="polite">{quantity}</output>
                    <button
                        type="button"
                        aria-label="Tăng số lượng"
                        disabled={quantity >= limit || orders.disabled}
                        onClick={() => setQuantity((value) => value + 1)}
                    >
                        <Plus aria-hidden="true" size={18} />
                    </button>
                </div>
            </div>
            {stale ? (
                <p role="alert">
                    Giỏ hàng đã thay đổi. Đóng và mở lại món để sửa.
                </p>
            ) : (
                orders.error && <p role="alert">{orders.error}</p>
            )}
            <button
                className="qr-primary"
                disabled={
                    !valid ||
                    variant.soldOut ||
                    orders.disabled ||
                    stale ||
                    quantity > limit
                }
                onClick={async () => {
                    if (
                        await orders.change(
                            {
                                id: line?.id ?? null,
                                menuItemId: dish.id,
                                variantId: variant.id,
                                quantity,
                                optionIds: options,
                                note,
                            },
                            revision,
                        )
                    )
                        close();
                }}
            >
                {line ? "Lưu thay đổi" : "Thêm vào giỏ"} ·{" "}
                {money(
                    (Number(variant.price) +
                        extras.reduce((s, o) => s + Number(o.extraPrice), 0)) *
                        quantity,
                )}
            </button>
        </dialog>
    );
}

export function GuestCheckout({
    orders,
    items,
    back,
    open,
    sent,
}: {
    orders: Orders;
    items: Map<string, Dish>;
    back: () => void;
    open: (edit: Edit) => void;
    sent: () => void;
}) {
    const { cart, disabled, busy, change } = orders;
    if (!cart) return <p>Đang tải giỏ hàng…</p>;
    if (!cart.items.length)
        return (
            <div className="qr-empty">
                <h2>Giỏ hàng của bạn đang trống.</h2>
                <p>Tạm tính 0 đ</p>
                <button className="qr-primary" onClick={back}>
                    Khám phá thực đơn
                </button>
            </div>
        );
    const count = cart.items.reduce((n, i) => n + Number(i.quantity), 0);
    const available = (line: Line) =>
        items
            .get(line.menuItemId)
            ?.variants.find((v) => v.id === line.variantId && !v.soldOut);
    return (
        <>
            {orders.error && (
                <p className="qr-alert" role="alert">
                    {orders.error}
                </p>
            )}
            {cart.items.map((line) => {
                const dish = items.get(line.menuItemId),
                    variant = available(line),
                    n = Number(line.quantity);
                const limit =
                    count >= maxGuestBatchPortions ||
                    cart.items
                        .filter((i) => i.menuItemId === line.menuItemId)
                        .reduce((s, i) => s + Number(i.quantity), 0) >=
                        maxGuestItemPortions;
                const update = (quantity: number) =>
                    void change({
                        id: line.id,
                        menuItemId: line.menuItemId,
                        variantId: line.variantId,
                        optionIds: line.optionIds,
                        note: line.note,
                        quantity,
                    });
                return (
                    <article className="qr-row" key={line.id}>
                        <MenuPhoto
                            src={menuPhotoSource(
                                line.menuItemId,
                                dish?.imageObjectKey,
                            )}
                        />
                        <div className="qr-grow">
                            <div className="qr-between">
                                <h3>{line.name}</h3>
                                <strong>
                                    {money(n * Number(line.unitPrice))}
                                </strong>
                            </div>
                            <small>
                                {[line.variant, ...line.options].join(" · ")} ·{" "}
                                {money(line.unitPrice)}
                            </small>
                            {line.note && <p>{line.note}</p>}
                            {!dish || !variant ? (
                                <p role="alert">Món đã hết hoặc ngừng bán.</p>
                            ) : (
                                <button
                                    className="qr-link"
                                    disabled={disabled}
                                    onClick={() =>
                                        open({
                                            dish,
                                            variant,
                                            line,
                                            revision: cart.revision,
                                        })
                                    }
                                >
                                    Tùy chọn & ghi chú
                                </button>
                            )}
                            <div className="qr-between">
                                <div className="qr-counter">
                                    <button
                                        disabled={disabled}
                                        aria-label={
                                            "Giảm số lượng " + line.name
                                        }
                                        onClick={() => update(n - 1)}
                                    >
                                        <Minus size={16} />
                                    </button>
                                    <b>{n}</b>
                                    <button
                                        disabled={disabled || !variant || limit}
                                        aria-label={
                                            "Tăng số lượng " + line.name
                                        }
                                        onClick={() => update(n + 1)}
                                    >
                                        <Plus size={16} />
                                    </button>
                                </div>
                                <button
                                    disabled={disabled}
                                    className="qr-icon"
                                    aria-label={"Xóa " + line.name}
                                    onClick={() => update(0)}
                                >
                                    <Trash2 size={18} />
                                </button>
                            </div>
                        </div>
                    </article>
                );
            })}
            <button className="qr-link" onClick={back}>
                + Tiếp tục chọn món
            </button>
            <div className="qr-confirm">
                <div className="qr-between">
                    <span>Tạm tính · {count} phần</span>
                    <strong>{money(cart.total)}</strong>
                </div>
                <button
                    className="qr-primary"
                    disabled={disabled || cart.items.some((i) => !available(i))}
                    onClick={async () => {
                        if (await change(null)) sent();
                    }}
                >
                    {busy ? "Đang xử lý…" : "Xác nhận đặt món"}
                </button>
            </div>
        </>
    );
}
