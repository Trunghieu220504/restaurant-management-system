import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/app-providers";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
    title: "Quản lý nhà hàng",
    description: "Ứng dụng quản lý hoạt động nhà hàng",
};

export const viewport: Viewport = {
    viewportFit: "cover",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: ReactNode;
}>) {
    return (
        <html lang="vi">
            <body>
                <AppProviders>{children}</AppProviders>
            </body>
        </html>
    );
}
