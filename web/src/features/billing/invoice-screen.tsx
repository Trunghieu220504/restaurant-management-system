"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Copy, Download, Pencil, Printer, Save, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useRevealEditor } from "@/lib/use-reveal-editor";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { MoneyInput, money } from "@/components/ops/controls";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { BillingApiError, createBillingApi, type BillingInvoice } from "./api";
import { InvoiceContent, invoiceCsv, invoiceText } from "./invoice-content";
import { RequestAttempts } from "./request-attempts";

type Edit = {
    mode: "PERCENT" | "VND";
    percent: string;
    fixed: number | null;
    version: string;
    base: number;
};

const errors: Record<string, string> = {
    "billing.invoice.changed":
        "Hóa đơn vừa thay đổi. Hãy tải lại trước khi chỉnh sửa.",
    "billing.invoice.discount_locked":
        "Hãy xử lý khoản thanh toán đang có trước khi chỉnh sửa giảm giá.",
    "billing.invoice.payment_exists":
        "Hóa đơn đã thu tiền hoặc đang chờ xác nhận chuyển khoản.",
    "billing.invoice.preparation_started":
        "Đơn đã bắt đầu chế biến hoặc có sự cố chờ xử lý.",
    "billing.invoice.closed": "Hóa đơn đã đóng.",
    "billing.invoice.voided": "Hóa đơn đã hủy.",
    "salesday.day.not_open": "Ngày bán hiện không mở.",
    "billing.amount.exceeds_available": "Số tiền giảm vượt mức có thể áp dụng.",
    "billing.input.invalid": "Kiểm tra lại giá trị giảm giá.",
};

function downloadCsv(invoice: BillingInvoice) {
    const url = URL.createObjectURL(
        new Blob(["\uFEFF", invoiceCsv(invoice)], {
            type: "text/csv;charset=utf-8",
        }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `hoa-don-${invoice.id}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function InvoiceScreen({ orderId }: { orderId: number }) {
    const api = useMemo(() => createBillingApi(), []);
    const router = useRouter();
    const { user } = useAuth();
    const { can } = usePermissions();
    const checkout = `/orders?orderId=${orderId}&tab=pay`;
    const invoice = useQuery({
        queryKey: ["billing-live", orderId],
        queryFn: () => api.invoiceForOrder(orderId),
        refetchInterval: 5000,
    });
    const [edit, setEdit] = useState<Edit | null>(null);
    const discountFormRef = useRevealEditor();
    const [voidOpen, setVoidOpen] = useState(false);
    const [voidReason, setVoidReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState("");
    const requests = useRef(new RequestAttempts());
    const inFlight = useRef(false);
    const bill = invoice.data;
    const canCollect =
        can("billing.payments.collect") &&
        !!user?.roles.some((role) => role === "Manager" || role === "Staff");
    const hasPayment = bill?.payments.some(
        (payment) =>
            payment.status === "THANH_CONG" ||
            payment.status === "CHO_XAC_NHAN",
    );
    const canVoid =
        canCollect &&
        can("sales.orders.manage") &&
        !bill?.closed &&
        !hasPayment;
    const canEdit =
        canCollect && !bill?.closed && !hasPayment && !bill?.waivers.length;
    const percent =
        edit && /^[0-9]+(?:[.,][0-9]{1,2})?$/.test(edit.percent)
            ? Number(edit.percent.replace(",", "."))
            : null;
    const value = edit?.mode === "PERCENT" ? percent : edit?.fixed;
    const valid =
        edit &&
        value != null &&
        value >= 0 &&
        value <= (edit.mode === "PERCENT" ? 100 : edit.base);
    const changed =
        edit &&
        (bill?.version !== edit.version ||
            Number(bill?.discountBase) !== edit.base);

    async function write(
        operation: string,
        payload: unknown,
        action: (key: string) => Promise<unknown>,
        message: string,
    ) {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setFailure("");
        const key = requests.current.begin(operation, payload);
        try {
            await action(key);
            requests.current.complete(operation, key);
            setEdit(null);
            setVoidOpen(false);
            toast.success(message);
            await invoice.refetch();
        } catch (error) {
            setFailure(
                error instanceof BillingApiError
                    ? (errors[error.code] ??
                          "Máy chủ chưa xử lý được yêu cầu. Hãy thử lại.")
                    : "Chưa kết nối được máy chủ. Hãy thử lại.",
            );
            if (error instanceof BillingApiError && error.status === 409)
                await invoice.refetch();
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    }

    return (
        <div className="max-w-5xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h1 className="text-2xl font-semibold">Chi tiết hóa đơn</h1>
                <Button asChild variant="outline">
                    <Link href={checkout}>Về màn thu tiền</Link>
                </Button>
            </div>
            {invoice.isPending && <p role="status">Đang tải hóa đơn…</p>}
            {!bill && invoice.isError && (
                <p role="alert">
                    {invoice.error instanceof BillingApiError &&
                    invoice.error.status === 404
                        ? "Xác nhận ít nhất một đợt món để lập hóa đơn."
                        : "Chưa tải được hóa đơn."}{" "}
                    <Button
                        variant="outline"
                        onClick={() => void invoice.refetch()}
                    >
                        Tải lại
                    </Button>
                </p>
            )}
            {bill && (
                <>
                    <InvoiceContent invoice={bill} />
                    {failure && !voidOpen && (
                        <p role="alert" className="text-red-700">
                            {failure}
                        </p>
                    )}
                    {edit && (
                        <form
                            ref={discountFormRef}
                            tabIndex={-1}
                            data-inline-editor
                            aria-label="Giảm giá hóa đơn"
                            id="invoice-discount"
                            className="grid gap-3 rounded-lg border bg-card p-4"
                            onSubmit={(event) => {
                                event.preventDefault();
                                if (
                                    !valid ||
                                    !canEdit ||
                                    changed ||
                                    value == null
                                )
                                    return;
                                const body = {
                                    businessDayId: bill.businessDayId,
                                    mode: edit.mode,
                                    value,
                                    version: edit.version,
                                    base: edit.base,
                                };
                                void write(
                                    "discount",
                                    body,
                                    (key) => api.discount(bill.id, body, key),
                                    "Đã lưu giảm giá hóa đơn.",
                                );
                            }}
                        >
                            <fieldset disabled={busy} className="grid gap-3">
                                <legend className="font-semibold">
                                    Giảm giá hóa đơn
                                </legend>
                                <div className="flex flex-wrap gap-4">
                                    <label className="flex min-h-11 items-center gap-2">
                                        <input
                                            type="radio"
                                            name="discount-mode"
                                            checked={edit.mode === "PERCENT"}
                                            onChange={() =>
                                                setEdit({
                                                    ...edit,
                                                    mode: "PERCENT",
                                                })
                                            }
                                        />
                                        Theo %
                                    </label>
                                    <label className="flex min-h-11 items-center gap-2">
                                        <input
                                            type="radio"
                                            name="discount-mode"
                                            checked={edit.mode === "VND"}
                                            onChange={() =>
                                                setEdit({
                                                    ...edit,
                                                    mode: "VND",
                                                })
                                            }
                                        />
                                        Theo VND
                                    </label>
                                </div>
                                {edit.mode === "PERCENT" ? (
                                    <label className="grid max-w-xs gap-1">
                                        Phần trăm giảm giá
                                        <input
                                            className="min-h-11 rounded-md border bg-background px-3"
                                            inputMode="decimal"
                                            value={edit.percent}
                                            aria-invalid={
                                                edit.percent !== "" &&
                                                (percent === null ||
                                                    percent > 100)
                                            }
                                            onChange={(event) =>
                                                setEdit({
                                                    ...edit,
                                                    percent: event.target.value,
                                                })
                                            }
                                        />
                                        {edit.percent !== "" &&
                                            (percent === null ||
                                                percent > 100) && (
                                                <span className="text-sm text-red-700">
                                                    Nhập từ 0 đến 100, tối đa
                                                    hai chữ số thập phân.
                                                </span>
                                            )}
                                    </label>
                                ) : (
                                    <label className="grid max-w-xs gap-1">
                                        Số tiền giảm giá
                                        <MoneyInput
                                            id="invoice-discount-vnd"
                                            min={0}
                                            max={edit.base}
                                            value={edit.fixed}
                                            onChange={(fixed) =>
                                                setEdit({ ...edit, fixed })
                                            }
                                        />
                                    </label>
                                )}
                                <p className="text-sm text-muted-foreground">
                                    Giá trị làm căn cứ giảm giá là{" "}
                                    {money(edit.base)} VND. Nhập 0 để bỏ giảm
                                    giá.
                                </p>
                                {changed && (
                                    <p role="alert">
                                        Hóa đơn vừa cập nhật. Hãy mở lại phần
                                        chỉnh sửa để lưu.
                                    </p>
                                )}
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="justify-self-start"
                                    onClick={() => {
                                        setFailure("");
                                        setEdit(null);
                                    }}
                                >
                                    Bỏ chỉnh sửa
                                </Button>
                            </fieldset>
                        </form>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                        <AlertDialog
                            open={voidOpen}
                            onOpenChange={(open) => {
                                if (!busy) {
                                    setFailure("");
                                    if (open) setVoidReason("");
                                    setVoidOpen(open);
                                }
                            }}
                        >
                            <AlertDialogTrigger asChild>
                                <Button
                                    variant="outline"
                                    disabled={!canVoid || busy || !!edit}
                                    aria-label="Hủy hóa đơn"
                                >
                                    <Trash2 size={16} aria-hidden="true" /> Hủy
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogTitle>
                                    Hủy hóa đơn {bill.number}?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                    Hệ thống sẽ hủy hóa đơn, đơn hàng và các
                                    phiếu chưa chế biến. Chỉ áp dụng khi đơn
                                    chưa thu tiền và bếp chưa bắt đầu làm món.
                                </AlertDialogDescription>
                                <label className="grid gap-1.5 text-sm">
                                    Lý do hủy hóa đơn
                                    <input
                                        className="min-h-11 rounded-md border bg-background px-3"
                                        required
                                        maxLength={400}
                                        value={voidReason}
                                        disabled={busy}
                                        onChange={(event) =>
                                            setVoidReason(event.target.value)
                                        }
                                    />
                                </label>
                                {failure && (
                                    <p role="alert" className="text-red-700">
                                        {failure}
                                    </p>
                                )}
                                <AlertDialogFooter>
                                    <AlertDialogCancel disabled={busy}>
                                        Quay lại
                                    </AlertDialogCancel>
                                    <Button
                                        variant="destructive"
                                        disabled={
                                            busy ||
                                            !canVoid ||
                                            !voidReason.trim()
                                        }
                                        onClick={() =>
                                            void write(
                                                "void",
                                                [
                                                    orderId,
                                                    bill.businessDayId,
                                                    voidReason.trim(),
                                                ],
                                                (key) =>
                                                    api.voidInvoice(
                                                        orderId,
                                                        bill.businessDayId,
                                                        key,
                                                        voidReason.trim(),
                                                    ),
                                                "Đã hủy hóa đơn.",
                                            )
                                        }
                                    >
                                        {busy
                                            ? "Đang hủy…"
                                            : "Xác nhận hủy hóa đơn"}
                                    </Button>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                        <Button
                            variant="outline"
                            disabled={busy || !!edit}
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(
                                        invoiceText(bill),
                                    );
                                } catch {
                                    setFailure(
                                        "Chưa sao chép được hóa đơn. Hãy kiểm tra quyền truy cập clipboard của trình duyệt.",
                                    );
                                    return;
                                }
                                toast.success("Đã sao chép nội dung hóa đơn.");
                                router.push(checkout);
                            }}
                        >
                            <Copy size={16} aria-hidden="true" /> Sao chép
                        </Button>
                        <Button
                            variant="outline"
                            disabled={busy || !!edit}
                            onClick={() => downloadCsv(bill)}
                        >
                            <Download size={16} aria-hidden="true" /> Xuất file
                        </Button>
                        <Button
                            variant="outline"
                            disabled={busy || !!edit || !canEdit}
                            onClick={() => {
                                setFailure("");
                                setEdit({
                                    mode:
                                        bill.discount?.mode === "PERCENT"
                                            ? "PERCENT"
                                            : "VND",
                                    percent:
                                        bill.discount?.mode === "PERCENT"
                                            ? String(bill.discount.value)
                                            : "",
                                    fixed:
                                        bill.discount?.mode === "VND"
                                            ? Number(bill.discount.value)
                                            : null,
                                    version: bill.version ?? "",
                                    base: Number(bill.discountBase),
                                });
                            }}
                        >
                            <Pencil size={16} aria-hidden="true" /> Chỉnh sửa
                        </Button>
                        <Button
                            type="submit"
                            form="invoice-discount"
                            disabled={busy || !canEdit || !valid || !!changed}
                        >
                            <Save size={16} aria-hidden="true" /> Lưu
                        </Button>
                        <Button
                            variant="outline"
                            disabled={busy || !!edit}
                            onClick={() => window.print()}
                        >
                            <Printer size={16} aria-hidden="true" /> In
                        </Button>
                    </div>
                    {createPortal(
                        <div data-billing-print>
                            <InvoiceContent invoice={bill} printing />
                        </div>,
                        document.body,
                    )}
                </>
            )}
        </div>
    );
}
