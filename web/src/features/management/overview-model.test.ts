import { describe, expect, it } from "vitest";
import { revenueScale, revenueWeek, weekDates } from "./overview-model";

describe("overview revenue data", () => {
    it("builds a Monday to Sunday week across a year boundary", () => {
        expect(weekDates("2027-01-01")).toEqual([
            "2026-12-28",
            "2026-12-29",
            "2026-12-30",
            "2026-12-31",
            "2027-01-01",
            "2027-01-02",
            "2027-01-03",
        ]);
    });

    it("distinguishes missing data from a confirmed zero and merges live revenue", () => {
        const days = revenueWeek(
            "2026-12-13",
            [
                { date: "2026-12-07", netRevenue: 0 },
                { date: "2026-12-08", netRevenue: "120000" },
            ],
            { businessDate: "2026-12-13", netRevenue: "45000" },
        );
        expect(days[0]).toMatchObject({ revenue: 0, provisional: false });
        expect(days[2].revenue).toBeNull();
        expect(days[6]).toMatchObject({ revenue: 45000, provisional: true });
    });

    it("prefers the saved snapshot and does not add the live value twice", () => {
        expect(
            revenueWeek(
                "2026-12-13",
                [{ date: "2026-12-13", netRevenue: 100 }],
                { businessDate: "2026-12-13", netRevenue: 90 },
            )[6],
        ).toMatchObject({ revenue: 100, provisional: false });
    });

    it("keeps signed revenue and a finite scale for empty or zero data", () => {
        const days = revenueWeek(
            "2026-12-13",
            [
                { date: "2026-12-07", netRevenue: -50 },
                { date: "2026-12-08", netRevenue: 150 },
            ],
            null,
        );
        expect(revenueScale(days)).toEqual({
            high: 150,
            low: -50,
            range: 200,
            baseline: 75,
        });
        expect(revenueScale(revenueWeek("2026-12-13", [], null))).toMatchObject(
            { range: 1, baseline: 100 },
        );
    });
});
