"use client";
import {
    startTransition,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    ViewTransition,
} from "react";
import { Button } from "@/components/ui/button";
import {
    Check,
    ChefHat,
    CupSoda,
    RefreshCw,
    TriangleAlert,
    Volume2,
    VolumeX,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { WaitingTimer } from "@/components/ops/controls";
import { authFetch } from "@/lib/auth/auth-client";
import {
    OperationsFeed,
    type ConnectionState,
} from "@/lib/realtime/operations";
import {
    createSignalRTransport,
    operationsAccessToken,
} from "@/lib/realtime/signalr";
import {
    createBrowserAudio,
    NotificationSound,
    type SoundState,
} from "@/lib/sound/notification-sound";
import {
    createFulfillmentApi,
    FulfillmentApiError,
    type FulfillmentTicket,
} from "./api";

function version(value: string): bigint {
    const bytes = atob(value);
    if (bytes.length !== 8) throw new Error("Invalid ticket version");
    return [...bytes].reduce(
        (total, byte) => total * BigInt(256) + BigInt(byte.charCodeAt(0)),
        BigInt(0),
    );
}
const terminal = (status: string) =>
    status === "DA_GIAO" || status === "DA_HUY" || status === "LOI";
export function KitchenLive({
    permissions,
    orderCode,
    orderId,
    fixedStation,
    onReportTicket,
}: {
    permissions: readonly string[];
    orderCode?: string;
    orderId?: number;
    fixedStation?: "BEP" | "BAR";
    onReportTicket?: (ticket: FulfillmentTicket) => void;
}) {
    const motionScope = useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const [hasSnapshot, setHasSnapshot] = useState(false);
    const canServe = permissions.includes("fulfillment.portions.serve");
    const servingOnly =
        canServe && !permissions.some((value) => value.endsWith(".process"));
    const showDelivered = canServe && orderId !== undefined;
    const stationKey = ["BEP", "BAR"]
        .filter(
            (station) =>
                (!fixedStation || station === fixedStation) &&
                (canServe ||
                    permissions.includes(
                        station === "BEP"
                            ? "fulfillment.kitchen.process"
                            : "fulfillment.bar.process",
                    )),
        )
        .join(",");
    const [station, setStation] = useState<string>(fixedStation ?? "all");
    const [selectedStatus, selectStatus] = useState<string | null>(null);
    const [tickets, setTickets] = useState<FulfillmentTicket[]>([]);
    const [connection, setConnection] = useState<ConnectionState>("offline");
    const [error, setError] = useState("");
    const [commandError, setCommandError] = useState("");
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState<number | null>(null);
    const [retry, setRetry] = useState(0);
    const [soundState, setSoundState] = useState<SoundState>({
        muted: false,
        blocked: false,
        unlocked: false,
    });
    const [enablingSound, setEnablingSound] = useState(false);
    const [soundNotice, setSoundNotice] = useState("");
    const soundEnabled =
        soundState.unlocked && !soundState.muted && !soundState.blocked;
    const soundAction = soundEnabled ? "Tắt âm thanh" : "Bật âm thanh";
    const sound = useRef<NotificationSound | null>(null);
    const appliedVersions = useRef(new Map<string, bigint>());
    const api = useMemo(() => createFulfillmentApi(), []);
    useEffect(() => {
        const player = new NotificationSound(
            createBrowserAudio(),
            window.localStorage,
            setSoundState,
        );
        sound.current = player;
        return () => {
            sound.current = null;
            void player.dispose();
        };
    }, []);
    async function toggleSound() {
        const player = sound.current;
        if (!player || enablingSound) return;
        const { muted, blocked, unlocked } = player.current;
        if (unlocked && !muted && !blocked) {
            player.toggleMute();
            setSoundNotice("Đã tắt âm thanh thông báo.");
            return;
        }
        setEnablingSound(true);
        setSoundNotice("");
        try {
            await player.unlock();
            if (sound.current !== player || player.current.blocked) return;
            if (player.current.muted) player.toggleMute();
            await player.notify();
            if (sound.current === player && !player.current.blocked)
                setSoundNotice("Đã bật âm thanh thông báo.");
        } finally {
            if (sound.current === player) setEnablingSound(false);
        }
    }
    useEffect(() => {
        let active = true;
        const stations = stationKey.split(",").filter(Boolean);
        if (!stations.length) return;
        const versions = appliedVersions.current;
        const visible = (row: FulfillmentTicket) =>
            !terminal(row.status) ||
            (showDelivered && row.status === "DA_GIAO");
        const remember = (id: string | number, raw: string) => {
            const value = version(raw),
                before = versions.get(String(id));
            if (before === undefined || value > before)
                versions.set(String(id), value);
        };
        const selected =
            station === "all"
                ? stations
                : stations.filter((value) => value === station);
        const transport = createSignalRTransport<FulfillmentTicket>(
            "/hubs/operations",
            "TicketChanged",
            operationsAccessToken,
            canServe
                ? [{ method: "JoinServing" }]
                : selected.map((value) => ({
                      method: "JoinStation",
                      args: [value],
                  })),
        );
        const readSnapshot = async () => {
            const query = new URLSearchParams();
            if (station !== "all") query.set("station", station);
            if (showDelivered) query.set("orderId", String(orderId));
            const response = await authFetch(
                "/api/fulfillment/snapshot" + (query.size ? "?" + query : ""),
                { cache: "no-store" },
            );
            if (!response.ok)
                throw new Error("Không tải được trạng thái chế biến.");
            const snapshot: {
                tickets: FulfillmentTicket[];
                tombstones: { id: number; version: string }[];
            } = await response.json();
            if (!active) return [];
            snapshot.tombstones.forEach((row) => remember(row.id, row.version));
            snapshot.tickets.forEach((row) => remember(row.id, row.version));
            return snapshot.tickets.filter(
                (row) => selected.includes(row.station) && visible(row),
            );
        };
        const applySnapshot = (rows: FulfillmentTicket[]) => {
            if (!active) return;
            setHasSnapshot(true);
            const statuses = servingOnly
                ? ["SAN_SANG"]
                : ["MOI", "DANG_LAM", "SAN_SANG"];
            if (showDelivered) statuses.push("DA_GIAO");
            selectStatus(
                (current) =>
                    current ??
                    statuses.find((status) =>
                        rows.some((row) => row.status === status),
                    ) ??
                    statuses[0],
            );
            setTickets((current) =>
                rows.flatMap((row) => {
                    const newer = current.find(
                        (item) => String(item.id) === String(row.id),
                    );
                    const known = versions.get(String(row.id));
                    if (known === undefined || known <= version(row.version))
                        return [row];
                    return newer && version(newer.version) === known
                        ? [newer]
                        : [];
                }),
            );
        };
        const feed = new OperationsFeed(transport, readSnapshot, {
            snapshot: (rows) => {
                applySnapshot(rows);
                setError("");
            },
            state: setConnection,
            error: () => {
                setError(
                    "Mất kết nối thời gian thực. Đang thử kết nối lại; bạn có thể tải lại hàng đợi.",
                );
                void readSnapshot()
                    .then(applySnapshot)
                    .catch(() => {});
            },
            event: (event, audible) => {
                const row = event.payload;
                if (
                    !selected.includes(row.station) ||
                    (showDelivered && row.orderCode !== orderCode)
                )
                    return;
                let value: bigint;
                try {
                    value = version(row.version);
                } catch {
                    return;
                }
                if (value <= (versions.get(String(row.id)) ?? BigInt(-1)))
                    return;
                remember(row.id, row.version);
                startTransition(() =>
                    setTickets((current) =>
                        !visible(row)
                            ? current.filter(
                                  (item) => String(item.id) !== String(row.id),
                              )
                            : [
                                  ...current.filter(
                                      (item) =>
                                          String(item.id) !== String(row.id),
                                  ),
                                  row,
                              ].sort((a, b) =>
                                  a.createdAt.localeCompare(b.createdAt),
                              ),
                    ),
                );
                if (
                    audible &&
                    (canServe
                        ? row.status === "SAN_SANG"
                        : row.status === "MOI")
                ) {
                    setNotice(
                        canServe
                            ? "Có món vừa sẵn sàng để giao."
                            : "Có phiếu chế biến mới.",
                    );
                    void sound.current?.notify();
                }
            },
        });
        void feed.start();
        return () => {
            active = false;
            void feed.stop();
        };
    }, [
        stationKey,
        station,
        canServe,
        servingOnly,
        retry,
        orderCode,
        orderId,
        showDelivered,
    ]);
    useEffect(() => {
        if (connection !== "offline") return;
        const timer = window.setInterval(
            () => setRetry((value) => value + 1),
            10000,
        );
        return () => window.clearInterval(timer);
    }, [connection]);
    function actionFor(ticket: FulfillmentTicket) {
        if (ticket.status === "SAN_SANG")
            return canServe
                ? { name: "deliver" as const, label: "Giao món" }
                : null;
        const process = permissions.includes(
            ticket.station === "BEP"
                ? "fulfillment.kitchen.process"
                : "fulfillment.bar.process",
        );
        if (!process) return null;
        if (ticket.status === "MOI")
            return { name: "start" as const, label: "Bắt đầu" };
        if (ticket.status === "DANG_LAM")
            return { name: "ready" as const, label: "Hoàn thành" };
        return null;
    }
    async function transition(ticket: FulfillmentTicket) {
        if (busy !== null) return;
        const action = actionFor(ticket);
        if (!action) return;
        setBusy(Number(ticket.id));
        setCommandError("");
        setNotice("");
        try {
            const response = await api.transition(ticket, action.name);
            const updated = {
                ...response,
                dishName: response.dishName ?? ticket.dishName,
                variantName: response.variantName ?? ticket.variantName,
                optionNames: response.optionNames ?? ticket.optionNames,
                note: response.note ?? ticket.note,
                orderCode: response.orderCode ?? ticket.orderCode,
            };
            const id = String(updated.id);
            const latest = version(updated.version);
            if (latest < (appliedVersions.current.get(id) ?? BigInt(-1)))
                return;
            appliedVersions.current.set(id, latest);
            startTransition(() =>
                setTickets((current) =>
                    terminal(updated.status) &&
                    !(showDelivered && updated.status === "DA_GIAO")
                        ? current.filter((row) => String(row.id) !== id)
                        : current.map((row) =>
                              String(row.id) === id ? updated : row,
                          ),
                ),
            );
            if (updated.status === "DA_GIAO")
                setNotice(
                    `Đã giao ${updated.dishName ?? `phiếu #${updated.id}`}.`,
                );
        } catch (cause) {
            if (cause instanceof FulfillmentApiError) {
                setCommandError(
                    cause.code === "fulfillment.incident.pending"
                        ? "Phiếu có sự cố chờ duyệt. Hãy xử lý sự cố trước khi giao món."
                        : cause.status === 409
                          ? "Phiếu không còn đủ điều kiện để thực hiện thao tác này. Đang tải lại trạng thái."
                          : "Không cập nhật được phiếu. Hãy kiểm tra quyền và kết nối.",
                );
            } else {
                setCommandError(
                    "Chưa xác nhận được kết quả. Đang tải lại trạng thái phiếu.",
                );
            }
            setRetry((value) => value + 1);
        } finally {
            setBusy(null);
        }
    }
    const columns = servingOnly
        ? [["SAN_SANG", "Sẵn sàng giao"]]
        : [
              ["MOI", "Mới"],
              ["DANG_LAM", "Đang làm"],
              ["SAN_SANG", "Sẵn sàng"],
          ];
    if (showDelivered) columns.push(["DA_GIAO", "Đã giao"]);
    const scopedTickets = tickets.filter(
        (ticket) =>
            stationKey.split(",").includes(ticket.station) &&
            (station === "all" || ticket.station === station) &&
            (orderCode === undefined || ticket.orderCode === orderCode),
    );
    const activeStatus =
        selectedStatus ??
        columns.find(([value]) =>
            scopedTickets.some((ticket) => ticket.status === value),
        )?.[0] ??
        columns[0][0];
    const stationTitle =
        stationKey === "BEP"
            ? "Trạm bếp"
            : stationKey === "BAR"
              ? "Trạm Bar"
              : "Bếp và Bar";
    if (!stationKey)
        return <p role="status">Bạn không có quyền xem hàng đợi này.</p>;
    return (
        <section
            className="kitchen-workspace space-y-4"
            aria-label={servingOnly ? "Món chờ giao" : "Hàng đợi bếp và bar"}
        >
            <header className="station-band flex flex-wrap items-center justify-between gap-3">
                <div className="station-identity">
                    <span className="station-symbol" aria-hidden="true">
                        {stationKey === "BAR" ? (
                            <CupSoda size={30} />
                        ) : (
                            <ChefHat size={30} />
                        )}
                    </span>
                    <div>
                        <h2 className="text-xl font-semibold">
                            {servingOnly ? "Món chờ giao" : stationTitle}
                        </h2>
                        <p role="status">
                            {connection === "live"
                                ? "Đã kết nối thời gian thực"
                                : connection === "syncing"
                                  ? "Đang đồng bộ…"
                                  : "Đang kết nối lại…"}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button
                        variant="outline"
                        size="icon"
                        aria-label="Tải lại hàng đợi"
                        title="Tải lại hàng đợi"
                        onClick={() => {
                            setCommandError("");
                            setRetry((value) => value + 1);
                        }}
                    >
                        <RefreshCw aria-hidden="true" size={18} />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        disabled={enablingSound}
                        aria-label={soundAction}
                        title={soundAction}
                        onClick={() => void toggleSound()}
                    >
                        {soundEnabled ? (
                            <Volume2 aria-hidden="true" size={18} />
                        ) : (
                            <VolumeX aria-hidden="true" size={18} />
                        )}
                    </Button>
                </div>
            </header>
            {!servingOnly && (
                <dl className="station-stats" aria-label="Tiến độ chế biến">
                    {columns.map(([status, label]) => (
                        <div key={status} data-status={status}>
                            <dt>{label}</dt>
                            <dd>
                                {hasSnapshot
                                    ? scopedTickets.filter(
                                          (ticket) => ticket.status === status,
                                      ).length
                                    : "—"}
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
            {notice && (
                <p role="status" className="rounded bg-emerald-50 p-3">
                    {notice}
                </p>
            )}
            {soundNotice && !soundState.blocked && (
                <p role="status">{soundNotice}</p>
            )}
            {soundState.blocked && (
                <p role="alert" className="rounded bg-amber-50 p-3">
                    Trình duyệt chưa cho phép âm thanh. Nhấn “Bật âm thanh”;
                    thông báo trên màn hình vẫn hoạt động.
                </p>
            )}
            {error && (
                <p role="alert" className="rounded bg-amber-50 p-3">
                    {error}
                </p>
            )}
            {commandError && (
                <p role="alert" className="rounded bg-amber-50 p-3">
                    {commandError}
                </p>
            )}
            {!fixedStation && stationKey.includes(",") && (
                <label>
                    Trạm
                    <select
                        className="ml-2 min-h-11 rounded border p-2"
                        value={station}
                        onChange={(event) => setStation(event.target.value)}
                    >
                        <option value="all">Tất cả trạm được phép</option>
                        {stationKey.includes("BEP") && (
                            <option value="BEP">Bếp</option>
                        )}
                        {stationKey.includes("BAR") && (
                            <option value="BAR">Bar</option>
                        )}
                    </select>
                </label>
            )}
            {orderCode && (
                <p className="text-sm font-semibold text-primary">
                    Đơn {orderCode}
                </p>
            )}
            <nav
                aria-label="Trạng thái phiếu"
                className="flex flex-wrap gap-1 border-b"
            >
                {columns.map(([value, label]) => (
                    <button
                        type="button"
                        key={value}
                        aria-pressed={activeStatus === value}
                        className={cn(
                            "min-h-11 border-b-2 px-3 text-sm",
                            activeStatus === value
                                ? "border-primary font-semibold text-primary"
                                : "border-transparent text-muted-foreground",
                        )}
                        onClick={() => selectStatus(value)}
                    >
                        {label}{" "}
                        <span className="ml-1 tabular-nums">
                            {
                                scopedTickets.filter(
                                    (ticket) => ticket.status === value,
                                ).length
                            }
                        </span>
                    </button>
                ))}
            </nav>
            <div className={servingOnly ? "serving-board" : "kds-board"}>
                {columns.map(([status, label]) => (
                    <section
                        key={status}
                        aria-label={label}
                        className="kds-column"
                        data-selected={status === activeStatus}
                        data-status={status}
                    >
                        <h3 className="kds-column-title">
                            {label}
                            <span>
                                {
                                    scopedTickets.filter(
                                        (ticket) => ticket.status === status,
                                    ).length
                                }
                            </span>
                        </h3>
                        <ul className="kds-tickets">
                            {scopedTickets
                                .filter((ticket) => ticket.status === status)
                                .map((ticket) => {
                                    const action = actionFor(ticket);
                                    return (
                                        <ViewTransition
                                            key={String(ticket.id)}
                                            name={`ticket-${motionScope}-${ticket.station}-${ticket.id}`}
                                            default="none"
                                            share="ticket-move"
                                            enter="ticket-enter"
                                            exit="ticket-exit"
                                        >
                                            <li className="kds-ticket">
                                                <strong>
                                                    Phiếu #{ticket.id} ·{" "}
                                                    {ticket.station === "BEP"
                                                        ? "Bếp"
                                                        : "Bar"}
                                                </strong>
                                                <p className="font-semibold">
                                                    {ticket.dishName ??
                                                        `Phần món #${ticket.portionId}`}
                                                </p>
                                                <p>
                                                    {ticket.variantName}{" "}
                                                    {ticket.optionNames?.join(
                                                        ", ",
                                                    )}
                                                </p>
                                                {ticket.note && (
                                                    <p>
                                                        Ghi chú: {ticket.note}
                                                    </p>
                                                )}
                                                <p>{ticket.orderCode}</p>
                                                <WaitingTimer
                                                    since={ticket.createdAt}
                                                />
                                                {action && (
                                                    <Button
                                                        disabled={
                                                            busy !== null ||
                                                            (connection !==
                                                                "live" &&
                                                                action.name !==
                                                                    "deliver")
                                                        }
                                                        onClick={() =>
                                                            void transition(
                                                                ticket,
                                                            )
                                                        }
                                                    >
                                                        {busy ===
                                                        Number(ticket.id) ? (
                                                            "Đang cập nhật…"
                                                        ) : (
                                                            <>
                                                                <Check
                                                                    aria-hidden="true"
                                                                    size={16}
                                                                />
                                                                {action.label}
                                                            </>
                                                        )}
                                                    </Button>
                                                )}
                                                {onReportTicket &&
                                                    (ticket.status === "MOI" ||
                                                        ticket.status ===
                                                            "DANG_LAM") && (
                                                        <Button
                                                            variant="outline"
                                                            disabled={
                                                                busy !== null
                                                            }
                                                            onClick={() =>
                                                                onReportTicket(
                                                                    ticket,
                                                                )
                                                            }
                                                        >
                                                            <TriangleAlert
                                                                aria-hidden="true"
                                                                size={15}
                                                            />
                                                            Báo sự cố
                                                        </Button>
                                                    )}
                                                {!action &&
                                                    ticket.status ===
                                                        "SAN_SANG" && (
                                                        <p className="ticket-ready">
                                                            <Check
                                                                aria-hidden="true"
                                                                size={16}
                                                            />
                                                            Chờ nhân viên nhận
                                                            món
                                                        </p>
                                                    )}
                                            </li>
                                        </ViewTransition>
                                    );
                                })}
                        </ul>
                        {!error &&
                            connection === "live" &&
                            scopedTickets.filter(
                                (ticket) => ticket.status === status,
                            ).length === 0 && (
                                <p className="p-3 text-sm text-muted-foreground">
                                    Chưa có món trong trạng thái này.
                                </p>
                            )}
                    </section>
                ))}
            </div>
        </section>
    );
}
