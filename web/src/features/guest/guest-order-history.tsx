import { vietnamDateTime } from "@/lib/vietnam-date";
import { MenuPhoto, menuPhotoSource } from "@/features/catalog/menu-photo";
import { money, type Batch } from "./use-guest-orders";

const guestOrderStatuses: Record<string, string> = {
    CHO_XAC_NHAN: "Chờ xác nhận",
    DA_XAC_NHAN: "Đã xác nhận",
    DA_TU_CHOI: "Đã từ chối",
    DA_HUY: "Đã hủy",
    HUY: "Đã hủy",
    CHO_CHE_BIEN: "Chờ chế biến",
    DANG_LAM: "Đang chế biến",
    SAN_SANG: "Sẵn sàng phục vụ",
    DA_PHUC_VU: "Đã phục vụ",
    DA_HOAN_TAT: "Đã hoàn tất",
};

const paymentStates: Record<string, string> = {
    DA_THU_DU: "Đã thanh toán",
    THU_MOT_PHAN: "Thanh toán một phần",
    CHUA_THU: "Chưa thanh toán",
    DA_HUY: "Hóa đơn đã hủy",
};
export function GuestOrderHistory({
    orders,
    photos,
    back,
}: {
    orders: Batch[] | null;
    photos: Map<string, string | null>;
    back: () => void;
}) {
    if (!orders) return <p>Đang tải đơn hàng…</p>;
    if (!orders.length)
        return (
            <div className="qr-empty">
                <h2>Bạn chưa đặt món nào.</h2>
                <p>Tổng tiền 0 đ</p>
                <button className="qr-primary" onClick={back}>
                    Gọi món ngay
                </button>
            </div>
        );
    const bills = new Map(orders.map((b) => [b.orderCode, b.payment]));
    return (
        <>
            <div className="qr-total">
                <span>Tổng món đã gọi qua QR</span>
                <strong>
                    {money(orders.reduce((s, b) => s + Number(b.total), 0))}
                </strong>
            </div>
            {[...bills].map(
                ([code, bill]) =>
                    bill && (
                        <p key={code} className="qr-bill">
                            {code} · {paymentStates[bill.status] ?? bill.status}
                            <br />
                            Cả đơn đã thu {money(bill.paid)} · Còn lại{" "}
                            {money(bill.due)}
                        </p>
                    ),
            )}
            {orders.map((batch, i) => (
                <article key={batch.id} className="qr-batch">
                    <header>
                        <div>
                            <h3>
                                Lần gọi món{" "}
                                {String(orders.length - i).padStart(2, "0")}
                            </h3>
                            <small>
                                {batch.orderCode} · #{batch.id} ·{" "}
                                <time dateTime={batch.createdAt}>
                                    {vietnamDateTime.format(
                                        new Date(batch.createdAt),
                                    )}
                                </time>
                            </small>
                        </div>
                        <span className="qr-state" data-state={batch.status}>
                            {guestOrderStatuses[batch.status] ?? batch.status}
                        </span>
                    </header>
                    {batch.items.map((item, index) => (
                        <div className="qr-row" key={index}>
                            <MenuPhoto
                                src={menuPhotoSource(
                                    item.menuItemId,
                                    photos.get(item.menuItemId),
                                )}
                            />
                            <div className="qr-grow">
                                <h4>
                                    {item.quantity} × {item.name}
                                </h4>
                                <small>
                                    {[item.variant, ...item.options].join(
                                        " · ",
                                    )}{" "}
                                    · {money(item.unitPrice)}
                                </small>
                                {item.note && <p>{item.note}</p>}
                                <div className="qr-between">
                                    <span
                                        className="qr-state"
                                        data-state={item.status}
                                    >
                                        {guestOrderStatuses[item.status] ??
                                            item.status}
                                    </span>
                                    <strong>{money(item.total)}</strong>
                                </div>
                            </div>
                        </div>
                    ))}
                    <div className="qr-between">
                        <span>Tạm tính</span>
                        <strong>{money(batch.total)}</strong>
                    </div>
                </article>
            ))}
        </>
    );
}
