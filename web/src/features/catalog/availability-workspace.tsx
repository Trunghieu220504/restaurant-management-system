"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { workspaceRole } from "@/lib/auth/workspace-navigation";
import { catalogApi, describeCatalogError, formatPrice } from "./api";
import { isSoldOut } from "./availability";
import {
    AvailabilityEditor,
    useAvailabilityEditor,
} from "./availability-editor";

export function AvailabilityWorkspace() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const role = workspaceRole(user?.roles ?? [], can);
    const station = role === "kitchen" ? "BEP" : role === "bar" ? "BAR" : null;
    const menu = useQuery({
        queryKey: ["catalog", "station-availability", user?.id],
        queryFn: ({ signal }) => catalogApi.load(signal),
    });
    const availability = useAvailabilityEditor();
    const { stock, write } = availability;
    const [search, setSearch] = useState("");
    const stationItems =
        menu.data?.items.filter(
            (item) => item.active && (!station || item.station === station),
        ) ?? [];
    const optionGroupIds = new Set(
        stationItems.flatMap((item) =>
            item.optionGroups.map((group) => group.optionGroupId),
        ),
    );
    const scopedMenu = menu.data
        ? {
              ...menu.data,
              items: stationItems,
              optionGroups: station
                  ? menu.data.optionGroups.filter((group) =>
                        optionGroupIds.has(group.id),
                    )
                  : menu.data.optionGroups,
          }
        : undefined;
    const items = stationItems.filter((item) =>
        item.name
            .toLocaleLowerCase("vi-VN")
            .includes(search.toLocaleLowerCase("vi-VN")),
    );
    const refreshing = stock.isFetching || menu.isFetching;
    const known = Boolean(stock.data?.businessDayId);
    const canWrite =
        known && !write.isPending && !stock.isError && !menu.isError;
    return (
        <div className="redesign-page availability-workspace">
            <header className="workspace-heading">
                <div>
                    <p className="role-label">
                        {station === "BEP"
                            ? "Trạm bếp"
                            : station === "BAR"
                              ? "Trạm Bar"
                              : "Thực đơn"}
                    </p>
                    <h1>Tình trạng bán</h1>
                    <p>
                        Cập nhật món còn bán và hết món trong ngày bán đang mở.
                    </p>
                </div>
                <Button
                    variant="outline"
                    size="icon"
                    title="Tải lại tình trạng bán"
                    aria-label="Tải lại tình trạng bán"
                    disabled={write.isPending}
                    aria-busy={refreshing}
                    onClick={() => {
                        void menu.refetch();
                        void stock.refetch();
                    }}
                >
                    <RefreshCw aria-hidden="true" size={18} />
                </Button>
            </header>
            <label className="availability-search">
                <Search aria-hidden="true" size={18} />
                <span className="sr-only">Tìm món tại trạm</span>
                <input
                    name="dish-search"
                    autoComplete="off"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Tìm món…"
                    type="search"
                />
            </label>
            {(menu.isPending || stock.isPending) && (
                <p role="status">Đang tải tình trạng bán…</p>
            )}
            {(menu.error || stock.error) && (
                <p role="alert">
                    {describeCatalogError(menu.error ?? stock.error)}
                </p>
            )}
            {!stock.isPending &&
                !stock.isError &&
                !stock.data?.businessDayId && (
                    <p role="status">
                        Chưa mở ngày bán. Chỉ có thể cập nhật tình trạng món khi
                        ngày bán đang mở.
                    </p>
                )}
            {write.isError && (
                <p role="alert">{describeCatalogError(write.error)}</p>
            )}
            {menu.data && (
                <div className="availability-grid">
                    {items.map((item) => {
                        const parentSold =
                            known &&
                            Boolean(
                                stock.data &&
                                isSoldOut(stock.data, "ITEM", item.id),
                            );
                        return (
                            <article
                                className="availability-item"
                                key={item.id}
                            >
                                <header>
                                    <h2>{item.name}</h2>
                                    <span>
                                        {item.station === "BAR" ? "Bar" : "Bếp"}
                                    </span>
                                </header>
                                {parentSold && (
                                    <div className="availability-parent">
                                        <p>Món đã ngừng bán.</p>
                                        <Button
                                            variant="outline"
                                            disabled={!canWrite}
                                            onClick={() => {
                                                if (stock.data?.businessDayId)
                                                    write.mutate({
                                                        businessDayId:
                                                            stock.data
                                                                .businessDayId,
                                                        kind: "ITEM",
                                                        targetId: item.id,
                                                        soldOut: false,
                                                    });
                                            }}
                                        >
                                            Bán lại món
                                        </Button>
                                    </div>
                                )}
                                {item.variants
                                    .filter((variant) => variant.active)
                                    .map((variant) => {
                                        const sold =
                                            parentSold ||
                                            Boolean(
                                                stock.data &&
                                                isSoldOut(
                                                    stock.data,
                                                    "VARIANT",
                                                    variant.id,
                                                ),
                                            );
                                        return (
                                            <div
                                                className="availability-variant"
                                                key={variant.id}
                                            >
                                                <div>
                                                    <strong>
                                                        {variant.name}
                                                    </strong>
                                                    <small>
                                                        {formatPrice(
                                                            variant.price,
                                                        )}
                                                    </small>
                                                </div>
                                                <span className="availability-state">
                                                    {!known
                                                        ? "—"
                                                        : sold
                                                          ? "Hết món"
                                                          : "Đang bán"}
                                                </span>
                                                {known ? (
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        aria-label={`${item.name} · ${variant.name}: đang bán`}
                                                        aria-checked={!sold}
                                                        disabled={
                                                            !canWrite ||
                                                            parentSold
                                                        }
                                                        title={
                                                            sold
                                                                ? "Bán lại"
                                                                : "Báo hết"
                                                        }
                                                        onClick={() => {
                                                            if (
                                                                stock.data
                                                                    ?.businessDayId
                                                            )
                                                                write.mutate({
                                                                    businessDayId:
                                                                        stock
                                                                            .data
                                                                            .businessDayId,
                                                                    kind: "VARIANT",
                                                                    targetId:
                                                                        variant.id,
                                                                    soldOut:
                                                                        !sold,
                                                                });
                                                        }}
                                                    >
                                                        <span>
                                                            {sold ? (
                                                                <X
                                                                    aria-hidden="true"
                                                                    size={12}
                                                                />
                                                            ) : (
                                                                <Check
                                                                    aria-hidden="true"
                                                                    size={12}
                                                                />
                                                            )}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        disabled
                                                        aria-label={`${item.name} · ${variant.name}: chưa có trạng thái bán`}
                                                    >
                                                        —
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                            </article>
                        );
                    })}
                </div>
            )}
            {menu.data && items.length === 0 && (
                <p>Không có món phù hợp tại trạm này.</p>
            )}
            {scopedMenu && (
                <details className="availability-options">
                    <summary>Tùy chọn và topping</summary>
                    <fieldset disabled={write.isPending || menu.isError}>
                        <AvailabilityEditor
                            menu={scopedMenu}
                            {...availability}
                        />
                    </fieldset>
                </details>
            )}
        </div>
    );
}
