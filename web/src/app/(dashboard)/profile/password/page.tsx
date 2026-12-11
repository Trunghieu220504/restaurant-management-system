"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ChangePasswordForm } from "@/features/auth/change-password-form";

export default function ChangePasswordPage() {
    return (
        <div className="redesign-page max-w-lg">
            <header className="flex items-center gap-3">
                <Link
                    href="/profile"
                    className="grid size-11 shrink-0 place-items-center rounded-md border bg-card hover:bg-muted"
                    aria-label="Quay lại hồ sơ"
                >
                    <ArrowLeft className="w-5 h-5 text-gray-700" />
                </Link>
                <h1 className="text-lg font-semibold text-gray-800 md:text-2xl">
                    Đổi mật khẩu
                </h1>
            </header>

            <div className="workspace-panel">
                <ChangePasswordForm />
            </div>
        </div>
    );
}
