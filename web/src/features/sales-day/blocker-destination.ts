export function blockerDestination(
    code: string,
): { href: string; label: string } | null {
    switch (code) {
        case "salesday.open_orders":
            return { href: "/orders/view", label: "Xem đơn" };
        case "salesday.pending_batches":
            return { href: "/orders?tab=confirm", label: "Xác nhận đợt" };
        case "salesday.pending_fulfillment":
            return { href: "/orders?tab=serve", label: "Xem món" };
        case "salesday.open_sessions":
            return { href: "/tables", label: "Xem bàn" };
        case "salesday.pending_transfers":
            return { href: "/orders?tab=pay", label: "Đối soát thu tiền" };
        case "salesday.pending_refunds":
            return { href: "/orders?view=refunds", label: "Xem hoàn tiền" };
        case "salesday.draft_purchases":
        case "salesday.unapproved_counts":
        case "salesday.pending_adjustments":
        case "inventory.count.invalid_valuation":
            return { href: "/inventory", label: "Xem kho" };
        default:
            return null;
    }
}
