"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, QrCode, UtensilsCrossed } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    homeForPermissions,
    safeReturnPath,
} from "@/lib/auth/route-permissions";

export default function LoginPage() {
    const router = useRouter();
    const { login } = useAuth();
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [showRecovery, setShowRecovery] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (loading) return;
        setLoading(true);
        setError("");
        try {
            const account = await login(username.trim(), password);
            const can = (permission: string) =>
                account.permissions.includes(permission) &&
                (permission !== "reporting.read" ||
                    account.roles.includes("Manager"));
            const params = new URLSearchParams(window.location.search);
            router.replace(
                safeReturnPath(
                    params.get("returnUrl") ?? params.get("next"),
                    can,
                ) ?? homeForPermissions(can),
            );
        } catch {
            setError(
                "Đăng nhập thất bại. Kiểm tra tài khoản, mật khẩu hoặc thử lại sau.",
            );
        } finally {
            setLoading(false);
        }
    }
    return (
        <main className="login-page">
            <section className="login-brand" aria-label="Restaurant OS">
                <UtensilsCrossed aria-hidden="true" size={42} />
                <h2>Restaurant OS</h2>
                <p>Quản lý vận hành nhà hàng</p>
            </section>
            <div className="login-form w-full space-y-7">
                <header className="space-y-3 text-center">
                    <p className="flex items-center justify-center gap-2 font-semibold">
                        <UtensilsCrossed
                            aria-hidden="true"
                            className="size-8 rounded-md bg-primary p-1.5 text-white"
                        />
                        Restaurant OS
                    </p>
                    <h1 className="text-2xl font-semibold">Đăng nhập</h1>
                    <p className="text-sm text-muted-foreground">
                        Tài khoản nhân viên nhà hàng
                    </p>
                </header>
                <form
                    onSubmit={submit}
                    className="space-y-4"
                    aria-busy={loading}
                >
                    <div className="grid gap-2">
                        <label
                            htmlFor="username"
                            className="text-sm font-semibold"
                        >
                            Tài khoản
                        </label>
                        <Input
                            id="username"
                            className="text-base"
                            required
                            autoComplete="username"
                            maxLength={256}
                            value={username}
                            disabled={loading}
                            onChange={(event) =>
                                setUsername(event.target.value)
                            }
                        />
                    </div>
                    <div className="grid gap-2">
                        <label
                            htmlFor="password"
                            className="text-sm font-semibold"
                        >
                            Mật khẩu
                        </label>
                        <div className="relative">
                            <Input
                                id="password"
                                type={showPassword ? "text" : "password"}
                                required
                                autoComplete="current-password"
                                maxLength={1024}
                                value={password}
                                disabled={loading}
                                onChange={(event) =>
                                    setPassword(event.target.value)
                                }
                                className="pr-12 text-base"
                                aria-describedby={
                                    error ? "login-error" : undefined
                                }
                            />
                            <button
                                type="button"
                                className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground"
                                aria-label={
                                    showPassword
                                        ? "Ẩn mật khẩu"
                                        : "Hiện mật khẩu"
                                }
                                title={
                                    showPassword
                                        ? "Ẩn mật khẩu"
                                        : "Hiện mật khẩu"
                                }
                                aria-pressed={showPassword}
                                onClick={() =>
                                    setShowPassword((value) => !value)
                                }
                            >
                                {showPassword ? (
                                    <EyeOff aria-hidden="true" size={18} />
                                ) : (
                                    <Eye aria-hidden="true" size={18} />
                                )}
                            </button>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="block min-h-11 ml-auto text-sm text-primary underline underline-offset-4"
                        aria-expanded={showRecovery}
                        onClick={() => setShowRecovery((value) => !value)}
                    >
                        Quên mật khẩu?
                    </button>
                    {showRecovery && (
                        <p
                            role="status"
                            className="text-sm text-muted-foreground"
                        >
                            Liên hệ quản lý nhà hàng để được đặt lại mật khẩu
                            tài khoản.
                        </p>
                    )}
                    {error && (
                        <p
                            id="login-error"
                            role="alert"
                            className="text-sm text-danger"
                        >
                            {error}
                        </p>
                    )}
                    <Button className="w-full min-h-11" disabled={loading}>
                        {loading ? "Đang đăng nhập…" : "Đăng nhập"}
                    </Button>
                </form>
                <Link
                    href="/guest"
                    className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted-foreground"
                >
                    <QrCode aria-hidden="true" size={18} />
                    Thực đơn tại bàn
                </Link>
            </div>
        </main>
    );
}
