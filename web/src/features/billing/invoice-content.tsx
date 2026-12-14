"use client";

import { money } from "@/components/ops/controls";
import { vietnamDateTime } from "@/lib/vietnam-date";
import type { BillingInvoice } from "./api";

type Row = { description: string; price: number; quantity: number };

function invoiceRows(invoice: BillingInvoice) {
    const rows = new Map<string, Row>();
    for (const line of invoice.lines ?? []) {
        const key = JSON.stringify([line.description, line.amount]);
        const previous = rows.get(key);
        if (previous) previous.quantity++;
        else
            rows.set(key, {
                description: line.description,
                price: Number(line.amount),
                quantity: 1,
            });
    }
    return [...rows.values()];
}

function invoiceTotals(invoice: BillingInvoice) {
    return [
        [
            "Tổng tiền hàng",
            invoice.lines?.reduce(
                (total, line) => total + Number(line.amount),
                0,
            ) ?? Number(invoice.obligation),
        ],
        ["Giảm giá hóa đơn", Number(invoice.discount?.amount ?? 0)],
        ["Khách cần trả", Number(invoice.obligation)],
        ["Khách đã trả", Number(invoice.netCollected)],
        ["Còn phải thu", Number(invoice.due)],
    ] as const;
}

function invoiceHeading(invoice: BillingInvoice) {
    const createdAt = invoice.createdAt;
    const issued = createdAt
        ? new Date(
              /(?:Z|[+-]\d{2}:\d{2})$/i.test(createdAt)
                  ? createdAt
                  : createdAt + "Z",
          )
        : null;
    return [
        ["Mã hóa đơn", invoice.number || String(invoice.id)],
        ["Bàn", invoice.display?.tableLabel ?? "—"],
        ["Người lập hóa đơn", invoice.display?.createdByName ?? "—"],
        ["Người thu gần nhất", invoice.display?.collectedByName ?? "—"],
        [
            "Thời gian lập",
            issued && Number.isFinite(issued.valueOf())
                ? vietnamDateTime.format(issued)
                : "—",
        ],
    ] as const;
}

export function invoiceText(invoice: BillingInvoice) {
    return [
        ...invoiceHeading(invoice).map(
            ([label, value]) => `${label} · ${value}`,
        ),
        ...invoiceRows(invoice).map(
            (row) =>
                `${row.quantity} × ${row.description} · ${money(row.quantity * row.price)} VND`,
        ),
        ...invoiceTotals(invoice).map(
            ([label, amount]) => `${label} · ${money(amount)} VND`,
        ),
        ...(invoice.voided ? ["Đã hủy hóa đơn"] : []),
    ].join("\n");
}

export function invoiceCsv(invoice: BillingInvoice) {
    function cell(value: string | number) {
        if (typeof value === "number") return String(value);
        const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
        return '"' + safe.replaceAll('"', '""') + '"';
    }
    return [
        ...invoiceHeading(invoice),
        ...(invoice.voided ? [["Trạng thái", "Đã hủy hóa đơn"]] : []),
        ["Món", "Số lượng", "Đơn giá (VND)", "Thành tiền (VND)"],
        ...invoiceRows(invoice).map((row) => [
            row.description,
            row.quantity,
            row.price,
            row.quantity * row.price,
        ]),
        ...invoiceTotals(invoice),
    ]
        .map((row) => row.map(cell).join(","))
        .join("\r\n");
}

export function InvoiceContent({
    invoice,
    lines = true,
    printing = false,
}: {
    invoice: BillingInvoice;
    lines?: boolean;
    printing?: boolean;
}) {
    return (
        <article className="min-w-0 space-y-4 rounded-lg border bg-card p-4 print:border-0 print:p-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Hóa đơn {invoice.number}</h2>
                {invoice.voided && (
                    <strong className="text-red-700">Đã hủy</strong>
                )}
            </div>
            <dl className="grid gap-3 sm:grid-cols-2">
                {invoiceHeading(invoice)
                    .slice(1)
                    .map(([label, value]) => (
                        <div key={label}>
                            <dt className="text-sm text-muted-foreground">
                                {label}
                            </dt>
                            <dd className="break-words font-medium">{value}</dd>
                        </div>
                    ))}
            </dl>
            {lines && (
                <div
                    className="overflow-x-auto rounded-md border print:border-0"
                    role="region"
                    aria-label="Các món trong hóa đơn"
                    tabIndex={0}
                >
                    <table className="w-full text-left text-sm">
                        <thead className="bg-muted print:bg-transparent">
                            <tr className="border-b text-muted-foreground">
                                <th scope="col" className="p-2">
                                    Món
                                </th>
                                <th scope="col" className="p-2 text-right">
                                    SL
                                </th>
                                <th scope="col" className="p-2 text-right">
                                    Đơn giá
                                </th>
                                <th scope="col" className="p-2 text-right">
                                    Thành tiền
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {invoiceRows(invoice).map((row) => (
                                <tr
                                    key={JSON.stringify([
                                        row.description,
                                        row.price,
                                    ])}
                                    className="border-b print:break-inside-avoid"
                                >
                                    <td className="break-words p-2 font-medium">
                                        {row.description}
                                    </td>
                                    <td className="p-2 text-right">
                                        {row.quantity}
                                    </td>
                                    <td className="p-2 text-right tabular-nums">
                                        {money(row.price)}
                                    </td>
                                    <td className="p-2 text-right tabular-nums">
                                        {money(row.quantity * row.price)} VND
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <dl
                aria-label="Tổng tiền hóa đơn"
                className="ml-auto grid max-w-sm gap-2 rounded-md bg-muted p-3 print:bg-transparent print:p-0"
            >
                {invoiceTotals(invoice).map(([label, amount]) => (
                    <div key={label} className="flex justify-between gap-3">
                        <dt>{label}</dt>
                        <dd
                            className="text-right font-semibold tabular-nums"
                            data-testid={
                                !printing && label === "Còn phải thu"
                                    ? "invoice-due"
                                    : undefined
                            }
                        >
                            {money(amount)} VND
                        </dd>
                    </div>
                ))}
            </dl>
        </article>
    );
}
