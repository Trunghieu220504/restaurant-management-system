import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/app-providers";
import "./globals.css";
import "./workspace.css";
import "./interface.css";
import "./role-workspaces.css";
import "./experience.css";

export const metadata: Metadata = {
    title: "Quản lý nhà hàng",
    description: "Ứng dụng quản lý hoạt động nhà hàng",
};

export const viewport: Viewport = {
    viewportFit: "cover",
    themeColor: "#ffffff",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: ReactNode;
}>) {
    return (
        <html lang="vi">
            <head>
                <link
                    rel="preload"
                    href="/fonts/InterVariable.woff2"
                    as="font"
                    type="font/woff2"
                    crossOrigin="anonymous"
                />
            </head>
            <body>
                <AppProviders>{children}</AppProviders>
            </body>
        </html>
    );
}
