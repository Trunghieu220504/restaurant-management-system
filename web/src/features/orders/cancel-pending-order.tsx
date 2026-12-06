"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
    AlertDialog,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { salesRequest } from "./live-api";

export function CancelPendingOrder({
    orderId,
    code,
    onCancelled,
}: {
    orderId: string;
    code: string;
    onCancelled: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);

    async function cancel() {
        if (lock.current || !reason.trim()) return;
        lock.current = true;
        setBusy(true);
        setError("");
        try {
            await salesRequest(`/api/sales/orders/${orderId}/cancel`, {
                reason: reason.trim(),
            });
            setOpen(false);
            onCancelled();
            toast.success(`Đã hủy đơn ${code}`);
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : "Không hủy được đơn.",
            );
        } finally {
            setBusy(false);
            lock.current = false;
        }
    }

    return (
        <AlertDialog
            open={open}
            onOpenChange={(next) => {
                if (!lock.current) {
                    setOpen(next);
                    if (next) {
                        setReason("");
                        setError("");
                    }
                }
            }}
        >
            <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-destructive">
                    Hủy đơn
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogTitle>Hủy đơn {code}?</AlertDialogTitle>
                <AlertDialogDescription>
                    Các đợt món đang chờ xác nhận sẽ được rút. Lý do hủy được
                    ghi vào nhật ký đơn.
                </AlertDialogDescription>
                <form
                    className="grid gap-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void cancel();
                    }}
                >
                    <label className="grid gap-1.5 text-sm">
                        Lý do hủy
                        <input
                            className="min-h-11 rounded-md border bg-background px-3"
                            required
                            maxLength={400}
                            value={reason}
                            disabled={busy}
                            onChange={(event) => setReason(event.target.value)}
                        />
                    </label>
                    {error && (
                        <p role="alert" className="text-sm text-destructive">
                            {error}
                        </p>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={busy}>
                            Quay lại
                        </AlertDialogCancel>
                        <Button
                            type="submit"
                            variant="destructive"
                            disabled={busy || !reason.trim()}
                        >
                            {busy ? "Đang hủy…" : "Xác nhận hủy"}
                        </Button>
                    </AlertDialogFooter>
                </form>
            </AlertDialogContent>
        </AlertDialog>
    );
}
