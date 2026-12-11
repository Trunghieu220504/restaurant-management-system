"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Button } from "@/components/ui/button";
import { ValidatedInput } from "@/components/ui/validated-control";
import { catalogApi } from "@/features/catalog/api";
import { useAvailability } from "@/features/catalog/availability";
import { createRequestKey } from "@/lib/request-key";
import { OrderComposer } from "./order-composer";
import { type Line } from "./batches";
import { salesRequest, SalesRequestError, type LiveOrder } from "./live-api";

type Board = {
    tables: { id: number; name: string; session: { id: number } | null }[];
}[];
type Day = { id: string; status: string };
type Attempt = { key: string; body: ReturnType<typeof orderInput> };
type PlaceOrderDraft = {
    owner: string;
    type: string;
    session: string;
    name: string;
    phone: string;
    note: string;
    cart: Line[];
    retry: Attempt | null;
};

// Soft navigation to login keeps the form for the same account in this tab.
let retainedDraft: PlaceOrderDraft | null = null;
const uncertainMessage =
    "Chưa xác nhận được kết quả. Gửi lại cùng yêu cầu để kiểm tra mà không tạo đơn thứ hai.";
const control = "min-h-11 w-full rounded-md border bg-background px-3 text-sm";
const unsavedMessage = "Đơn này còn thông tin chưa lưu. Bạn muốn rời trang?";

function orderInput(
    type: string,
    session: string,
    day: string | undefined,
    name: string,
    phone: string,
    note: string,
    lines: Line[],
) {
    return {
        type,
        sessionId: type === "TAI_BAN" ? Number(session) : null,
        businessDayId: type === "MANG_DI" ? day : null,
        customerName: name.trim() || null,
        customerPhone: phone.trim() || null,
        note: note.trim() || null,
        lines: lines.flatMap((line) =>
            Array.from({ length: line.quantity }, () => ({
                menuItemId: line.itemId,
                variantId: line.variantId,
                optionIds: line.options,
                note: line.note ?? null,
            })),
        ),
    };
}

export function PlaceOrder() {
    const { user } = useAuth();
    const { can } = usePermissions();
    const allowed = !!user && can("sales.orders.manage");
    const params = useSearchParams();
    const initialSession = params.get("sessionId") ?? "";
    const [originalDraft] = useState(() =>
        retainedDraft?.owner === user?.id ? retainedDraft : null,
    );
    const [type, setType] = useState(
        originalDraft?.type ?? (initialSession ? "TAI_BAN" : "MANG_DI"),
    );
    const [session, setSession] = useState(
        originalDraft?.session ?? initialSession,
    );
    const [name, setName] = useState(originalDraft?.name ?? "");
    const [phone, setPhone] = useState(originalDraft?.phone ?? "");
    const [note, setNote] = useState(originalDraft?.note ?? "");
    const [cart, setCart] = useState<Line[]>(originalDraft?.cart ?? []);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const navigationAllowed = useRef(false);
    const [retry, setRetry] = useState<Attempt | null>(
        originalDraft?.retry ?? null,
    );
    const [error, setError] = useState(
        originalDraft?.retry ? uncertainMessage : "",
    );
    const router = useRouter();
    const queryClient = useQueryClient();
    const owner = user?.id;
    const dirty = cart.length > 0 || Boolean(name || phone || note || retry);
    const availability = useAvailability(allowed);
    const board = useQuery({
        queryKey: ["live-board", user?.id],
        queryFn: ({ signal }) =>
            salesRequest<Board>(
                "/api/seating/board",
                undefined,
                undefined,
                signal,
            ),
        enabled: allowed && type === "TAI_BAN",
        refetchInterval: 10000,
    });
    const menu = useQuery({
        queryKey: ["live-menu", user?.id],
        queryFn: () => catalogApi.load(),
        enabled: allowed,
        staleTime: 10000,
    });
    const day = useQuery({
        queryKey: ["live-day", user?.id],
        queryFn: ({ signal }) =>
            salesRequest<Day | null>(
                "/api/salesday/current",
                undefined,
                undefined,
                signal,
            ),
        enabled: allowed,
        refetchInterval: 10000,
    });
    const tables =
        board.data
            ?.flatMap((area) => area.tables)
            .filter((table) => table.session) ?? [];
    const hasSession =
        type === "TAI_BAN" &&
        tables.some((table) => String(table.session?.id) === session);
    const existing = useQuery({
        queryKey: ["order-by-session", user?.id, session],
        queryFn: async ({ signal }) => {
            try {
                return (
                    await salesRequest<{ order: LiveOrder }>(
                        `/api/sales/orders/session/${session}`,
                        undefined,
                        undefined,
                        signal,
                    )
                ).order;
            } catch (cause) {
                if (cause instanceof SalesRequestError && cause.status === 404)
                    return null;
                throw cause;
            }
        },
        enabled: allowed && hasSession,
        retry: false,
    });
    const invalidPhone = Boolean(
        phone.trim() && !/^\+?[0-9]{7,15}$/.test(phone.trim()),
    );

    useEffect(() => {
        if (!owner || navigationAllowed.current || inFlight.current) return;
        retainedDraft = dirty
            ? { owner, type, session, name, phone, note, cart, retry }
            : null;
    }, [owner, type, session, name, phone, note, cart, retry, dirty]);

    useEffect(() => {
        if (!dirty) return;
        function beforeUnload(event: BeforeUnloadEvent) {
            if (!navigationAllowed.current) event.preventDefault();
        }
        function followLink(event: MouseEvent) {
            if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                navigationAllowed.current ||
                !(event.target instanceof Element)
            )
                return;
            const link = event.target.closest<HTMLAnchorElement>("a[href]");
            if (
                link &&
                !link.target &&
                link.href !== location.href &&
                !window.confirm(unsavedMessage)
            ) {
                event.preventDefault();
                event.stopPropagation();
            }
        }
        window.addEventListener("beforeunload", beforeUnload);
        document.addEventListener("click", followLink, true);
        return () => {
            window.removeEventListener("beforeunload", beforeUnload);
            document.removeEventListener("click", followLink, true);
        };
    }, [dirty]);

    async function submit(attempt: Attempt): Promise<boolean> {
        if (!owner || inFlight.current) return false;
        inFlight.current = true;
        retainedDraft = {
            owner,
            type,
            session,
            name,
            phone,
            note,
            cart,
            retry: attempt,
        };
        setBusy(true);
        setError("");
        try {
            const order = await salesRequest<{ id: number; code: string }>(
                "/api/sales/orders/with-first-batch",
                attempt.body,
                attempt.key,
            );
            if (retainedDraft?.retry?.key === attempt.key) retainedDraft = null;
            setRetry(null);
            navigationAllowed.current = true;
            void queryClient.invalidateQueries({
                queryKey: ["order-directory", user?.id],
            });
            void queryClient.invalidateQueries({
                queryKey: ["live-orders", user?.id],
            });
            toast.success(`Đã tạo đơn ${order.code}`);
            router.replace(
                `/orders?orderId=${order.id}&tab=${can("sales.batches.confirm") ? "confirm" : "order"}`,
            );
            return true;
        } catch (cause) {
            const known =
                cause instanceof SalesRequestError &&
                [400, 403, 404, 409].includes(cause.status);
            if (known && retainedDraft?.retry?.key === attempt.key)
                retainedDraft = { ...retainedDraft, retry: null };
            setRetry(known ? null : attempt);
            setError(known ? cause.message : uncertainMessage);
            if (
                known &&
                cause.code === "sales.order.session_has_open_order" &&
                hasSession
            )
                void existing.refetch();
            return false;
        } finally {
            setBusy(false);
            inFlight.current = false;
        }
    }

    if (!allowed) return <p role="status">Bạn không có quyền tạo đơn hàng.</p>;
    const canCreate =
        day.data?.status === "DANG_BAN" &&
        !invalidPhone &&
        (type === "MANG_DI" ||
            (hasSession && existing.isSuccess && existing.data === null));

    return (
        <div className="mx-auto grid w-full min-w-0 max-w-screen-2xl gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <h1 className="text-2xl font-semibold">Tạo đơn hàng</h1>
                <Button asChild variant="outline" className="min-h-11">
                    <Link href="/orders">
                        <ArrowLeft size={16} /> Danh sách đơn
                    </Link>
                </Button>
            </header>
            {day.isError || menu.isError || availability.isError ? (
                <p role="alert" className="text-sm text-destructive">
                    Không tải được ngày bán hoặc thực đơn.{" "}
                    <button
                        type="button"
                        className="underline"
                        onClick={() => {
                            void day.refetch();
                            void menu.refetch();
                            void availability.refetch();
                        }}
                    >
                        Thử lại
                    </button>
                </p>
            ) : null}
            {day.isSuccess && day.data?.status !== "DANG_BAN" && (
                <p className="text-sm text-muted-foreground">
                    Cần mở ngày bán trước khi tạo đơn.
                </p>
            )}
            {menu.isPending && <p role="status">Đang tải thực đơn…</p>}
            <OrderComposer
                orderId={0}
                menu={menu.data}
                availability={availability.data}
                disabled={busy || Boolean(retry)}
                submitLabel="Tạo đơn và gửi xác nhận"
                submitDisabled={!canCreate}
                initialLines={originalDraft?.cart}
                onCartChange={setCart}
                onSend={(lines) =>
                    submit({
                        key: createRequestKey(),
                        body: orderInput(
                            type,
                            session,
                            day.data?.id,
                            name,
                            phone,
                            note,
                            lines,
                        ),
                    })
                }
                cartFields={
                    <fieldset
                        className="grid gap-3 rounded-lg border bg-card p-3 text-sm sm:grid-cols-2"
                        disabled={busy || Boolean(retry)}
                    >
                        <legend className="px-1 font-medium">
                            Thông tin đơn
                        </legend>
                        <label className="grid gap-1.5">
                            Loại đơn
                            <select
                                className={control}
                                value={type}
                                onChange={(event) =>
                                    setType(event.target.value)
                                }
                            >
                                <option value="MANG_DI">Mang về</option>
                                <option value="TAI_BAN">Tại bàn</option>
                            </select>
                        </label>
                        {type === "TAI_BAN" && (
                            <label className="grid gap-1.5">
                                Bàn đang phục vụ
                                <select
                                    className={control}
                                    value={session}
                                    onChange={(event) =>
                                        setSession(event.target.value)
                                    }
                                >
                                    <option value="">Chọn bàn</option>
                                    {tables.map((table) => (
                                        <option
                                            key={table.id}
                                            value={table.session?.id}
                                        >
                                            {table.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        {type === "TAI_BAN" &&
                            board.isSuccess &&
                            tables.length === 0 && (
                                <p className="sm:col-span-2 text-muted-foreground">
                                    Chưa có bàn mở.{" "}
                                    <Link href="/tables" className="underline">
                                        Mở phiên bàn
                                    </Link>
                                </p>
                            )}
                        {type === "TAI_BAN" &&
                            (board.isError ||
                                (hasSession && existing.isError)) && (
                                <p
                                    role="alert"
                                    className="sm:col-span-2 text-destructive"
                                >
                                    Không kiểm tra được phiên bàn.{" "}
                                    <button
                                        type="button"
                                        className="underline"
                                        onClick={() => {
                                            void board.refetch();
                                            if (hasSession)
                                                void existing.refetch();
                                        }}
                                    >
                                        Thử lại
                                    </button>
                                </p>
                            )}
                        {type === "TAI_BAN" && hasSession && existing.data && (
                            <p className="sm:col-span-2">
                                Bàn có đơn{" "}
                                <Link
                                    className="font-medium text-primary underline"
                                    href={`/orders?orderId=${existing.data.id}`}
                                >
                                    {existing.data.code} · Gọi thêm món
                                </Link>
                            </p>
                        )}
                        <label className="grid gap-1.5">
                            Tên khách
                            <ValidatedInput
                                className={control}
                                value={name}
                                maxLength={150}
                                onChange={(event) =>
                                    setName(event.target.value)
                                }
                            />
                        </label>
                        <label className="grid gap-1.5">
                            Số điện thoại
                            <ValidatedInput
                                className={control}
                                type="tel"
                                maxLength={16}
                                value={phone}
                                aria-invalid={invalidPhone}
                                onChange={(event) =>
                                    setPhone(event.target.value)
                                }
                            />
                            {invalidPhone && (
                                <span className="text-xs text-destructive">
                                    Nhập 7–15 chữ số, có thể bắt đầu bằng dấu +.
                                </span>
                            )}
                        </label>
                        <label className="grid gap-1.5 sm:col-span-2">
                            Ghi chú đơn
                            <textarea
                                className={`${control} py-2`}
                                rows={2}
                                maxLength={500}
                                value={note}
                                onChange={(event) =>
                                    setNote(event.target.value)
                                }
                            />
                        </label>
                    </fieldset>
                }
            />
            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}
            {retry && (
                <Button
                    className="min-h-11 justify-self-end"
                    disabled={busy}
                    onClick={() => void submit(retry)}
                >
                    {busy ? "Đang đối chiếu…" : "Thử lại yêu cầu tạo đơn"}
                </Button>
            )}
        </div>
    );
}
