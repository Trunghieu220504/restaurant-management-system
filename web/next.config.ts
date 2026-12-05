import type { NextConfig } from "next";

const apiUrl = (process.env.API_URL || "http://localhost:5080").replace(
    /\/+$/,
    "",
);

const nextConfig: NextConfig = {
    allowedDevOrigins: ["127.0.0.1"],
    output: "standalone",
    async rewrites() {
        return [
            {
                source: "/api/:path*",
                destination: `${apiUrl}/api/:path*`,
            },
            // SignalR (kitchen/bar realtime) dùng đường dẫn tương đối /hubs/*. Trên staging, nginx
            // xử lý đường này; khi chạy `next dev` thì rewrite này chuyển cả negotiate lẫn WebSocket.
            {
                source: "/hubs/:path*",
                destination: `${apiUrl}/hubs/:path*`,
            },
        ];
    },
};

export default nextConfig;
