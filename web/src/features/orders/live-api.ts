import { authFetch } from "@/lib/auth/auth-client";

export type LiveBatch = {
    id: number;
    number: number;
    status: string;
    total: number;
    portions: {
        id: number;
        menuItemName: string;
        variantName: string;
        optionNames: string[];
        unitPrice: number;
        status: string;
    }[];
};
export type LiveOrder = {
    id: number;
    code: string;
    type: string;
    businessDayId: string;
    sessionId: number | null;
    tableLabel: string | null;
    customerName: string | null;
    batches: LiveBatch[];
};
export class SalesRequestError extends Error {
    constructor(
        readonly status: number,
        readonly code: string | undefined,
        message: string,
    ) {
        super(message);
    }
}

export async function salesRequest<T>(
    path: string,
    body?: unknown,
    key?: string,
    signal?: AbortSignal,
): Promise<T> {
    const response = await authFetch(
        path,
        body === undefined
            ? { cache: "no-store", signal }
            : {
                  method: "POST",
                  headers: {
                      "Content-Type": "application/json",
                      ...(key ? { "Idempotency-Key": key } : {}),
                  },
                  body: JSON.stringify(body),
              },
    );
    if (!response.ok) {
        const problem = await response.json().catch(() => ({}));
        const messages: Record<string, string> = {
            "sales.order.session_has_open_order":
                "Bàn này đã có đơn mở. Tải lại danh sách và chọn đơn đó.",
            "sales.input.invalid":
                "Thông tin đơn hàng chưa hợp lệ. Vui lòng kiểm tra lại.",
            "sales.batch.empty": "Chọn ít nhất một món trước khi tạo đơn.",
            "sales.batch.line_invalid":
                "Có món hoặc tùy chọn hiện không thể bán. Hãy kiểm tra lại giỏ món.",
            "sales.batch.not_pending":
                "Đợt này đã được xử lý. Danh sách sẽ được tải lại.",
            "salesday.day.not_open": "Ngày bán chưa mở hoặc đang chốt.",
            "sales.pricing.changed":
                "Giá món đã thay đổi. Hãy kiểm tra giỏ món trước khi gửi lại.",
            "billing.order.not_settled":
                "Đơn còn món chưa giao hoặc nghĩa vụ chưa xử lý xong.",
            "sales.order.has_pending_batches":
                "Đơn còn đợt gọi món chờ xác nhận. Hãy xử lý ở mục Chờ xác nhận.",
            "sales.order.processing_incomplete":
                "Đơn còn món chưa giao hoặc sự cố chưa xử lý. Hãy kiểm tra mục Giao món và Sự cố món.",
            "sales.order.changed":
                "Đơn vừa thay đổi. Hãy thử lại sau khi dữ liệu được cập nhật.",
            "sales.order.has_invoice":
                "Đơn đã có hóa đơn. Hãy xử lý ở màn hóa đơn hoặc hoàn tiền.",
            "sales.order.has_active_portions":
                "Đơn còn món đã xác nhận. Hãy xử lý món trước.",
            "sales.order.not_open":
                "Đơn đã hoàn tất hoặc đã hủy. Hãy mở trang xem đơn để kiểm tra.",
            "billing.invoice.unsettled":
                "Số tiền đã thu chưa khớp số tiền phải thu. Hãy đối soát hóa đơn trước khi đóng đơn.",
            "billing.invoice.missing_charges":
                "Hóa đơn còn thiếu món đã xác nhận. Hãy tải lại và kiểm tra hóa đơn.",
            "billing.transfer.pending":
                "Hóa đơn còn giao dịch chuyển khoản chờ xác nhận.",
            "billing.refund.pending":
                "Hóa đơn còn yêu cầu hoàn tiền đang xử lý.",
        };
        throw new SalesRequestError(
            response.status,
            problem.code,
            messages[problem.code] ??
                (response.status === 403
                    ? "Bạn không có quyền thực hiện thao tác này."
                    : (problem.code ??
                      "Không thể xử lý yêu cầu. Hãy tải lại để kiểm tra trạng thái.")),
        );
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
}
