import { describe, expect, it } from "vitest";
import { receiptComposition, reportSeries } from "./report-chart-data";

describe("report chart data", () => {
    it("sorts closed days without mutating the report, inventing missing days or losing negative profit", () => {
        const days = [
            { date: "2026-12-13", netRevenue: "200000", grossProfit: "-10000" },
            { date: "2026-12-11", netRevenue: 0, grossProfit: 0 },
        ];
        expect(reportSeries(days)).toEqual([
            { date: "2026-12-11", revenue: 0, profit: 0 },
            { date: "2026-12-13", revenue: 200000, profit: -10000 },
        ]);
        expect(days[0].date).toBe("2026-12-13");
    });

    it("calculates receipt shares from successful gross receipts rather than revenue or net collections", () => {
        const result = receiptComposition([
            {
                method: "TIEN_MAT",
                receipts: "300000",
                refunds: "100000",
                net: "200000",
            },
            {
                method: "CHUYEN_KHOAN",
                receipts: 100000,
                refunds: 0,
                net: 100000,
            },
        ]);
        expect(result.total).toBe(400000);
        expect(result.methods[0]).toMatchObject({
            name: "Tiền mặt",
            value: 300000,
            share: 0.75,
        });
    });

    it("does not create slices for zero receipts and preserves unknown method labels", () => {
        expect(
            receiptComposition([
                { method: "TIEN_MAT", receipts: 0, refunds: 0, net: 0 },
            ]),
        ).toEqual({ total: 0, methods: [] });
        expect(
            receiptComposition([
                { method: "OTHER", receipts: 10, refunds: 0, net: 10 },
            ]).methods[0].name,
        ).toBe("OTHER");
    });
});
