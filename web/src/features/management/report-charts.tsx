"use client";

import { useWorkspaceMotion } from "@/components/workspace-appearance";
import {
    Bar,
    CartesianGrid,
    Cell,
    ComposedChart,
    Line,
    Pie,
    PieChart,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import type { components } from "@/lib/api/generated";
import { displayDate } from "@/lib/vietnam-date";
import { currency } from "./overview-model";
import { receiptComposition, reportSeries } from "./report-chart-data";
import s from "./report-charts.module.css";

type Report = components["schemas"]["BusinessReport"];
const colors = ["#91e6b0", "#f1c77b", "#a6cfe4", "#e6aaa6"];
const percent = new Intl.NumberFormat("vi-VN", {
    style: "percent",
    maximumFractionDigits: 1,
});
const compact = new Intl.NumberFormat("vi-VN", {
    notation: "compact",
    maximumFractionDigits: 1,
});
const shortDate = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
});
const tooltipStyle = {
    backgroundColor: "#ffffff",
    border: "1px solid #d4e4d9",
    borderRadius: 6,
    color: "#1c3327",
    fontSize: 12,
};

export default function ReportCharts({ report }: { report: Report }) {
    const reducedMotion = !useWorkspaceMotion();
    const days = reportSeries(report.days);
    const composition = receiptComposition(report.methods);
    return (
        <div className={s.charts}>
            <section className={s.panel} aria-labelledby="report-trend-title">
                <header className={s.heading}>
                    <div>
                        <h2 id="report-trend-title">Doanh thu và lợi nhuận</h2>
                        <p>Số liệu các ngày đã chốt</p>
                    </div>
                    <span>VND</span>
                </header>
                <div className={s.legend}>
                    <span>
                        <i className={s.barKey} />
                        Doanh thu thuần
                    </span>
                    <span>
                        <i className={s.lineKey} />
                        Lợi nhuận gộp
                    </span>
                </div>
                <div className={s.trend}>
                    <ResponsiveContainer
                        width="100%"
                        height="100%"
                        minWidth={0}
                    >
                        <ComposedChart
                            data={days}
                            accessibilityLayer
                            margin={{ top: 16, right: 10, bottom: 8, left: 0 }}
                            aria-label="Biểu đồ doanh thu thuần và lợi nhuận gộp theo ngày"
                        >
                            <CartesianGrid
                                stroke="#ffffff20"
                                strokeDasharray="3 5"
                                vertical={false}
                            />
                            <XAxis
                                dataKey="date"
                                tickFormatter={(date: string) =>
                                    shortDate.format(
                                        new Date(date + "T12:00:00Z"),
                                    )
                                }
                                stroke="#b9d7c6"
                                tickLine={false}
                                axisLine={false}
                                minTickGap={24}
                                tick={{ fontSize: 11 }}
                            />
                            <YAxis
                                width={53}
                                tickFormatter={(value: number) =>
                                    compact.format(value)
                                }
                                stroke="#b9d7c6"
                                tickLine={false}
                                axisLine={false}
                                tick={{ fontSize: 11 }}
                            />
                            <ReferenceLine y={0} stroke="#ffffff40" />
                            <Tooltip
                                cursor={{ fill: "#ffffff09" }}
                                contentStyle={tooltipStyle}
                                itemStyle={{ color: "#1c3327" }}
                                labelStyle={{
                                    color: "#1c3327",
                                    fontWeight: 650,
                                }}
                                labelFormatter={(label) =>
                                    displayDate(String(label))
                                }
                                formatter={(value) =>
                                    currency.format(Number(value))
                                }
                            />
                            <Bar
                                name="Doanh thu thuần"
                                dataKey="revenue"
                                fill="#91e6b0"
                                radius={[4, 4, 0, 0]}
                                maxBarSize={42}
                                isAnimationActive={!reducedMotion}
                                animationDuration={450}
                            />
                            <Line
                                name="Lợi nhuận gộp"
                                dataKey="profit"
                                stroke="#f1c77b"
                                strokeWidth={2}
                                strokeDasharray="5 3"
                                dot={{ r: 3, fill: "#f1c77b" }}
                                activeDot={{ r: 5 }}
                                connectNulls={false}
                                isAnimationActive={!reducedMotion}
                                animationDuration={450}
                            />
                        </ComposedChart>
                    </ResponsiveContainer>
                </div>
                <div className="sr-only">
                    <table>
                        <caption>Doanh thu và lợi nhuận theo ngày</caption>
                        <thead>
                            <tr>
                                <th scope="col">Ngày</th>
                                <th scope="col">Doanh thu thuần</th>
                                <th scope="col">Lợi nhuận gộp</th>
                            </tr>
                        </thead>
                        <tbody>
                            {days.map((day) => (
                                <tr key={day.date}>
                                    <th scope="row">{displayDate(day.date)}</th>
                                    <td>{currency.format(day.revenue)}</td>
                                    <td>{currency.format(day.profit)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </section>
            <section className={s.panel} aria-labelledby="report-methods-title">
                <header className={s.heading}>
                    <div>
                        <h2 id="report-methods-title">Cơ cấu tiền thu</h2>
                        <p>Theo phương thức thanh toán</p>
                    </div>
                </header>
                {composition.total > 0 ? (
                    <>
                        <div className={s.donut}>
                            <ResponsiveContainer
                                width="100%"
                                height="100%"
                                minWidth={0}
                            >
                                <PieChart
                                    accessibilityLayer
                                    aria-label="Biểu đồ cơ cấu tiền thu theo phương thức thanh toán"
                                >
                                    <Pie
                                        data={composition.methods}
                                        dataKey="value"
                                        nameKey="name"
                                        innerRadius="65%"
                                        outerRadius="88%"
                                        stroke="#153f32"
                                        strokeWidth={3}
                                        paddingAngle={
                                            composition.methods.length > 1
                                                ? 3
                                                : 0
                                        }
                                        isAnimationActive={!reducedMotion}
                                        animationDuration={450}
                                    >
                                        {composition.methods.map(
                                            (method, index) => (
                                                <Cell
                                                    key={method.method}
                                                    fill={
                                                        colors[
                                                            index %
                                                                colors.length
                                                        ]
                                                    }
                                                />
                                            ),
                                        )}
                                    </Pie>
                                    <Tooltip
                                        contentStyle={tooltipStyle}
                                        itemStyle={{ color: "#1c3327" }}
                                        formatter={(value) =>
                                            currency.format(Number(value))
                                        }
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                            <div className={s.donutTotal}>
                                <span>Tổng đã thu</span>
                                <strong>
                                    {currency.format(composition.total)}
                                </strong>
                            </div>
                        </div>
                        <dl className={s.methods}>
                            {composition.methods.map((method, index) => (
                                <div key={method.method}>
                                    <dt>
                                        <i
                                            style={{
                                                background:
                                                    colors[
                                                        index % colors.length
                                                    ],
                                            }}
                                        />
                                        {method.name}
                                    </dt>
                                    <dd>
                                        <strong>
                                            {currency.format(method.value)}
                                        </strong>
                                        <span>
                                            {percent.format(method.share)}
                                        </span>
                                    </dd>
                                </div>
                            ))}
                        </dl>
                        <p className={s.note}>
                            Tiền thu thành công, chưa trừ hoàn tiền.
                        </p>
                    </>
                ) : (
                    <p className={s.empty}>
                        Chưa có khoản thu thành công trong kỳ này.
                    </p>
                )}
            </section>
        </div>
    );
}
