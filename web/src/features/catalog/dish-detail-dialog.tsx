import { useEffect, useRef, type ReactNode } from "react";
import { CornerDownLeft, X } from "lucide-react";
import { formatPrice, type CatalogMenu, type MenuItem } from "./api";
import { isSoldOut, unavailableItem, type Availability } from "./availability";
import type { Editor } from "./catalog-editor";
import { MenuPhoto, menuPhotoSource } from "./menu-photo";
import s from "./dish-detail.module.css";

export function DishDetailDialog({
    item,
    menu,
    stock,
    stockError,
    manage,
    edit,
    onClose,
    onRemoveGroup,
    error,
    notice,
}: {
    item: MenuItem;
    menu: CatalogMenu;
    stock?: Availability;
    stockError: boolean;
    manage: boolean;
    edit: (value: Editor, label: string) => ReactNode;
    onClose: () => void;
    onRemoveGroup: (groupId: string) => void;
    error: string;
    notice: string;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const backdropPress = useRef(false);
    useEffect(() => {
        const element = dialog.current;
        if (!element) return;
        const opener = document.activeElement;
        const body = document.body;
        const previousOverflow = body.style.overflow;
        const previousPadding = body.style.paddingRight;
        const gutter = window.innerWidth - document.documentElement.clientWidth;
        if (gutter > 0)
            body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gutter}px`;
        body.style.overflow = "hidden";
        element.showModal();
        return () => {
            element.close();
            body.style.overflow = previousOverflow;
            body.style.paddingRight = previousPadding;
            if (opener instanceof HTMLElement && opener.isConnected)
                opener.focus({ preventScroll: true });
            else
                document
                    .getElementById("staff-content")
                    ?.focus({ preventScroll: true });
        };
    }, []);

    const group = menu.groups.find((group) => group.id === item.groupId);
    const active = item.active && group?.active;
    const unavailable = !!stock && unavailableItem(stock, menu, item);
    const selling = !!stock?.businessDayId && active && !unavailable;
    let status = "Đang bán";
    if (!active) status = "Ngừng sử dụng";
    else if (!stock) status = stockError ? "Chưa rõ trạng thái" : "Đang tải…";
    else if (!stock.businessDayId) status = "Chưa mở bán";
    else if (isSoldOut(stock, "ITEM", item.id)) status = "Đã hết";
    else if (unavailable) status = "Đã hết · biến thể hoặc tùy chọn";

    return (
        <dialog
            ref={dialog}
            className={s.dialog}
            aria-labelledby="dish-detail-title"
            onCancel={(event) => {
                event.preventDefault();
                onClose();
            }}
            onKeyDown={(event) => {
                if (event.key !== "Tab") return;
                const controls = Array.from(
                    event.currentTarget.querySelectorAll<HTMLElement>(
                        "button, a[href], input, select, textarea, [tabindex]",
                    ),
                ).filter(
                    (element) =>
                        element.tabIndex >= 0 &&
                        !element.matches(":disabled") &&
                        element.getClientRects().length > 0,
                );
                const first = controls[0];
                const last = controls.at(-1);
                if (
                    (event.shiftKey && document.activeElement === first) ||
                    (!event.shiftKey && document.activeElement === last)
                ) {
                    event.preventDefault();
                    (event.shiftKey ? last : first)?.focus();
                }
            }}
            onPointerDown={(event) => {
                backdropPress.current = event.target === event.currentTarget;
            }}
            onClick={(event) => {
                if (
                    event.target !== event.currentTarget ||
                    !backdropPress.current
                )
                    return;
                const bounds = event.currentTarget.getBoundingClientRect();
                if (
                    event.clientX < bounds.left ||
                    event.clientX > bounds.right ||
                    event.clientY < bounds.top ||
                    event.clientY > bounds.bottom
                )
                    onClose();
            }}
        >
            <div className={s.grabber} aria-hidden="true" />
            <header className={s.header}>
                <h2>Chi tiết món</h2>
                <button
                    type="button"
                    className={s.close}
                    aria-label="Đóng chi tiết món"
                    onClick={onClose}
                >
                    <X size={20} aria-hidden="true" />
                </button>
            </header>
            <div className={s.body}>
                <div className={s.photo}>
                    <MenuPhoto
                        src={menuPhotoSource(item.id, item.imageObjectKey)}
                        detailName={item.name}
                    />
                </div>
                <div className={s.info}>
                    <p className={s.meta}>
                        {group?.name} · Chế biến tại{" "}
                        {item.station === "BEP" ? "Bếp" : "Bar"}
                    </p>
                    <h3 id="dish-detail-title" className={s.name}>
                        {item.name}
                    </h3>
                    <p className={s.code}>Mã món: {item.code}</p>
                    <div className={s.priceStatus}>
                        <p className={s.price}>
                            {item.variants
                                .filter((variant) => variant.active)
                                .map((variant) => formatPrice(variant.price))
                                .join(" / ") || "Chưa có giá bán"}
                        </p>
                        <span className={s.status} data-selling={!!selling}>
                            {status}
                        </span>
                    </div>
                    {manage && (
                        <div className={s.actions}>
                            {edit({ kind: "item", existing: item }, "Sửa món")}
                            {item.active &&
                                edit(
                                    { kind: "archiveItem", existing: item },
                                    "Xóa món",
                                )}
                        </div>
                    )}
                    {error && (
                        <p role="alert" className={s.error}>
                            {error}
                        </p>
                    )}
                    {notice && <p role="status">{notice}</p>}
                    <section
                        className={s.section}
                        aria-label="Biến thể và giá bán"
                    >
                        <div className={s.sectionHeader}>
                            <h4>Biến thể &amp; giá bán</h4>
                            {edit(
                                { kind: "variant", itemId: item.id },
                                "Thêm biến thể",
                            )}
                        </div>
                        {item.variants.map((variant) => (
                            <div className={s.variant} key={variant.id}>
                                <div>
                                    {variant.name}
                                    <small>
                                        {variant.active
                                            ? "Đang sử dụng"
                                            : "Ngừng sử dụng"}
                                    </small>
                                </div>
                                <strong>{formatPrice(variant.price)}</strong>
                                {edit(
                                    {
                                        kind: "variant",
                                        itemId: item.id,
                                        existing: variant,
                                    },
                                    `Sửa biến thể ${variant.name}`,
                                )}
                            </div>
                        ))}
                        {!item.variants.length && (
                            <p className={s.empty}>Chưa có biến thể.</p>
                        )}
                    </section>
                    <section
                        className={s.section}
                        aria-label="Tùy chọn và topping"
                    >
                        <div className={s.sectionHeader}>
                            <h4>Tùy chọn &amp; topping của món</h4>
                            {edit(
                                { kind: "assignment", itemId: item.id },
                                "Gắn nhóm tùy chọn",
                            )}
                        </div>
                        {item.optionGroups.map((link) => {
                            const optionGroup = menu.optionGroups.find(
                                (group) => group.id === link.optionGroupId,
                            );
                            return (
                                <div
                                    className={s.optionGroup}
                                    key={link.optionGroupId}
                                >
                                    <strong>{optionGroup?.name}</strong>
                                    <p>
                                        Chọn {link.minSelections}–
                                        {link.maxSelections}
                                        {optionGroup?.options
                                            .filter((option) => option.active)
                                            .map(
                                                (option) =>
                                                    ` · ${option.name} (+${formatPrice(option.extraPrice)})`,
                                            )
                                            .join("")}
                                    </p>
                                    {manage && (
                                        <div className={s.actions}>
                                            {edit(
                                                {
                                                    kind: "assignment",
                                                    itemId: item.id,
                                                    existing: link,
                                                },
                                                "Sửa giới hạn",
                                            )}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onRemoveGroup(
                                                        link.optionGroupId,
                                                    )
                                                }
                                            >
                                                Gỡ nhóm
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {!item.optionGroups.length && (
                            <p className={s.empty}>
                                Món này chưa có tùy chọn hoặc topping.
                            </p>
                        )}
                    </section>
                </div>
            </div>
            <footer className={s.footer}>
                <span>
                    <CornerDownLeft size={16} aria-hidden="true" />
                    Đóng để tiếp tục xem thực đơn
                </span>
                <button type="button" className={s.primary} onClick={onClose}>
                    Đóng chi tiết
                </button>
            </footer>
        </dialog>
    );
}
