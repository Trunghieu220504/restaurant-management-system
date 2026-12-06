"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Minus, User } from "lucide-react";
import { MenuPhoto, menuPhotoSource } from "@/features/catalog/menu-photo";
import { useGuestAccess } from "./guest-access";
import {
    guestHeaders,
    readGuestStorage,
    writeGuestStorage,
} from "./guest-storage";
import { GuestCheckout } from "./guest-checkout";
import {
    guestItemLimitMessage,
    guestPortionCounts,
    maxGuestBatchPortions,
    maxGuestItemPortions,
} from "./order-limits";
import { GuestOrderHistory } from "./guest-order-history";
import { cn } from "@/lib/utils";

import type { components } from "@/lib/api/generated";
type PublicMenu = components["schemas"]["PublicMenu"];
type Cart = Record<string, { quantity: number; note: string }>;
type Options = Record<string, string[]>;
type Draft = { cart: Cart; selected: Options };

export function GuestMenu({ tableCode }: { tableCode: string }) {
    const session = useGuestAccess(tableCode);
    return (
        <GuestMenuContent
            key={session.access?.grantId ?? tableCode}
            tableCode={tableCode}
            {...session}
        />
    );
}

function GuestMenuContent({
    tableCode,
    access,
    message,
    pending,
}: { tableCode: string } & ReturnType<typeof useGuestAccess>) {
    const [sending, setSending] = useState(false);
    const [showOrders, setShowOrders] = useState(false);
    const [search, setSearch] = useState("");
    const cartKey = access ? "guest-cart:" + access.grantId : null;
    const [draft] = useState(() =>
        cartKey
            ? (readGuestStorage<Draft>(cartKey, "browser") ??
              readGuestStorage<Draft>(cartKey))
            : null,
    );
    const [cart, setCart] = useState<Cart>(draft?.cart ?? {});
    const [selected, setSelected] = useState<Options>(draft?.selected ?? {});
    useEffect(() => {
        if (cartKey) {
            const draft = { cart, selected };
            writeGuestStorage(cartKey, draft, "browser");
            writeGuestStorage(cartKey, draft);
        }
    }, [cartKey, cart, selected]);
    useEffect(() => {
        if (!cartKey) return;
        const syncDraft = (event: StorageEvent) => {
            if (event.storageArea !== localStorage || event.key !== cartKey)
                return;
            const draft = readGuestStorage<Draft>(cartKey, "browser");
            if (!draft) return;
            setCart(draft.cart);
            setSelected(draft.selected);
        };
        window.addEventListener("storage", syncDraft);
        return () => window.removeEventListener("storage", syncDraft);
    }, [cartKey]);
    const client = access?.connected ? access.client : null;
    const [menu, setMenu] = useState<PublicMenu | null>(null),
        [error, fail] = useState(""),
        [attempt, retry] = useState(0);
    useEffect(() => {
        const c = new AbortController();
        async function load() {
            try {
                const res = await fetch("/api/public/menu", {
                    headers: client ? guestHeaders(client) : undefined,
                    signal: c.signal,
                    credentials: "same-origin",
                    cache: "no-store",
                });
                if (res.status === 429)
                    throw Error(
                        "Quá nhiều yêu cầu. Vui lòng thử lại sau " +
                            (res.headers.get("Retry-After") ?? 60) +
                            " giây.",
                    );
                if (!res.ok)
                    throw Error("Không thể tải thực đơn. Vui lòng thử lại.");
                const data: PublicMenu = await res.json();
                if (!c.signal.aborted) {
                    setMenu(data);
                    fail("");
                }
            } catch (e) {
                if (!c.signal.aborted)
                    fail(
                        e instanceof Error
                            ? e.message
                            : "Không thể tải thực đơn.",
                    );
            }
        }
        void load();
        return () => c.abort();
    }, [attempt, client]);
    const menuItems =
        menu?.groups.flatMap((g) =>
            g.items.flatMap((i) =>
                i.variants.map((v) => ({
                    id: v.id,
                    menuItemId: i.id,
                    name: i.name + " · " + v.name,
                    category: g.id,
                    price: Number(v.price),
                    imageObjectKey: i.imageObjectKey,
                    optionGroups: i.optionGroups,
                })),
            ),
        ) ?? [];
    const [activeCategory, setActiveCategory] = useState("ALL");
    const categories = [
        { key: "ALL", label: "Tất cả" },
        ...(menu?.groups.map((g) => ({ key: g.id, label: g.name })) ?? []),
    ];
    const filteredDishes = menuItems.filter((dish) => {
        return (
            (activeCategory === "ALL" || dish.category === activeCategory) &&
            dish.name
                .toLocaleLowerCase("vi")
                .includes(search.toLocaleLowerCase("vi"))
        );
    });

    const cartItemsCount = Object.values(cart).reduce(
        (s, it) => s + it.quantity,
        0,
    );
    const cartLines = menuItems
        .filter((dish) => cart[dish.id])
        .map((dish) => ({
            menuItemId: dish.menuItemId,
            variantId: dish.id,
            ...cart[dish.id],
            optionIds: selected[dish.id] ?? [],
        }));
    const portionsByItem = guestPortionCounts(cartLines);
    const cartTotalPrice = Object.entries(cart).reduce(
        (sum, [dishIdStr, item]) => {
            const dish = menuItems.find((d) => d.id === dishIdStr);
            return (
                sum +
                (dish
                    ? (dish.price +
                          dish.optionGroups
                              .flatMap((g) => g.options)
                              .filter((o) => selected[dish.id]?.includes(o.id))
                              .reduce(
                                  (sum, o) => sum + Number(o.extraPrice),
                                  0,
                              )) *
                      item.quantity
                    : 0)
            );
        },
        0,
    );

    const handleAddToCart = (dish: (typeof menuItems)[number]) => {
        setCart((prev) => {
            const total = Object.values(prev).reduce(
                (sum, item) => sum + item.quantity,
                0,
            );
            const itemTotal = menuItems
                .filter((variant) => variant.menuItemId === dish.menuItemId)
                .reduce(
                    (sum, variant) => sum + (prev[variant.id]?.quantity ?? 0),
                    0,
                );
            if (
                total >= maxGuestBatchPortions ||
                itemTotal >= maxGuestItemPortions
            )
                return prev;
            const current = prev[dish.id];
            const newQty = (current?.quantity || 0) + 1;
            return {
                ...prev,
                [dish.id]: { quantity: newQty, note: current?.note || "" },
            };
        });
    };

    const handleRemoveFromCart = (dishId: string) => {
        setCart((prev) => {
            const current = prev[dishId];
            if (!current) return prev;
            if (current.quantity <= 1) {
                const next = { ...prev };
                delete next[dishId];
                return next;
            }
            return {
                ...prev,
                [dishId]: { ...current, quantity: current.quantity - 1 },
            };
        });
    };

    return (
        <main className="guest-workspace relative mx-auto min-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] w-full max-w-7xl bg-slate-50 pb-4 text-slate-800">
            <h1 className="sr-only">Thực đơn tại bàn {tableCode}</h1>
            {/* Top Banner: QR Table Identity */}
            <header className="guest-header sticky z-30 bg-white/95 backdrop-blur">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <div className="size-9 shrink-0 rounded-xl bg-primary text-white flex items-center justify-center font-black text-sm shadow-md shadow-teal-100">
                            R
                        </div>
                        <div>
                            <div className="flex items-center gap-1.5">
                                <span className="break-all font-bold text-slate-900 text-sm">
                                    {tableCode}
                                </span>
                            </div>
                            <p className="text-[11px] text-slate-600">
                                Thực đơn tại bàn
                            </p>
                        </div>
                    </div>

                    <Link
                        href="/login"
                        prefetch={false}
                        className="shrink-0 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-2.5 py-1.5 rounded-xl transition-colors flex items-center gap-1"
                    >
                        <User size={13} />
                        <span>Đăng nhập</span>
                    </Link>
                </div>

                {access?.canSubmit && (
                    <nav
                        aria-label="Thực đơn và đơn hàng"
                        className="flex gap-2 border-b px-4 py-1"
                    >
                        <button
                            type="button"
                            className="min-h-11 rounded-md px-3 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-white"
                            aria-pressed={!showOrders}
                            onClick={() => setShowOrders(false)}
                        >
                            Thực đơn
                        </button>
                        <button
                            type="button"
                            className="min-h-11 rounded-md px-3 text-sm font-semibold aria-pressed:bg-primary aria-pressed:text-white"
                            aria-pressed={showOrders}
                            onClick={() => setShowOrders(true)}
                        >
                            Đơn hàng
                        </button>
                    </nav>
                )}
                {!showOrders && (
                    <nav
                        aria-label="Danh mục thực đơn"
                        className="flex items-center gap-2 overflow-x-auto border-b bg-card px-4 py-2.5 [&>button]:min-h-11 [&>button]:shrink-0"
                    >
                        {categories.map((cat) => (
                            <button
                                key={cat.key}
                                aria-pressed={activeCategory === cat.key}
                                onClick={() => setActiveCategory(cat.key)}
                                className={cn(
                                    "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors",
                                    activeCategory === cat.key
                                        ? "bg-primary text-white shadow-sm"
                                        : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                                )}
                            >
                                {cat.label}
                            </button>
                        ))}
                    </nav>
                )}
            </header>
            <div className="px-4 pt-3">
                <p role="status" className="text-xs">
                    {message}
                </p>
            </div>
            {showOrders && access?.canSubmit && (
                <GuestOrderHistory client={client} />
            )}
            <div hidden={showOrders}>
                <div className="px-4 pt-3">
                    {error && (
                        <p role="alert">
                            {error}{" "}
                            <button onClick={() => retry((n) => n + 1)}>
                                Tải lại
                            </button>
                        </p>
                    )}
                    {!menu && !error && <p>Đang tải thực đơn…</p>}
                    {menu && menuItems.length === 0 && (
                        <p>
                            {menu.businessDayId
                                ? "Chưa có món đang bán."
                                : "Chưa mở ngày bán."}
                        </p>
                    )}
                </div>
                <div className="guest-intro">
                    <p className="workspace-kicker">THỰC ĐƠN TẠI BÀN</p>
                    <h2>Hôm nay bạn muốn dùng gì?</h2>
                    <label className="guest-search">
                        <span>Tìm món</span>
                        <input
                            type="search"
                            placeholder="Tìm tên món hoặc đồ uống…"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                        />
                    </label>
                </div>
                {/* Menu List */}
                <section aria-label="Thực đơn">
                    <fieldset
                        disabled={sending || pending}
                        aria-label="Thực đơn"
                        className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5"
                    >
                        {filteredDishes.map((dish) => {
                            const cartItem = cart[dish.id];
                            const atItemLimit =
                                (portionsByItem.get(dish.menuItemId) ?? 0) >=
                                maxGuestItemPortions;
                            const canAdd =
                                !atItemLimit &&
                                cartItemsCount < maxGuestBatchPortions;

                            return (
                                <article key={dish.id} className="guest-dish">
                                    <MenuPhoto
                                        src={menuPhotoSource(
                                            dish.menuItemId,
                                            dish.imageObjectKey,
                                        )}
                                    />
                                    <div className="guest-dish-body min-w-0 flex-1 space-y-1">
                                        <div className="flex items-center gap-1.5">
                                            <h2 className="font-bold text-sm text-slate-900 leading-tight">
                                                {dish.name}
                                            </h2>
                                        </div>
                                        <p className="guest-price">
                                            {dish.price.toLocaleString("vi-VN")}{" "}
                                            đ
                                        </p>
                                        {dish.optionGroups.map((g) => {
                                            const count = g.options.filter(
                                                (o) =>
                                                    selected[dish.id]?.includes(
                                                        o.id,
                                                    ),
                                            ).length;
                                            const invalid =
                                                (cartItem ||
                                                    selected[dish.id]) &&
                                                (count < Number(g.min) ||
                                                    count > Number(g.max));
                                            return (
                                                <details key={g.id}>
                                                    <summary>
                                                        {g.name} (chọn {g.min}–
                                                        {g.max})
                                                        {invalid && (
                                                            <small
                                                                role="alert"
                                                                className="block text-red-700"
                                                            >
                                                                Đã chọn {count}.
                                                                Hãy chọn từ{" "}
                                                                {g.min} đến{" "}
                                                                {g.max} mục.
                                                            </small>
                                                        )}
                                                    </summary>
                                                    {g.options.map((o) => (
                                                        <label
                                                            key={o.id}
                                                            className="block"
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                checked={
                                                                    !!selected[
                                                                        dish.id
                                                                    ]?.includes(
                                                                        o.id,
                                                                    )
                                                                }
                                                                onChange={(
                                                                    e,
                                                                ) => {
                                                                    const checked =
                                                                        e.target
                                                                            .checked;
                                                                    setSelected(
                                                                        (
                                                                            prev,
                                                                        ) => ({
                                                                            ...prev,
                                                                            [dish.id]:
                                                                                checked
                                                                                    ? [
                                                                                          ...(prev[
                                                                                              dish
                                                                                                  .id
                                                                                          ] ??
                                                                                              []),
                                                                                          o.id,
                                                                                      ]
                                                                                    : (
                                                                                          prev[
                                                                                              dish
                                                                                                  .id
                                                                                          ] ??
                                                                                          []
                                                                                      ).filter(
                                                                                          (
                                                                                              id,
                                                                                          ) =>
                                                                                              id !==
                                                                                              o.id,
                                                                                      ),
                                                                        }),
                                                                    );
                                                                }}
                                                            />
                                                            {o.name} ·{" "}
                                                            {Number(
                                                                o.extraPrice,
                                                            ).toLocaleString(
                                                                "vi-VN",
                                                            )}{" "}
                                                            đ
                                                        </label>
                                                    ))}
                                                </details>
                                            );
                                        })}

                                        {/* Dish Note input if in cart */}
                                        {cartItem && (
                                            <div className="pt-1.5">
                                                <input
                                                    type="text"
                                                    aria-label={
                                                        "Ghi chú cho " +
                                                        dish.name
                                                    }
                                                    placeholder="Ghi chú (ít cay, không hành...)"
                                                    value={cartItem.note}
                                                    onChange={(e) =>
                                                        setCart((prev) => ({
                                                            ...prev,
                                                            [dish.id]: {
                                                                ...cartItem,
                                                                note: e.target
                                                                    .value,
                                                            },
                                                        }))
                                                    }
                                                    className="w-full text-xs px-2.5 py-1 bg-slate-50 border rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600"
                                                />
                                            </div>
                                        )}
                                    </div>

                                    {/* Add / Quantity Controls */}
                                    <div className="shrink-0">
                                        {cartItem ? (
                                            <div className="flex items-center gap-2 bg-teal-50 p-1 rounded-xl border border-teal-200">
                                                <button
                                                    onClick={() =>
                                                        handleRemoveFromCart(
                                                            dish.id,
                                                        )
                                                    }
                                                    aria-label={
                                                        "Giảm số lượng " +
                                                        dish.name
                                                    }
                                                    className="size-10 rounded-lg bg-white text-red-600 font-bold flex items-center justify-center shadow-xs hover:bg-teal-100 transition-colors"
                                                >
                                                    <Minus size={14} />
                                                </button>
                                                <span className="w-5 text-center font-bold text-sm text-primary">
                                                    {cartItem.quantity}
                                                </span>
                                                <button
                                                    disabled={!canAdd}
                                                    onClick={() =>
                                                        handleAddToCart(dish)
                                                    }
                                                    aria-label={
                                                        "Tăng số lượng " +
                                                        dish.name
                                                    }
                                                    className="size-10 rounded-lg bg-primary text-white font-bold flex items-center justify-center shadow-xs hover:bg-primary/90 transition-colors disabled:opacity-50"
                                                >
                                                    <Plus size={14} />
                                                </button>
                                            </div>
                                        ) : (
                                            <button
                                                disabled={!canAdd}
                                                onClick={() =>
                                                    handleAddToCart(dish)
                                                }
                                                className="flex items-center gap-1 bg-primary hover:bg-primary/90 text-white text-xs font-bold px-3 py-2 rounded-xl shadow-sm transition-colors disabled:opacity-50"
                                            >
                                                <Plus size={14} /> Chọn
                                            </button>
                                        )}
                                    </div>
                                    {atItemLimit && (
                                        <p className="col-span-full text-xs text-muted-foreground">
                                            {guestItemLimitMessage}
                                        </p>
                                    )}
                                </article>
                            );
                        })}
                    </fieldset>
                </section>

                <GuestCheckout
                    onBusy={setSending}
                    client={access?.canSubmit ? client : null}
                    grantId={access?.grantId ?? null}
                    count={cartItemsCount}
                    total={cartTotalPrice}
                    lines={cartLines}
                    valid={Object.keys(cart).every((id) =>
                        menuItems.some(
                            (d) =>
                                d.id === id &&
                                d.optionGroups.every((g) => {
                                    const n = g.options.filter((o) =>
                                        selected[id]?.includes(o.id),
                                    ).length;
                                    return (
                                        n >= Number(g.min) && n <= Number(g.max)
                                    );
                                }),
                        ),
                    )}
                    onSent={() => {
                        setCart({});
                        setSelected({});
                    }}
                    onSoldOut={() => retry((n) => n + 1)}
                />
                {menu &&
                    Object.keys(cart)
                        .filter((id) => !menuItems.some((d) => d.id === id))
                        .map((id) => (
                            <p role="alert" key={id}>
                                Một món trong giỏ đã ngừng bán.{" "}
                                <button
                                    onClick={() =>
                                        setCart((prev) => {
                                            const next = { ...prev };
                                            delete next[id];
                                            return next;
                                        })
                                    }
                                >
                                    Bỏ món hết
                                </button>
                            </p>
                        ))}
            </div>
        </main>
    );
}
