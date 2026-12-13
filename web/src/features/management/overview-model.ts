import type { components } from "@/lib/api/generated";

type ReportDay = Pick<
    components["schemas"]["ReportDay"],
    "date" | "netRevenue"
>;
type LiveRevenue = Pick<
    components["schemas"]["CurrentDayKpis"],
    "businessDate" | "netRevenue"
>;

export type RevenueDay = {
    date: string;
    label: string;
    revenue: number | null;
    provisional: boolean;
};

export const currency = new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
});

export function weekDates(anchor: string): string[] {
    const date = new Date(anchor + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(date);
        day.setUTCDate(day.getUTCDate() + index);
        return day.toISOString().slice(0, 10);
    });
}

export function revenueWeek(
    anchor: string,
    snapshots: readonly ReportDay[],
    current: LiveRevenue | null,
): RevenueDay[] {
    const closed = new Map(
        snapshots.map((day) => [day.date, Number(day.netRevenue)]),
    );
    return weekDates(anchor).map((date, index) => {
        const saved = closed.get(date);
        const live =
            current?.businessDate === date ? Number(current.netRevenue) : null;
        return {
            date,
            label: index === 6 ? "CN" : `T${index + 2}`,
            revenue: saved ?? live,
            provisional: saved === undefined && live !== null,
        };
    });
}

export function revenueScale(days: readonly RevenueDay[]) {
    const values = days.flatMap((day) =>
        day.revenue === null ? [] : [day.revenue],
    );
    const high = Math.max(0, ...values);
    const low = Math.min(0, ...values);
    const range = high - low || 1;
    return {
        high,
        low,
        range,
        baseline: high === 0 && low === 0 ? 100 : (high / range) * 100,
    };
}
