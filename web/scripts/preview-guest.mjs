// Local UI review only. Uses the same in-memory fixture as Playwright, never the restaurant API.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { QrSession } from "../e2e-production/helpers/qr-session.ts";
import next from "next";

const hostname = "127.0.0.1";
const port = 3197;
const origin = "http://" + hostname + ":" + port;
const app = next({ dev: false, hostname, port });
await app.prepare();
const nextPage = app.getRequestHandler();
const session = new QrSession();
createServer(async (req, res) => {
    if (req.headers.host !== hostname + ":" + port) {
        res.writeHead(403).end();
        return;
    }
    const url = new URL(req.url, origin);
    const path = url.pathname;
    res.setHeader("Cache-Control", "no-store");
    try {
        if (path === "/") {
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.end(`<!doctype html><html lang="vi"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Kiểm tra QR local</title>
            <style>body{font:16px/1.55 system-ui;color:#173d36;margin:8vh auto;max-width:520px;padding:18px}a,button{display:block;background:#115e59;color:white;font:inherit;border:0;padding:12px 18px;border-radius:12px;margin:12px 0;text-decoration:none;cursor:pointer}button{background:#e6f3ef;color:#115e59}</style>
            <h1>Gọi món tại bàn 1</h1><p>Dữ liệu mô phỏng trên máy. Không gửi đơn thật hoặc thu tiền. Mở đường dẫn trong hai cửa sổ để thử giỏ chung.</p>
            <a target="_blank" href="/guest/T01#j=${session.active}">Mở trang khách · Phiên ${session.active === "first" ? "1" : "2"}</a>
            <form method="post" action="/review/serve"><button>Đánh dấu món đã phục vụ</button></form>
            ${session.active === "first" ? '<form method="post" action="/review/close"><button>Đóng phiên 1 và mở phiên 2</button></form>' : '<a target="_blank" href="/guest/T01#j=first">Thử quét lại QR cũ</a>'}
            <p>Trạng thái được lưu trong bộ nhớ cho đến khi tắt bản xem thử.</p></html>`);
            return;
        }
        if (path.startsWith("/review/")) {
            if (req.method !== "POST" || req.headers.origin !== origin) {
                res.writeHead(403).end();
                return;
            }
            if (path === "/review/close" && session.active === "first")
                session.reopen();
            if (path === "/review/serve")
                for (const b of session.orders) {
                    b.status = "DA_PHUC_VU";
                    for (const line of b.items) line.status = b.status;
                }
            res.writeHead(303, { Location: "/" }).end();
            return;
        }
        if (path.startsWith("/api/public/")) {
            let body = "";
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 65536) {
                    res.writeHead(413).end();
                    return;
                }
            }
            await session.handle({
                request: () => ({
                    url: () => url.href,
                    method: () => req.method,
                    headers: () => req.headers,
                    postDataJSON: () => JSON.parse(body),
                }),
                fulfill: async ({
                    status = 200,
                    json,
                    path: file,
                    headers,
                }) => {
                    if (file) {
                        res.writeHead(200, {
                            "Content-Type": "image/webp",
                        }).end(await readFile(file));
                        return;
                    }
                    if (json?.storeName) json.storeName = "Bếp Việt · Mô phỏng";
                    res.writeHead(status, {
                        "Content-Type": "application/json",
                        ...headers,
                    }).end(JSON.stringify(json));
                },
            });
            return;
        }
        if (
            path === "/guest/T01" ||
            path.startsWith("/_next/static/") ||
            path.startsWith("/images/demo-menu/")
        )
            return nextPage(req, res);
        res.writeHead(404).end();
    } catch {
        res.writeHead(400).end();
    }
}).listen(port, hostname, () => console.log("Guest QR preview " + origin));
