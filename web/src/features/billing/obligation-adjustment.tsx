import { useState } from "react";
import { Button } from "@/components/ui/button";
import { MoneyInput, money } from "@/components/ops/controls";
import { ValidatedTextarea } from "@/components/ui/validated-control";
import { useOperationCommand } from "@/features/operations/operation-request";
import type { components } from "@/lib/api/generated";
import { vietnamDateTime } from "@/lib/vietnam-date";

type Invoice = components["schemas"]["InvoiceView"];

export function ObligationAdjustment({
    invoice,
    activeDayId,
    canAdjust,
    busy,
    refresh,
}: {
    invoice: Invoice;
    activeDayId: string | null;
    canAdjust: boolean;
    busy: boolean;
    refresh: () => Promise<unknown>;
}) {
    const [direction, setDirection] = useState("decrease");
    const [amount, setAmount] = useState<number | null>(null);
    const [reason, setReason] = useState("");
    const [saved, setSaved] = useState(false);
    const command = useOperationCommand(async () => {
        setAmount(null);
        setReason("");
        setSaved(true);
        await refresh();
    }, refresh);
    const obligation = Number(invoice.obligation);
    const max = direction === "decrease" ? obligation : undefined;
    const canSubmit =
        !!activeDayId &&
        !busy &&
        !command.isPending &&
        amount !== null &&
        amount > 0 &&
        (max === undefined || amount <= max) &&
        !!reason.trim();
    return (
        <section
            aria-labelledby="refund-obligation"
            className="grid gap-3 border-t pt-4"
        >
            <h3 id="refund-obligation" className="font-semibold">
                Nghĩa vụ thu
            </h3>
            <dl className="grid gap-2 sm:grid-cols-3">
                <div>
                    <dt>Phải thu</dt>
                    <dd>{money(obligation)} VND</dd>
                </div>
                <div>
                    <dt>Thực thu ròng</dt>
                    <dd>{money(Number(invoice.netCollected))} VND</dd>
                </div>
                <div>
                    <dt>Còn phải thu</dt>
                    <dd>{money(Number(invoice.due))} VND</dd>
                </div>
            </dl>
            {canAdjust &&
                (activeDayId ? (
                    <form
                        className="grid max-w-md gap-2"
                        onSubmit={(event) => {
                            event.preventDefault();
                            if (!canSubmit || !activeDayId || amount === null)
                                return;
                            setSaved(false);
                            command.mutate({
                                path:
                                    "/api/billing/invoices/" +
                                    invoice.id +
                                    "/obligation-adjustments",
                                body: {
                                    businessDayId: activeDayId,
                                    amount:
                                        direction === "decrease"
                                            ? -amount
                                            : amount,
                                    reason: reason.trim(),
                                } satisfies components["schemas"]["ObligationChange"],
                            });
                        }}
                    >
                        <fieldset
                            className="grid gap-2"
                            disabled={busy || command.isPending}
                        >
                            <legend className="font-semibold">
                                Điều chỉnh nghĩa vụ thu
                            </legend>
                            <label className="grid gap-1">
                                Loại điều chỉnh
                                <select
                                    value={direction}
                                    onChange={(event) =>
                                        setDirection(event.target.value)
                                    }
                                >
                                    <option value="decrease">
                                        Giảm phải thu
                                    </option>
                                    <option value="increase">
                                        Tăng phải thu
                                    </option>
                                </select>
                            </label>
                            <label htmlFor="obligation-amount">
                                Số tiền điều chỉnh (VND)
                            </label>
                            <MoneyInput
                                id="obligation-amount"
                                min={1}
                                max={max}
                                value={amount}
                                onChange={setAmount}
                            />
                            <label className="grid gap-1">
                                Lý do điều chỉnh
                                <ValidatedTextarea
                                    className="rounded-md border p-2"
                                    required
                                    maxLength={1000}
                                    value={reason}
                                    onChange={(event) =>
                                        setReason(event.target.value)
                                    }
                                />
                            </label>
                            {amount !== null &&
                                amount > 0 &&
                                (max === undefined || amount <= max) && (
                                    <p>
                                        Phải thu sau điều chỉnh:{" "}
                                        {money(
                                            obligation +
                                                (direction === "decrease"
                                                    ? -amount
                                                    : amount),
                                        )}{" "}
                                        VND
                                    </p>
                                )}
                            <Button
                                type="submit"
                                className="min-h-11 justify-self-start"
                                disabled={!canSubmit}
                            >
                                Lưu điều chỉnh
                            </Button>
                        </fieldset>
                    </form>
                ) : (
                    <p>Cần mở ngày bán để lưu điều chỉnh nghĩa vụ thu.</p>
                ))}
            {command.error && <p role="alert">{command.error.message}</p>}
            {saved && <p role="status">Đã lưu điều chỉnh nghĩa vụ thu.</p>}
            {!!invoice.adjustments?.length && (
                <div>
                    <h4 className="font-semibold">Lịch sử điều chỉnh</h4>
                    <ul className="divide-y">
                        {invoice.adjustments.map((row) => (
                            <li key={row.id} className="py-2">
                                <strong>
                                    {Number(row.amount) > 0 ? "+" : ""}
                                    {money(Number(row.amount))} VND
                                </strong>
                                {" · "}
                                {row.reason}
                                <time
                                    className="block text-sm text-muted-foreground"
                                    dateTime={row.createdAt}
                                >
                                    {vietnamDateTime.format(
                                        new Date(row.createdAt),
                                    )}
                                </time>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}
