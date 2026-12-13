"use client";
import { VietnamDateField } from "@/components/vietnam-date-field";
import { displayDate, isoDate } from "@/lib/vietnam-date";
import { localBusinessDate } from "@/features/sales-day/api";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { BarChart2 } from "lucide-react";
import type { components } from "@/lib/api/generated";
import { ReadState, useRead } from "@/features/management/api";
import s from "@/features/management/management.module.css";
import { ReportDetails } from "@/features/management/report-details";
type Report = components["schemas"]["BusinessReport"];
const ReportCharts = dynamic(
    () => import("@/features/management/report-charts"),
    {
        ssr: false,
        loading: () => (
            <div className={s.chartLoading} role="status">
                Đang tải biểu đồ…
            </div>
        ),
    },
);
const money = (n: number | string) => Number(n).toLocaleString("vi-VN") + " đ";
export default function Reports() {
    const today = localBusinessDate();
    const [from, setFrom] = useState(displayDate(today)),
        [to, setTo] = useState(displayDate(today)),
        [range, setRange] = useState([today, today]);
    const [start, end] = range;
    const [error, setError] = useState("");
    const result = useRead<Report>(
        start === end
            ? "/api/reporting/daily?date=" + start
            : "/api/reporting/range?from=" + start + "&to=" + end,
    );
    const r = result.data;
    return (
        <div className={s.page}>
            <header>
                <h1>Báo cáo kinh doanh</h1>
                <Link href="/more">Về mục Thêm</Link>
            </header>
            <form
                className={`${s.card} space-y-3`}
                aria-labelledby="report-range-title"
                onSubmit={(e) => {
                    e.preventDefault();
                    const first = isoDate(from),
                        last = isoDate(to);
                    if (!first || !last || last < first) {
                        setError("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
                        return;
                    }
                    setError("");
                    setRange([first, last]);
                    if (first === start && last === end) result.reload();
                }}
            >
                <h2 id="report-range-title">Kỳ báo cáo</h2>
                <div className={s.toolbar}>
                    <VietnamDateField
                        label="Từ ngày"
                        value={from}
                        onChange={setFrom}
                    />
                    <VietnamDateField
                        label="Đến ngày"
                        value={to}
                        onChange={setTo}
                        min={isoDate(from)}
                    />
                    <button type="submit">Xem báo cáo</button>
                </div>
                {error && <p role="alert">{error}</p>}
                <p className="text-sm text-muted-foreground">
                    Kỳ đang xem {displayDate(start)} đến {displayDate(end)}
                </p>
            </form>
            <ReadState {...result} />
            {r &&
                (r.days.length === 0 ? (
                    <section
                        className="space-y-4 py-12 text-center"
                        aria-label="Báo cáo chưa có dữ liệu"
                    >
                        <BarChart2
                            aria-hidden="true"
                            className="mx-auto size-9 text-muted-foreground"
                        />
                        <h2>Chưa có ngày đã chốt trong kỳ đã chọn.</h2>
                        <p className="text-sm text-muted-foreground">
                            Chỉ tổng hợp doanh thu sau khi ngày bán đã chốt.
                            Chưa có dữ liệu không có nghĩa là doanh thu bằng 0.
                        </p>
                        <Link href="/sales-day">Đến ngày bán</Link>
                    </section>
                ) : (
                    <>
                        <div className={s.cols}>
                            <section className={`${s.card} ${s.summaryCard}`}>
                                <h2>Doanh thu</h2>
                                <dl>
                                    <div>
                                        <dt>Doanh thu thuần</dt>
                                        <dd>{money(r.netRevenue)}</dd>
                                    </div>
                                    <div>
                                        <dt>Giá vốn</dt>
                                        <dd>{money(r.cost)}</dd>
                                    </div>
                                    <div>
                                        <dt>Lợi nhuận gộp</dt>
                                        <dd>{money(r.grossProfit)}</dd>
                                    </div>
                                </dl>
                            </section>
                            <section className={`${s.card} ${s.summaryCard}`}>
                                <h2>Dòng tiền</h2>
                                <dl>
                                    <div>
                                        <dt>Tiền đã thu</dt>
                                        <dd>
                                            {money(
                                                r.days.reduce(
                                                    (a, d) =>
                                                        a + Number(d.receipts),
                                                    0,
                                                ),
                                            )}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt>Tiền đã hoàn</dt>
                                        <dd>
                                            {money(
                                                r.days.reduce(
                                                    (a, d) =>
                                                        a + Number(d.refunds),
                                                    0,
                                                ),
                                            )}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt>Chi mua từ két</dt>
                                        <dd>{money(r.drawerPurchases)}</dd>
                                    </div>
                                </dl>
                            </section>
                        </div>
                        <ReportCharts report={r} />
                        <section className={s.card}>
                            <h2>Chi tiết theo ngày</h2>
                            <div className={s.scroll}>
                                <table>
                                    <thead>
                                        <tr>
                                            {[
                                                "Ngày",
                                                "Doanh thu thuần",
                                                "Đã thu",
                                                "Đã hoàn",
                                                "Chi mua từ két",
                                            ].map((h) => (
                                                <th key={h}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {r.days.map((d) => (
                                            <tr key={d.dayId}>
                                                <th scope="row">
                                                    {displayDate(d.date)}
                                                </th>
                                                {[
                                                    d.netRevenue,
                                                    d.receipts,
                                                    d.refunds,
                                                    d.drawerPurchases,
                                                ].map((v, i) => (
                                                    <td key={i}>{money(v)}</td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                        <ReportDetails report={r} />
                    </>
                ))}
        </div>
    );
}
