/**
 * Quyền cần có để thấy menu và mở từng khu vực của trang quản trị.
 *
 * Mã quyền lấy từ IdentityCatalog.cs (backend) và có trong `permissions` của
 * `/api/identity/me`. Chỉ cần có MỘT quyền trong danh sách là được vào.
 * Đường dẫn không có trong bảng (Thêm, Hồ sơ, Ngày bán...) thì mọi tài khoản
 * đã đăng nhập đều mở được. Ẩn menu chỉ là tiện lợi: backend vẫn kiểm quyền
 * ở từng API.
 */
export const routePermissions: Readonly<Record<string, readonly string[]>> = {
    "/availability": ["catalog.availability.manage"],
    "/bar": ["fulfillment.bar.process"],
    "/service": ["fulfillment.portions.serve"],
    "/exceptions": [
        "fulfillment.incidents.approve",
        "billing.waivers.approve",
        "billing.refunds.approve",
        "inventory.counts.approve",
    ],
    "/tables": ["seating.sessions.manage", "seating.catalog.manage"],
    "/orders": ["sales.orders.manage", "sales.batches.confirm"],
    "/menu": ["catalog.menu.manage", "catalog.availability.manage"],
    "/inventory": [
        "inventory.catalog.manage",
        "inventory.purchases.manage",
        "inventory.counts.enter",
        "inventory.counts.approve",
        "inventory.adjustments.approve",
    ],
    "/kitchen": ["fulfillment.kitchen.process", "fulfillment.bar.process"],
    "/reports": ["reporting.read"],
    "/staff": ["identity.accounts.manage", "identity.subordinates.manage"],
};

/**
 * Trang QR của khách là trang công khai; nút xem thử trong trang quản trị chỉ
 * hiện cho người mở phiên bàn (người đưa mã QR cho khách).
 */
export const guestQrPreviewPermissions: readonly string[] = [
    "seating.sessions.manage",
];

type Can = (permission: string) => boolean;

export function hasAnyPermission(
    required: readonly string[] | undefined,
    can: Can,
): boolean {
    return !required || required.some((permission) => can(permission));
}

export function requiredPermissions(
    href: string,
): readonly string[] | undefined {
    const path = href.split(/[?#]/, 1)[0] || "/";
    const route = Object.keys(routePermissions).find(
        (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    );
    return route ? routePermissions[route] : undefined;
}

export function canAccess(href: string, can: Can): boolean {
    return hasAnyPermission(requiredPermissions(href), can);
}

export function homeForPermissions(can: Can): string {
    if (can("salesday.manage") || can("reporting.read")) return "/";
    if (can("seating.sessions.manage")) return "/tables";
    if (canAccess("/orders", can)) return "/orders";
    if (can("fulfillment.kitchen.process")) return "/kitchen";
    if (can("fulfillment.bar.process")) return "/bar";
    if (can("fulfillment.portions.serve")) return "/service";
    if (canAccess("/menu", can)) return "/menu";
    if (canAccess("/inventory", can)) return "/inventory";
    if (canAccess("/staff", can)) return "/staff";
    return "/profile";
}

export function safeReturnPath(value: string | null, can: Can): string | null {
    if (
        !value ||
        !value.startsWith("/") ||
        value.startsWith("//") ||
        /[\\\x00-\x20]/.test(value)
    )
        return null;
    const url = new URL(value, "https://restaurant.invalid");
    if (
        url.origin !== "https://restaurant.invalid" ||
        url.pathname === "/login"
    )
        return null;
    const known =
        requiredPermissions(url.pathname) ||
        ["/", "/more", "/sales-day", "/profile", "/profile/password"].includes(
            url.pathname,
        );
    return known && canAccess(url.pathname, can)
        ? url.pathname + url.search + url.hash
        : null;
}
