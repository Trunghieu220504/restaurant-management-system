import { canAccess } from "./route-permissions";

type Can = (permission: string) => boolean;
export type WorkspaceRole = "manager" | "staff" | "kitchen" | "bar" | "admin";
export type WorkspaceLink = {
    label: string;
    href: string;
    icon:
        | "overview"
        | "day"
        | "tables"
        | "orders"
        | "menu"
        | "inventory"
        | "exceptions"
        | "reports"
        | "accounts"
        | "kitchen"
        | "bar"
        | "service"
        | "more";
};

export function workspaceRole(
    roles: readonly string[],
    can: Can,
): WorkspaceRole {
    if (
        roles.includes("Manager") ||
        can("salesday.manage") ||
        can("reporting.read")
    )
        return "manager";
    if (roles.includes("Admin") || can("identity.accounts.manage"))
        return "admin";
    if (can("fulfillment.kitchen.process")) return "kitchen";
    if (can("fulfillment.bar.process")) return "bar";
    return "staff";
}
export const workspaceNames: Record<WorkspaceRole, string> = {
    admin: "Quản trị viên",
    manager: "Quản lý",
    staff: "Nhân viên",
    kitchen: "Trạm bếp",
    bar: "Trạm Bar",
};
export const workspaceDescriptions: Record<WorkspaceRole, string> = {
    admin: "Tài khoản và phân quyền",
    manager: "Điều hành nhà hàng",
    staff: "Không gian phục vụ",
    kitchen: "Chế biến món ăn",
    bar: "Pha chế đồ uống",
};

export function workspaceNavigation(role: WorkspaceRole, can: Can) {
    const links: WorkspaceLink[] = [];
    const add = (
        label: string,
        href: string,
        icon: WorkspaceLink["icon"],
        allowed = canAccess(href, can),
    ) => {
        if (allowed) links.push({ label, href, icon });
    };
    if (role === "manager" || role === "admin") {
        add(
            "Tổng quan",
            "/",
            "overview",
            can("salesday.manage") || can("reporting.read"),
        );
        add("Ngày bán", "/sales-day", "day", can("salesday.manage"));
    }
    if (role === "kitchen" || role === "bar") {
        add(
            role === "bar" ? "Phiếu chế biến" : "Trạm Bar",
            "/bar",
            "bar",
            can("fulfillment.bar.process"),
        );
        add(
            role === "kitchen" ? "Phiếu chế biến" : "Trạm bếp",
            "/kitchen",
            "kitchen",
            can("fulfillment.kitchen.process"),
        );
    }
    add("Bàn", "/tables", "tables");
    add("Đơn hàng", "/orders", "orders");
    add("Chờ giao", "/service", "service", can("fulfillment.portions.serve"));
    if (role === "kitchen" || role === "bar")
        add("Hết món", "/availability", "menu");
    else add("Thực đơn", "/menu", "menu");
    add(role === "manager" ? "Kho" : "Kiểm kê", "/inventory", "inventory");
    if (role === "manager" || role === "admin") {
        add("Duyệt ngoại lệ", "/exceptions", "exceptions");
        add("Báo cáo", "/reports", "reports");
        add("Tài khoản", "/staff", "accounts");
    }
    if (role !== "kitchen" && role !== "bar") {
        add(
            "Trạm bếp",
            "/kitchen",
            "kitchen",
            can("fulfillment.kitchen.process"),
        );
        add("Trạm Bar", "/bar", "bar", can("fulfillment.bar.process"));
    }
    add("Thêm", "/more", "more");
    const primary =
        role === "admin"
            ? ["/staff", "/more"]
            : role === "manager"
              ? ["/", "/tables", "/orders", "/reports", "/more"]
              : role === "staff"
                ? ["/tables", "/orders", "/service", "/menu", "/more"]
                : [
                      role === "kitchen" ? "/kitchen" : "/bar",
                      "/availability",
                      "/inventory",
                      "/more",
                  ];
    return {
        links,
        mobile: primary.flatMap((href) =>
            links.filter((link) => link.href === href),
        ),
    };
}
