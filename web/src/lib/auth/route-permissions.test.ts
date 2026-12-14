import { describe, expect, it } from "vitest";
import {
    canAccess,
    guestQrPreviewPermissions,
    hasAnyPermission,
    requiredPermissions,
    homeForPermissions,
    safeReturnPath,
} from "./route-permissions";

const granted =
    (...permissions: string[]) =>
    (permission: string) =>
        permissions.includes(permission);

describe("route permissions", () => {
    it("lands at the workspace permitted by the account", () => {
        expect(homeForPermissions(granted("salesday.manage"))).toBe("/");
        expect(homeForPermissions(granted("seating.sessions.manage"))).toBe(
            "/tables",
        );
        expect(homeForPermissions(granted("sales.orders.manage"))).toBe(
            "/orders",
        );
        expect(homeForPermissions(granted("fulfillment.kitchen.process"))).toBe(
            "/kitchen",
        );
        expect(homeForPermissions(granted("fulfillment.bar.process"))).toBe(
            "/bar",
        );
        expect(canAccess("/bar", granted("fulfillment.kitchen.process"))).toBe(
            false,
        );
        expect(canAccess("/service", granted("seating.sessions.manage"))).toBe(
            false,
        );
        expect(homeForPermissions(granted("fulfillment.portions.serve"))).toBe(
            "/service",
        );
        expect(homeForPermissions(granted())).toBe("/profile");
        expect(
            homeForPermissions(
                granted("identity.accounts.manage", "identity.roles.manage"),
            ),
        ).toBe("/staff");
        expect(canAccess("/reports", granted("identity.accounts.manage"))).toBe(
            false,
        );
    });
    it("accepts only known same-origin return routes permitted by the account", () => {
        const staff = granted("sales.orders.manage");
        expect(safeReturnPath("/orders?orderId=12#details", staff)).toBe(
            "/orders?orderId=12#details",
        );
        for (const path of [
            null,
            "https://outside.invalid/",
            "//outside.invalid",
            "//",
            "/\\outside.invalid",
            "/login",
            "/reports",
            "/api/identity/logout",
            "/unknown",
            "/orders\n",
        ])
            expect(safeReturnPath(path, staff)).toBeNull();
    });
    it("matches nested paths and ignores query strings", () => {
        expect(requiredPermissions("/orders/123")).toEqual([
            "sales.orders.manage",
            "sales.batches.confirm",
        ]);
        expect(requiredPermissions("/kitchen?station=bar")).toEqual([
            "fulfillment.kitchen.process",
            "fulfillment.bar.process",
        ]);
        expect(requiredPermissions("/ordersx")).toBeUndefined();
    });

    it("needs any one of the listed permissions", () => {
        expect(canAccess("/kitchen", granted("fulfillment.bar.process"))).toBe(
            true,
        );
        expect(canAccess("/kitchen", granted("sales.orders.manage"))).toBe(
            false,
        );
    });

    it("keeps routes without a rule open to every signed-in account", () => {
        const none = granted();
        expect(canAccess("/more", none)).toBe(true);
        expect(canAccess("/profile/password", none)).toBe(true);
        expect(canAccess("/sales-day", none)).toBe(true);
    });

    it("hides every protected module from an account without permissions", () => {
        const none = granted();
        for (const href of [
            "/tables",
            "/orders",
            "/menu",
            "/inventory",
            "/kitchen",
            "/reports",
            "/staff",
        ]) {
            expect(canAccess(href, none)).toBe(false);
        }
        expect(hasAnyPermission(guestQrPreviewPermissions, none)).toBe(false);
    });
});
