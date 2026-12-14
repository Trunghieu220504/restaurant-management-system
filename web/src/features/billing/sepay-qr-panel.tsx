import { Button } from "@/components/ui/button";
import { money } from "@/components/ops/controls";
import type { SepayQr } from "./api";

/**
 * Trạng thái khoản chuyển khoản của mã QR đang hiện, lấy từ hóa đơn (tự tải lại mỗi 3 giây):
 * CHO_XAC_NHAN, THANH_CONG hoặc HUY. Chưa thấy khoản trong hóa đơn thì là undefined.
 */
export type SepayQrStatus = string | undefined;

/**
 * Hiện mã QR chuyển khoản đúng số tiền của khoản thu, rồi chuyển sang thông báo khi tiền về.
 * Trạng thái hoàn toàn suy ra từ hóa đơn nên không cần kênh realtime riêng.
 */
export function SepayQrPanel({
    qr,
    status,
    onDismiss,
}: {
    qr: SepayQr;
    status: SepayQrStatus;
    onDismiss: () => void;
}) {
    const amount = money(qr.amount) + " VND";
    if (status === "THANH_CONG")
        return (
            <div
                role="status"
                className="space-y-2 rounded border-l-4 border-emerald-600 bg-emerald-50 p-4"
            >
                <p className="text-lg font-semibold">Thanh toán thành công</p>
                <p>Đã nhận {amount} chuyển khoản.</p>
                <Button variant="outline" onClick={onDismiss}>
                    Đóng
                </Button>
            </div>
        );
    if (status === "HUY")
        return (
            <div
                role="status"
                className="space-y-2 rounded border-l-4 border-amber-600 bg-amber-50 p-4"
            >
                <p>Khoản chuyển khoản {amount} đã bị hủy.</p>
                <Button variant="outline" onClick={onDismiss}>
                    Đóng
                </Button>
            </div>
        );
    return (
        <div className="grid justify-items-start gap-2 rounded border p-4">
            {/* Ảnh QR do dịch vụ VietQR dựng sẵn từ URL; không cần tối ưu bằng next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
                width={240}
                height={240}
                src={qr.qrUrl}
                alt={"QR chuyển khoản " + amount}
            />
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
                <dt>Ngân hàng</dt>
                <dd>{qr.bankName}</dd>
                <dt>Số tài khoản</dt>
                <dd>{qr.accountNumber}</dd>
                <dt>Chủ tài khoản</dt>
                <dd>{qr.accountName}</dd>
                <dt>Số tiền</dt>
                <dd>
                    <strong>{amount}</strong>
                </dd>
                <dt>Nội dung</dt>
                <dd>
                    <strong>{qr.code}</strong>
                </dd>
            </dl>
            <p role="status" className="text-sm">
                Đang chờ khách chuyển khoản… Màn hình tự cập nhật khi tiền về.
            </p>
            <Button variant="outline" onClick={onDismiss}>
                Ẩn QR
            </Button>
        </div>
    );
}
