"use client";
import { useEffect, useRef, useState } from "react";
import {
    ChefHat,
    Plus,
    ReceiptText,
    Search,
    ShoppingBag,
    Utensils,
} from "lucide-react";
import { MenuPhoto, menuPhotoSource } from "@/features/catalog/menu-photo";
import { GuestCheckout, DishEditor, type Edit } from "./guest-checkout";
import { GuestOrderHistory } from "./guest-order-history";
import { useGuestAccess } from "./guest-access";
import { money, useGuestOrders } from "./use-guest-orders";
import { maxGuestItemPortions, maxGuestBatchPortions } from "./order-limits";
import { FloatingCart, GuestCartSheet } from "./floating-cart";
import {
    WorkspaceAppearanceControls,
    useWorkspaceAppearance,
} from "@/components/workspace-appearance";
import "./guest.css";
import "./guest-atelier.css";

const tabs = [
    ["Thực đơn", Utensils],
    ["Giỏ hàng", ShoppingBag],
    ["Đơn hàng", ReceiptText],
] as const;
export function GuestMenu({ tableCode }: { tableCode: string }) {
    const session = useGuestAccess(tableCode);
    if (session.pending)
        return (
            <p className="qr-empty" role="status">
                Đang kiểm tra phiên bàn…
            </p>
        );
    return (
        <Workspace
            key={
                session.access?.sessionId ??
                session.access?.grantId ??
                tableCode
            }
            {...session}
        />
    );
}
function Workspace({ access, message }: ReturnType<typeof useGuestAccess>) {
    const [tab, setTab] = useState(0);
    const [category, setCategory] = useState("");
    const [query, setQuery] = useState("");
    const [edit, setEdit] = useState<Edit | null>(null);
    const [sheet, setSheet] = useState(false);
    const content = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (content.current) content.current.scrollTop = 0;
    }, [tab]);
    const appearance = useWorkspaceAppearance("guest");
    useEffect(() => {
        document
            .querySelector('meta[name="theme-color"]')
            ?.setAttribute(
                "content",
                appearance.theme === "dark" ? "#101a15" : "#f5f2e9",
            );
        return () => {
            document
                .querySelector('meta[name="theme-color"]')
                ?.setAttribute("content", "#ffffff");
        };
    }, [appearance.theme]);
    const orders = useGuestOrders(access);
    const { menu, cart, unread, markRead } = orders;
    useEffect(() => {
        if (tab === 2 && unread) markRead();
    }, [tab, unread, markRead]);
    const items = new Map(
        menu?.groups.flatMap((group) =>
            group.items.map((item) => [item.id, item] as const),
        ),
    );
    const count = cart?.items.reduce((s, i) => s + Number(i.quantity), 0) ?? 0;
    function go(index: number) {
        setSheet(false);
        setTab(index);
        orders.clear();
        window.scrollTo(0, 0);
    }
    const groups = menu?.groups
        .filter((g) => !category || category === g.id)
        .map((group) => ({
            ...group,
            items: group.items.filter((i) =>
                i.name
                    .toLocaleLowerCase("vi")
                    .includes(query.trim().toLocaleLowerCase("vi")),
            ),
        }))
        .filter((g) => g.items.length);
    const featured = menu?.groups
        .flatMap((group) => group.items)
        .find((dish) => menuPhotoSource(dish.id, dish.imageObjectKey));
    const checkout = (
        <GuestCheckout
            orders={orders}
            items={items}
            back={() => go(0)}
            open={(value) => {
                orders.clear();
                setEdit(value);
            }}
            sent={() => {
                setSheet(false);
                setTab(2);
                window.scrollTo(0, 0);
            }}
        />
    );
    return (
        <main
            className={"qr-page" + (tab === 1 && count ? " qr-with-cart" : "")}
            data-guest-theme={appearance.theme}
            data-guest-view={tab}
            data-guest-motion={appearance.motion ? "on" : "off"}
        >
            <header className="qr-head">
                <ChefHat size={28} />
                <div className="qr-grow">
                    <h1>{access?.storeName || "Nhà hàng"}</h1>
                    <p role="status">{message}</p>
                </div>
                {access?.connected && <span className="qr-live">Đang mở</span>}
                <WorkspaceAppearanceControls scope="guest" />
            </header>
            <div className="qr-content" ref={content}>
                {!edit && !sheet && tab !== 1 && orders.error ? (
                    <p className="qr-alert" role="alert">
                        {orders.error}
                    </p>
                ) : orders.notice ? (
                    <p className="qr-notice" aria-live="polite">
                        {orders.notice}
                    </p>
                ) : null}
                {orders.menuError && (
                    <p role="alert">
                        Chưa tải được thực đơn.{" "}
                        <button className="qr-link" onClick={orders.retry}>
                            Tải lại
                        </button>
                    </p>
                )}
                {tab === 0 && (
                    <>
                        <section
                            className="qr-menu-intro"
                            aria-label="Thực đơn nhà hàng"
                        >
                            {featured && (
                                <MenuPhoto
                                    src={menuPhotoSource(
                                        featured.id,
                                        featured.imageObjectKey,
                                    )}
                                />
                            )}
                            <div>
                                <p>{access?.tableName ?? "Thực đơn"}</p>
                                <h2>
                                    {access?.storeName || "Thực đơn nhà hàng"}
                                </h2>
                                <span>
                                    {menu?.groups.length
                                        ? `${menu.groups.length} danh mục`
                                        : "Thực đơn"}
                                </span>
                            </div>
                        </section>
                        <div className="qr-search">
                            <Search size={19} />
                            <input
                                type="search"
                                name="guest-menu-search"
                                autoComplete="off"
                                placeholder="Tìm món ăn, đồ uống…"
                                aria-label="Tìm món"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                        </div>
                        <div className="qr-categories">
                            {[
                                { id: "", name: "Tất cả" },
                                ...(menu?.groups ?? []),
                            ].map((g) => (
                                <button
                                    key={g.id}
                                    aria-pressed={category === g.id}
                                    onClick={() => setCategory(g.id)}
                                >
                                    {g.name}
                                </button>
                            ))}
                        </div>
                        {!menu && !orders.menuError && (
                            <p>Đang tải thực đơn…</p>
                        )}
                        {groups?.length === 0 && (
                            <p className="qr-empty">
                                {menu?.groups.length
                                    ? "Không tìm thấy món phù hợp."
                                    : "Hiện chưa có món đang bán."}
                            </p>
                        )}
                        {groups?.map((g) => (
                            <section key={g.id} aria-label={g.name}>
                                <h2>{g.name}</h2>
                                <div className="qr-grid">
                                    {g.items.map((dish) => {
                                        const variant =
                                            dish.variants.find(
                                                (v) => !v.soldOut,
                                            ) ?? dish.variants[0];
                                        if (!variant) return null;
                                        const selected =
                                            cart?.items
                                                .filter(
                                                    (i) =>
                                                        i.menuItemId ===
                                                        dish.id,
                                                )
                                                .reduce(
                                                    (s, i) =>
                                                        s + Number(i.quantity),
                                                    0,
                                                ) ?? 0;
                                        const options =
                                            dish.variants.length > 1 ||
                                            dish.optionGroups.length > 0;
                                        return (
                                            <article
                                                className="qr-row"
                                                key={dish.id}
                                            >
                                                <MenuPhoto
                                                    src={menuPhotoSource(
                                                        dish.id,
                                                        dish.imageObjectKey,
                                                    )}
                                                />
                                                <div className="qr-grow">
                                                    <h3>
                                                        {dish.name} ·{" "}
                                                        {variant.name}
                                                    </h3>
                                                    <small>
                                                        {variant.soldOut
                                                            ? "Hết hàng"
                                                            : [
                                                                  dish.variants
                                                                      .length >
                                                                  1
                                                                      ? dish
                                                                            .variants
                                                                            .length +
                                                                        " lựa chọn"
                                                                      : "Còn hàng",
                                                                  ...dish.optionGroups.map(
                                                                      (o) =>
                                                                          o.name,
                                                                  ),
                                                              ].join(" · ")}
                                                    </small>
                                                    <div className="qr-between">
                                                        <strong>
                                                            {money(
                                                                variant.price,
                                                            )}
                                                        </strong>
                                                        <button
                                                            className="qr-add"
                                                            disabled={
                                                                orders.disabled ||
                                                                count >=
                                                                    maxGuestBatchPortions ||
                                                                selected >=
                                                                    maxGuestItemPortions ||
                                                                variant.soldOut
                                                            }
                                                            onClick={() => {
                                                                if (!cart)
                                                                    return;
                                                                if (options) {
                                                                    orders.clear();
                                                                    setEdit({
                                                                        dish,
                                                                        variant,
                                                                        revision:
                                                                            cart.revision,
                                                                    });
                                                                } else
                                                                    void orders.change(
                                                                        {
                                                                            id: null,
                                                                            menuItemId:
                                                                                dish.id,
                                                                            variantId:
                                                                                variant.id,
                                                                            quantity: 1,
                                                                            note: null,
                                                                            optionIds:
                                                                                [],
                                                                        },
                                                                    );
                                                            }}
                                                        >
                                                            <Plus
                                                                size={16}
                                                                aria-hidden
                                                            />{" "}
                                                            {selected
                                                                ? "Đã chọn " +
                                                                  selected
                                                                : "Chọn"}
                                                        </button>
                                                    </div>
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}
                    </>
                )}
                {tab === 1 && (
                    <>
                        <h2>Giỏ hàng</h2>
                        {checkout}
                    </>
                )}
                {tab === 2 && (
                    <>
                        <h2>Đơn hàng</h2>
                        <GuestOrderHistory
                            orders={orders.orders}
                            photos={
                                new Map(
                                    [...items].map(([k, i]) => [
                                        k,
                                        i.imageObjectKey,
                                    ]),
                                )
                            }
                            back={() => go(0)}
                        />
                    </>
                )}
            </div>
            {access?.canSubmitOrders && tab !== 1 && (
                <FloatingCart
                    count={count}
                    total={cart?.total ?? 0}
                    motion={appearance.motion}
                    loading={!cart}
                    open={() => {
                        orders.clear();
                        setSheet(true);
                    }}
                />
            )}
            {sheet && (
                <GuestCartSheet close={() => setSheet(false)}>
                    {checkout}
                </GuestCartSheet>
            )}
            {access?.canSubmitOrders && (
                <nav className="qr-nav" aria-label="Gọi món">
                    {tabs.map(([name, Icon], i) => (
                        <button
                            key={name}
                            aria-label={name}
                            aria-current={tab === i ? "page" : undefined}
                            onClick={() => go(i)}
                        >
                            <span>
                                <Icon size={22} />
                                {i === 1 && count > 0 ? (
                                    <b>{count}</b>
                                ) : i === 2 && unread ? (
                                    <b aria-label="Có cập nhật">!</b>
                                ) : null}
                            </span>
                            {name}
                        </button>
                    ))}
                </nav>
            )}
            {edit && (
                <DishEditor
                    orders={orders}
                    edit={edit}
                    close={() => setEdit(null)}
                />
            )}
        </main>
    );
}
