"use client";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { readOperation } from "@/features/operations/operation-request";
import { Button } from "@/components/ui/button";

type Review = {
    code: string;
    transactionId: number;
    amount: number;
    reason: string;
    receivedAt: string;
};
const reasons: Record<string, string> = {
    underpaid: "Thiếu tiền",
    overpaid: "Thừa tiền",
    wrong_code: "Sai mã thanh toán",
    late: "Tiền đến sau khi đóng hoặc hủy",
    duplicate: "Trùng giao dịch",
};
export function SepayReviews() {
    const [open, setOpen] = useState(false);
    const result = useQuery({
        queryKey: ["sepay-reviews"],
        queryFn: ({ signal }) =>
            readOperation<Review[]>("/api/billing/sepay/reviews", signal),
        enabled: open,
    });
    return (
        <section
            className="workspace-panel grid gap-4"
            aria-labelledby="sepay-reviews-title"
        >
            <h2 id="sepay-reviews-title" className="font-semibold">
                Giao dịch SePay cần tra soát
            </h2>
            <Button
                variant="outline"
                className="justify-self-start"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                {open ? "Ẩn giao dịch" : "Xem giao dịch cần tra soát"}
            </Button>
            {open && (
                <div className="grid gap-3">
                    {result.isPending ? (
                        <p role="status">Đang tải…</p>
                    ) : result.isError ? (
                        <p role="alert">Không tải được giao dịch.</p>
                    ) : !result.data.length ? (
                        <p>Chưa có giao dịch cần tra soát.</p>
                    ) : (
                        <ul>
                            {result.data.map((r) => (
                                <li
                                    className="break-all border-b py-2"
                                    key={[
                                        r.code,
                                        r.transactionId,
                                        r.amount,
                                        r.reason,
                                    ].join(":")}
                                >
                                    {reasons[r.reason] ?? r.reason} ·{" "}
                                    {r.amount.toLocaleString("vi-VN")} VND ·
                                    Giao dịch {r.transactionId} · Mã {r.code}
                                </li>
                            ))}
                        </ul>
                    )}
                    <Button
                        variant="outline"
                        className="justify-self-start"
                        onClick={() => void result.refetch()}
                    >
                        Tải lại
                    </Button>
                </div>
            )}
        </section>
    );
}
