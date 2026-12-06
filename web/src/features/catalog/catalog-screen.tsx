"use client";
import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import {
    catalogApi,
    describeCatalogError,
    formatPrice,
    type CatalogMenu,
    type CatalogChange,
} from "./api";
import { CatalogEditor, type Editor } from "./catalog-editor";
import { useAvailabilityEditor } from "./availability-editor";
import { DishBrowser } from "./dish-browser";
import { MenuPhoto, menuPhotoSource } from "./menu-photo";

import styles from "./catalog.module.css";

export function CatalogScreen() {
    const { can } = usePermissions();
    const manage = can("catalog.menu.manage");
    const availability = useAvailabilityEditor();
    const [reloading, setReloading] = useState(false);
    const detail = useRef<HTMLElement>(null);
    const [menu, setMenu] = useState<CatalogMenu | null>(null),
        [error, setError] = useState(""),
        [tab, setTab] = useState("Món ăn"),
        [selected, setSelected] = useState(""),
        [optionSelected, setOptionSelected] = useState(""),
        [editor, setEditor] = useState<Editor | null>(null),
        [notice, setNotice] = useState("");
    async function load(signal?: AbortSignal) {
        setError("");
        try {
            setMenu(await catalogApi.load(signal));
            return true;
        } catch (e) {
            if (!signal?.aborted) setError(describeCatalogError(e));
            return false;
        }
    }
    async function reload() {
        setReloading(true);
        setNotice("");
        try {
            const [menuLoaded, stock] = await Promise.all([
                load(),
                availability.stock.refetch(),
            ]);
            if (menuLoaded && stock.isSuccess)
                setNotice("Đã cập nhật thực đơn và trạng thái bán.");
            if (stock.isError && tab !== "Món ăn" && menuLoaded)
                setError("Không thể đọc tình trạng bán.");
        } finally {
            setReloading(false);
        }
    }
    useEffect(() => {
        const c = new AbortController();
        void catalogApi
            .load(c.signal)
            .then(setMenu)
            .catch((failure) => {
                if (!c.signal.aborted) setError(describeCatalogError(failure));
            });
        return () => c.abort();
    }, []);
    async function save(change: CatalogChange, context: Editor) {
        const result = await catalogApi.apply(change);
        setEditor(null);
        if (context.kind === "archiveItem") {
            setSelected("");
            setMenu(
                (current) =>
                    current && {
                        ...current,
                        items: current.items.map((item) =>
                            item.id === context.existing.id
                                ? { ...item, active: false }
                                : item,
                        ),
                    },
            );
            setNotice("Đã xóa món khỏi thực đơn bán hàng.");
            await load();
            return;
        }
        if (context.kind === "item" && result.id) setSelected(result.id);
        if (context.kind === "optionGroup" && result.id)
            setOptionSelected(result.id);
        const archived =
            context.kind === "archiveGroup" ||
            context.kind === "archiveOptionGroup" ||
            context.kind === "archiveOption";
        setNotice("Đã lưu. Đang tải lại…");
        try {
            setMenu(await catalogApi.load());
            setNotice(
                archived
                    ? `Đã xóa ${context.existing.name} khỏi thực đơn bán hàng.`
                    : "Đã lưu và đọc lại thực đơn từ máy chủ.",
            );
        } catch (e) {
            setError(describeCatalogError(e));
            setNotice("Đã lưu; tải lại để xem dữ liệu mới nhất.");
        }
    }
    const item = menu?.items.find((x) => x.id === selected),
        og = menu?.optionGroups.find((x) => x.id === optionSelected);
    const itemId = item?.id;
    useEffect(() => {
        if (tab === "Món ăn" && itemId) revealDishDetail(detail.current);
    }, [tab, itemId]);

    function selectDish(id: string) {
        if (id && id === selected) revealDishDetail(detail.current);
        setSelected(id);
    }
    const edit = (value: Editor, label: string) =>
        manage ? (
            <button
                className={styles.secondary}
                onClick={() => setEditor(value)}
            >
                {label}
            </button>
        ) : null;
    return (
        <section className={styles.page}>
            <header className={styles.header}>
                <div>
                    <h1>{manage ? "Thực đơn" : "Trạng thái món"}</h1>
                </div>
                <button
                    type="button"
                    className={`${styles.secondary} inline-flex min-w-32 items-center justify-center gap-2`}
                    disabled={reloading || (!menu && !error)}
                    aria-busy={reloading}
                    onClick={() => void reload()}
                >
                    <RefreshCw aria-hidden="true" size={16} />
                    {reloading ? "Đang tải…" : "Tải lại"}
                </button>
            </header>
            <nav className={styles.tabs} aria-label="Danh mục thực đơn">
                {(manage
                    ? ["Món ăn", "Nhóm món", "Tùy chọn & topping"]
                    : ["Món ăn"]
                ).map((t) => (
                    <button
                        key={t}
                        aria-pressed={tab === t}
                        onClick={() => setTab(t)}
                    >
                        {t}
                    </button>
                ))}
            </nav>
            {notice && (
                <p role="status" className={styles.notice}>
                    {notice}
                </p>
            )}
            {error && (
                <div role="alert" className={styles.error}>
                    {error}{" "}
                    <button disabled={reloading} onClick={() => void reload()}>
                        Thử lại
                    </button>
                </div>
            )}
            {!menu && !error && <p role="status">Đang tải thực đơn…</p>}
            {menu && (
                <>
                    {tab === "Nhóm món" && (
                        <>
                            <div className={styles.toolbar}>
                                <h2>Nhóm món</h2>
                                {edit({ kind: "group" }, "Thêm nhóm món")}
                            </div>
                            <div className={styles.grid}>
                                {menu.groups.map((g) => (
                                    <article key={g.id} className={styles.card}>
                                        <h3>{g.name}</h3>
                                        <p>
                                            Thứ tự: {g.sortOrder} ·{" "}
                                            {g.active
                                                ? "Đang sử dụng"
                                                : "Ngừng sử dụng"}
                                        </p>
                                        {edit(
                                            { kind: "group", existing: g },
                                            `Sửa nhóm ${g.name}`,
                                        )}
                                        {g.active &&
                                            edit(
                                                {
                                                    kind: "archiveGroup",
                                                    existing: g,
                                                },
                                                `Xóa nhóm món ${g.name}`,
                                            )}
                                    </article>
                                ))}
                            </div>
                            {!menu.groups.length && (
                                <p>
                                    Chưa có nhóm món. Tạo nhóm trước khi thêm
                                    món.
                                </p>
                            )}
                        </>
                    )}
                    {tab === "Món ăn" && (
                        <>
                            <DishBrowser
                                menu={menu}
                                availability={availability}
                                manage={manage}
                                canChangeStock={can(
                                    "catalog.availability.manage",
                                )}
                                refresh={async () => {
                                    await load();
                                }}
                                onAdd={(groupId) =>
                                    setEditor({ kind: "item", groupId })
                                }
                                onSelect={selectDish}
                            />
                            {item && (
                                <article
                                    ref={detail}
                                    tabIndex={-1}
                                    aria-labelledby="dish-detail-title"
                                    className={`${styles.detail} ${styles.dishDetail}`}
                                >
                                    <div className={styles.toolbar}>
                                        <h2 id="dish-detail-title">
                                            {item.name}
                                        </h2>
                                        <div className="flex flex-wrap gap-2">
                                            {edit(
                                                {
                                                    kind: "item",
                                                    existing: item,
                                                },
                                                "Sửa món",
                                            )}
                                            {manage && item.active && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className="text-danger"
                                                    onClick={() =>
                                                        setEditor({
                                                            kind: "archiveItem",
                                                            existing: item,
                                                        })
                                                    }
                                                >
                                                    Xóa món
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                    <p>Mã: {item.code}</p>
                                    <MenuPhoto
                                        src={menuPhotoSource(
                                            item.id,
                                            item.imageObjectKey,
                                        )}
                                        detailName={item.name}
                                    />
                                    <div className={styles.toolbar}>
                                        <h3>Biến thể & giá bán</h3>
                                        {edit(
                                            {
                                                kind: "variant",
                                                itemId: item.id,
                                            },
                                            "Thêm biến thể",
                                        )}
                                    </div>
                                    {item.variants.map((v) => (
                                        <div className={styles.row} key={v.id}>
                                            <span>{v.name}</span>
                                            <span>
                                                {formatPrice(v.price)} ·{" "}
                                                {v.active
                                                    ? "Đang sử dụng"
                                                    : "Ngừng sử dụng"}
                                            </span>
                                            {edit(
                                                {
                                                    kind: "variant",
                                                    itemId: item.id,
                                                    existing: v,
                                                },
                                                `Sửa biến thể ${v.name}`,
                                            )}
                                        </div>
                                    ))}
                                    <div className={styles.toolbar}>
                                        <h3>Tùy chọn & topping của món</h3>
                                        {edit(
                                            {
                                                kind: "assignment",
                                                itemId: item.id,
                                            },
                                            "Gắn nhóm tùy chọn",
                                        )}
                                    </div>
                                    {item.optionGroups.map((link) => {
                                        const g = menu.optionGroups.find(
                                            (x) => x.id === link.optionGroupId,
                                        );
                                        return (
                                            <div
                                                className={styles.row}
                                                key={link.optionGroupId}
                                            >
                                                <div>
                                                    <strong>{g?.name}</strong>
                                                    <p>
                                                        Chọn{" "}
                                                        {link.minSelections}–
                                                        {link.maxSelections} ·{" "}
                                                        {g?.options
                                                            .filter(
                                                                (o) => o.active,
                                                            )
                                                            .map(
                                                                (o) =>
                                                                    `${o.name} (+${formatPrice(o.extraPrice)})`,
                                                            )
                                                            .join(", ")}
                                                    </p>
                                                </div>
                                                {edit(
                                                    {
                                                        kind: "assignment",
                                                        itemId: item.id,
                                                        existing: link,
                                                    },
                                                    "Sửa giới hạn",
                                                )}
                                                {manage && (
                                                    <button
                                                        onClick={() => {
                                                            void save(
                                                                {
                                                                    method: "DELETE",
                                                                    path: `items/${item.id}/option-groups/${link.optionGroupId}`,
                                                                },
                                                                {
                                                                    kind: "assignment",
                                                                    itemId: item.id,
                                                                },
                                                            ).catch((e) =>
                                                                setError(
                                                                    describeCatalogError(
                                                                        e,
                                                                    ),
                                                                ),
                                                            );
                                                        }}
                                                    >
                                                        Gỡ nhóm
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </article>
                            )}
                        </>
                    )}
                    {tab === "Tùy chọn & topping" && (
                        <>
                            <div className={styles.toolbar}>
                                <h2>Nhóm tùy chọn & topping</h2>
                                {edit(
                                    { kind: "optionGroup" },
                                    "Thêm nhóm tùy chọn",
                                )}
                            </div>
                            <div className={styles.grid}>
                                {menu.optionGroups.map((g) => (
                                    <article key={g.id} className={styles.card}>
                                        <h3>{g.name}</h3>
                                        <p>
                                            {g.type === "TOPPING"
                                                ? "Topping"
                                                : "Tùy chọn"}{" "}
                                            · {g.options.length} lựa chọn
                                            {" · "}
                                            {g.active
                                                ? "Đang sử dụng"
                                                : "Ngừng sử dụng"}
                                        </p>
                                        <button
                                            className={styles.secondary}
                                            onClick={() =>
                                                setOptionSelected(g.id)
                                            }
                                        >
                                            Chi tiết nhóm {g.name}
                                        </button>
                                        {edit(
                                            {
                                                kind: "optionGroup",
                                                existing: g,
                                            },
                                            `Sửa nhóm ${g.name}`,
                                        )}
                                        {g.active &&
                                            edit(
                                                {
                                                    kind: "archiveOptionGroup",
                                                    existing: g,
                                                },
                                                `Xóa nhóm tùy chọn ${g.name}`,
                                            )}
                                    </article>
                                ))}
                            </div>
                            {og && (
                                <article className={styles.detail}>
                                    <div className={styles.toolbar}>
                                        <h2>{og.name}</h2>
                                        {og.active &&
                                            edit(
                                                {
                                                    kind: "option",
                                                    groupId: og.id,
                                                },
                                                "Thêm lựa chọn",
                                            )}
                                    </div>
                                    {og.options.map((o) => (
                                        <div className={styles.row} key={o.id}>
                                            <span>{o.name}</span>
                                            <span>
                                                +{formatPrice(o.extraPrice)} ·{" "}
                                                {o.active
                                                    ? "Đang sử dụng"
                                                    : "Ngừng sử dụng"}
                                            </span>
                                            {edit(
                                                {
                                                    kind: "option",
                                                    groupId: og.id,
                                                    existing: o,
                                                },
                                                `Sửa lựa chọn ${o.name}`,
                                            )}
                                            {o.active &&
                                                edit(
                                                    {
                                                        kind: "archiveOption",
                                                        existing: o,
                                                    },
                                                    `Xóa lựa chọn ${o.name}`,
                                                )}
                                        </div>
                                    ))}
                                </article>
                            )}
                        </>
                    )}
                </>
            )}
            {editor && menu && (
                <CatalogEditor
                    key={JSON.stringify(editor)}
                    editor={editor}
                    menu={menu}
                    onClose={() => setEditor(null)}
                    onSave={save}
                />
            )}
        </section>
    );
}

function revealDishDetail(detail: HTMLElement | null) {
    if (!detail) return;
    const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
    ).matches;
    detail.focus({ preventScroll: true });
    detail.scrollIntoView({
        block: "start",
        behavior: reduceMotion ? "instant" : "smooth",
    });
}
