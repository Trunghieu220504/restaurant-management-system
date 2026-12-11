"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import {
    isWaitingForRefresh,
    subscribeToRefreshWait,
} from "@/lib/auth/auth-client";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth-provider";

export function AuthGuard({ children }: { children: ReactNode }) {
    const { isAuthenticated, isLoading } = useAuth();
    const router = useRouter();
    const waiting = useSyncExternalStore(
        subscribeToRefreshWait,
        isWaitingForRefresh,
        () => false,
    );

    useEffect(() => {
        if (!isLoading && !isAuthenticated) {
            router.replace("/login");
        }
    }, [isLoading, isAuthenticated, router]);

    // While restoring session on initial load, show clean loading skeleton to prevent screen flickering
    if (isLoading) {
        return (
            <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
                <div className="space-y-4 text-center max-w-sm w-full bg-white p-8 rounded-2xl shadow-sm border border-slate-100">
                    <div className="size-12 rounded-xl bg-red-500 text-white font-bold flex items-center justify-center text-xl mx-auto animate-pulse">
                        R
                    </div>
                    <div className="space-y-1">
                        <h3 className="font-bold text-slate-900 text-sm">
                            Đang khôi phục phiên đăng nhập...
                        </h3>
                        <p className="text-xs text-slate-500">
                            {waiting
                                ? "Máy chủ đang bận. Hệ thống sẽ tự kết nối lại."
                                : "Đang kiểm tra quyền truy cập."}
                        </p>
                    </div>
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div className="bg-red-500 h-full w-2/3 animate-[pulse_1s_infinite]"></div>
                    </div>
                </div>
            </div>
        );
    }

    if (!isAuthenticated) {
        return (
            <p role="status" className="p-6">
                Đang chuyển đến trang đăng nhập…{" "}
                <a className="underline" href="/login">
                    Đăng nhập
                </a>
            </p>
        );
    }

    return (
        <>
            <div inert={waiting} className="contents">
                {children}
            </div>
            {waiting && (
                <div
                    role="status"
                    className="fixed inset-0 z-50 grid place-items-center bg-black/30"
                >
                    <p className="rounded-lg bg-white p-4 text-slate-900">
                        Máy chủ đang bận. Hệ thống sẽ tự kết nối lại.
                    </p>
                </div>
            )}
        </>
    );
}
