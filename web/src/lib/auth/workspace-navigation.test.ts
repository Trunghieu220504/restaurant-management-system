import { describe, expect, it } from "vitest";
import { workspaceNavigation, workspaceRole } from "./workspace-navigation";
import { parseAppearance } from "@/components/workspace-appearance";
const granted =
    (...permissions: string[]) =>
    (permission: string) =>
        permissions.includes(permission);

describe("four role workspaces", () => {
    it("labels account administrators separately without adding restaurant access", () => {
        const admin = granted(
            "identity.accounts.manage",
            "identity.roles.manage",
        );
        expect(workspaceRole(["Admin"], admin)).toBe("admin");
        expect(
            workspaceNavigation("admin", admin).links.map((link) => link.href),
        ).toEqual(["/staff", "/more"]);
    });
    it("keeps kitchen and bar navigation tied to their actual station permissions", () => {
        const bar = granted(
            "fulfillment.bar.process",
            "catalog.availability.manage",
            "inventory.counts.enter",
        );
        expect(workspaceRole(["Bar"], bar)).toBe("bar");
        const navigation = workspaceNavigation("bar", bar);
        expect(navigation.links.map((link) => link.href)).toEqual([
            "/bar",
            "/availability",
            "/inventory",
            "/more",
        ]);
        expect(navigation.mobile.length).toBeLessThanOrEqual(5);
        expect(
            workspaceNavigation(
                "kitchen",
                granted("fulfillment.kitchen.process"),
            ).links.some((link) => link.href === "/bar"),
        ).toBe(false);
    });
    it("does not expose manager tasks or financial reporting to service staff", () => {
        const staff = granted(
            "seating.sessions.manage",
            "sales.orders.manage",
            "fulfillment.portions.serve",
        );
        expect(
            workspaceNavigation("staff", staff).links.map((link) => link.href),
        ).toEqual(["/tables", "/orders", "/service", "/more"]);
        expect(
            workspaceRole(["Manager"], granted("fulfillment.kitchen.process")),
        ).toBe("manager");
    });
    it("uses light with motion by default and safely restores saved preferences", () => {
        expect(parseAppearance("broken")).toEqual({
            theme: "light",
            motion: true,
        });
        expect(parseAppearance('{"theme":"dark","motion":false}')).toEqual({
            theme: "dark",
            motion: false,
        });
        expect(parseAppearance('{"theme":"invalid"}')).toEqual({
            theme: "light",
            motion: true,
        });
    });
});
