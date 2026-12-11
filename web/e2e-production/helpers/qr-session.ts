import { randomUUID } from "node:crypto";
import type { Page, Route } from "@playwright/test";
import type {
    Batch,
    Cart,
    Change,
    Line,
} from "../../src/features/guest/use-guest-orders";

// A test server shared by independent browser contexts. Never imported by the app.
export class QrSession {
    grants = new Map<string, string>();
    active = "first";
    cart: Cart = { revision: randomUUID(), items: [], total: 0 };
    orders: Batch[] = [];
    archived: Batch[] = [];
    menuReads = 0;
    attempts: string[] = [];
    sold = false;
    failure = "";
    writes = 0;
    reopen() {
        this.archived = this.orders;
        this.active = "second";
        this.cart = { revision: randomUUID(), items: [], total: 0 };
        this.orders = [];
    }
    async attach(page: Page) {
        await page.route("**/api/public/**", (route) => this.handle(route));
    }
    async handle(r: Route) {
        if (r.request().url().includes("/api/public/menu-images/")) {
            const file = r.request().url().includes("11111111")
                ? "tra-tac"
                : "nuoc-cam";
            return r.fulfill({
                path: "public/images/demo-menu/" + file + ".webp",
            });
        }
        const req = r.request(),
            path = new URL(req.url()).pathname.split("/").at(-1);
        const client = req.headers()["x-guest-client"];
        const json = (body: unknown, status = 200) =>
            r.fulfill({ status, json: body });
        const fail = (code: string, status = 400) => json({ code }, status);
        if (path === "menu") {
            this.menuReads++;
            return json({
                businessDayId: "day",
                groups: [
                    {
                        id: "drinks",
                        name: "Đồ uống",
                        items: ["Trà đào", "Nước cam", "Cà phê sữa"].map(
                            (name, i) => ({
                                id: "i" + i,
                                name,
                                imageObjectKey:
                                    i === 2
                                        ? null
                                        : "menu/" +
                                          String(i + 1).repeat(32) +
                                          "/" +
                                          "a".repeat(64) +
                                          ".webp",
                                variants: [
                                    {
                                        id: "v" + i,
                                        name: "Ly",
                                        price: 30000,
                                        soldOut: this.sold && i === 0,
                                    },
                                ],
                                optionGroups:
                                    i === 2
                                        ? [
                                              {
                                                  id: "g",
                                                  name: "Topping",
                                                  min: 1,
                                                  max: 1,
                                                  options: [
                                                      {
                                                          id: "o",
                                                          name: "Thạch",
                                                          extraPrice: 5000,
                                                      },
                                                  ],
                                              },
                                          ]
                                        : [],
                            }),
                        ),
                    },
                ],
            });
        }
        if (path === "exchange") {
            const { joinCode } = req.postDataJSON();
            if (joinCode === "bad") return fail("qr.code.invalid");
            if (joinCode !== this.active) return fail("qr.token.revoked", 401);
            this.grants.set(client, this.active);
            return r.fulfill({ status: 204 });
        }
        if (!client || this.grants.get(client) !== this.active)
            return fail("qr.token.revoked", 401);
        if (path === "session")
            return json({
                grantId: client,
                sessionId: this.active,
                tableName: "Bàn 1",
                storeName: "Bếp Việt",
                canSubmitOrders: true,
                expiresAt: new Date(Date.now() + 3600000).toISOString(),
            });
        if (path === "cart" && req.method() === "GET") return json(this.cart);
        if (path === "cart") {
            const x = req.postDataJSON() as Change & { revision: string };
            if (x.revision !== this.cart.revision)
                return fail("guest.cart.changed", 409);
            if (this.sold && x.menuItemId === "i0" && x.quantity)
                return fail("sales.batch.line_invalid");
            const items = this.cart.items.filter((i) => i.id !== x.id);
            const old = items.find(
                (i) => i.variantId === x.variantId && i.note === x.note,
            );
            const line: Line = {
                ...x,
                id: x.id ?? randomUUID(),
                name: ["Trà đào", "Nước cam", "Cà phê sữa"][
                    Number(x.menuItemId.slice(1))
                ],
                variant: "Ly",
                unitPrice: x.optionIds.length ? 35000 : 30000,
                options: x.optionIds.length ? ["Thạch"] : [],
            };
            if (!x.id && old)
                old.quantity = Number(old.quantity) + Number(x.quantity);
            else if (x.quantity) items.push(line);
            this.writes++;
            this.cart = {
                items,
                revision: randomUUID(),
                total: items.reduce(
                    (n, l) => n + Number(l.quantity) * Number(l.unitPrice),
                    0,
                ),
            };
            return json(this.cart);
        }
        if (path === "batches" && req.method() === "GET")
            return json(this.orders);
        if (path !== "batches") return fail("missing", 404);
        const key = req.headers()["idempotency-key"];
        this.attempts.push(key);
        if (this.failure === "offline") return r.abort("internetdisconnected");
        if (this.failure === "error") return fail("unavailable", 500);
        if (this.failure === "limited")
            return r.fulfill({ status: 429, headers: { "Retry-After": "1" } });
        if (this.sold) return fail("sales.batch.line_invalid");
        if (!key || req.postDataJSON().cartRevision !== this.cart.revision)
            return fail("guest.cart.changed", 409);
        const id = String(this.orders.length + 1);
        this.orders.unshift({
            id,
            orderCode: "DH-0123",
            number: Number(id),
            payment: null,
            createdAt: new Date().toISOString(),
            status: "CHO_XAC_NHAN",
            total: this.cart.total,
            items: this.cart.items.map((i) => ({
                ...i,
                status: "CHO_XAC_NHAN",
                total: Number(i.unitPrice) * Number(i.quantity),
            })),
        });
        this.cart = { revision: randomUUID(), items: [], total: 0 };
        if (this.failure === "lost") return r.abort("timedout");
        return json({ id, status: "CHO_XAC_NHAN" }, 201);
    }
}
