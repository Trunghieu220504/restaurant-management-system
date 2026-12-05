import type { components } from "@/lib/api/generated";
import { displayDate } from "@/lib/vietnam-date";
import s from "./management.module.css";

type Report = components["schemas"]["BusinessReport"];
const quantity = (value: number | string | null) =>
    value === null
        ? "—"
        : Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 8 });
const money = (value: number | string | null) =>
    value === null ? "—" : Number(value).toLocaleString("vi-VN") + " đ";

export function ReportDetails({ report }: { report: Report }) {
    const dates = new Map(
        report.days.map((day) => [day.dayId, displayDate(day.date)]),
    );
    const items = report.items ?? [];
    const stock = report.stock ?? [];
    return (
        <>
            <section className={s.card} aria-labelledby="sold-items-title">
                <h2 id="sold-items-title">Món đã bán</h2>
                {items.length ? (
                    <>
                        <p className="text-sm text-muted-foreground">
                            Thành tiền theo món trước miễn thu và điều chỉnh
                            nghĩa vụ thu.
                        </p>
                        <div
                            className={s.scroll}
                            role="region"
                            aria-label="Bảng món đã bán"
                            tabIndex={0}
                        >
                            <table>
                                <thead>
                                    <tr>
                                        <th scope="col">Món</th>
                                        <th scope="col">Số phần</th>
                                        <th scope="col">Thành tiền</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map((item) => (
                                        <tr key={item.name}>
                                            <th scope="row">{item.name}</th>
                                            <td>{quantity(item.portions)}</td>
                                            <td>{money(item.charges)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <th scope="row">Tổng</th>
                                        <td>
                                            {quantity(
                                                items.reduce(
                                                    (sum, item) =>
                                                        sum +
                                                        Number(item.portions),
                                                    0,
                                                ),
                                            )}
                                        </td>
                                        <td>
                                            {money(
                                                items.reduce(
                                                    (sum, item) =>
                                                        sum +
                                                        Number(item.charges),
                                                    0,
                                                ),
                                            )}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </>
                ) : (
                    <p>Chưa có món bán trong kỳ đã chọn.</p>
                )}
            </section>
            <section className={s.card} aria-labelledby="closing-stock-title">
                <h2 id="closing-stock-title">Tồn kho đã chốt</h2>
                {stock.length ? (
                    <div
                        className={s.scroll}
                        role="region"
                        aria-label="Bảng tồn kho đã chốt"
                        tabIndex={0}
                    >
                        <table>
                            <thead>
                                <tr>
                                    {[
                                        "Nguyên liệu",
                                        "Ngày",
                                        "Đơn vị",
                                        "Tồn đầu",
                                        "Tồn cuối",
                                        "Giá trị tồn cuối",
                                        "Tiêu hao",
                                        "Giá vốn",
                                    ].map((label) => (
                                        <th key={label} scope="col">
                                            {label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {stock.map((row) => (
                                    <tr
                                        key={row.dayId + ":" + row.ingredientId}
                                    >
                                        <th scope="row">
                                            {row.ingredientName ??
                                                "Nguyên liệu #" +
                                                    row.ingredientId}
                                        </th>
                                        <td>{dates.get(row.dayId) ?? "—"}</td>
                                        <td>
                                            {row.unitName ??
                                                (row.unitId === null
                                                    ? "—"
                                                    : "#" + row.unitId)}
                                        </td>
                                        <td>{quantity(row.openingQuantity)}</td>
                                        <td>{quantity(row.closingQuantity)}</td>
                                        <td>{money(row.closingValue)}</td>
                                        <td>{quantity(row.usage)}</td>
                                        <td>{money(row.cost)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <p>Chưa có dữ liệu tồn kho đã chốt trong kỳ đã chọn.</p>
                )}
            </section>
        </>
    );
}
