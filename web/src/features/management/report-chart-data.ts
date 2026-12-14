import type { components } from "@/lib/api/generated";

type Day = Pick<
    components["schemas"]["ReportDay"],
    "date" | "netRevenue" | "grossProfit"
>;
type Movement = components["schemas"]["CashMovement"];

export function reportSeries(days: readonly Day[]) {
    return [...days]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((day) => ({
            date: day.date,
            revenue: Number(day.netRevenue),
            profit: Number(day.grossProfit),
        }));
}

export function receiptComposition(methods: readonly Movement[]) {
    const labels: Record<string, string> = {
        TIEN_MAT: "Tiền mặt",
        CHUYEN_KHOAN: "Chuyển khoản",
    };
    const receipts = methods
        .map((method) => ({
            method: method.method,
            name: labels[method.method] ?? method.method,
            value: Number(method.receipts),
        }))
        .filter((method) => method.value > 0);
    const total = receipts.reduce((sum, method) => sum + method.value, 0);
    return {
        total,
        methods: receipts.map((method) => ({
            ...method,
            share: method.value / total,
        })),
    };
}
