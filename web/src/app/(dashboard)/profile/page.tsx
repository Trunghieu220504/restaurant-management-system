"use client";
import Link from "next/link";
import {
    ArrowUpRight,
    ShieldCheck,
    KeyRound,
    LogOut,
    Mail,
    UserRound,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
const roleNames: Record<string, string> = {
    Manager: "Quản lý",
    Staff: "Phục vụ",
    Kitchen: "Bếp",
    Bar: "Bar",
    Admin: "Quản trị viên",
};
export default function ProfilePage() {
    const { user, logout } = useAuth();
    if (!user) return null;
    return (
        <div className="redesign-page profile-workspace">
            <header className="workspace-heading">
                <div>
                    <p className="workspace-kicker">TÀI KHOẢN</p>
                    <h1>Hồ sơ</h1>
                    <p>Thông tin đăng nhập và bảo mật tài khoản của bạn.</p>
                </div>
            </header>
            <div className="profile-layout">
                <section className="identity-card">
                    <div className="identity-avatar">
                        {user?.userName.slice(0, 2).toUpperCase()}
                    </div>
                    <h2>{user?.userName}</h2>
                    <p>
                        {user?.roles
                            .map((role) => roleNames[role] ?? role)
                            .join(" · ")}
                    </p>
                    <span className="identity-verified">
                        <ShieldCheck size={16} /> Đã đăng nhập
                    </span>
                </section>
                <section className="workspace-panel">
                    <div className="panel-heading">
                        <h2>Thông tin tài khoản</h2>
                        <UserRound size={20} />
                    </div>
                    <dl className="profile-fields">
                        <div>
                            <dt>Tài khoản</dt>
                            <dd>{user?.userName}</dd>
                        </div>
                        <div>
                            <dt>Email</dt>
                            <dd>{user?.email || "Chưa có email"}</dd>
                        </div>
                        <div>
                            <dt>Vai trò</dt>
                            <dd>
                                {user?.roles
                                    .map((role) => roleNames[role] ?? role)
                                    .join(", ")}
                            </dd>
                        </div>
                    </dl>
                    <p className="permission-note">
                        <Mail size={17} /> Liên hệ quản lý để cập nhật thông tin
                        hoặc quyền truy cập.
                    </p>
                </section>
                <section className="workspace-panel profile-security">
                    <div className="panel-heading">
                        <h2>Bảo mật</h2>
                        <ShieldCheck size={20} />
                    </div>
                    <Link className="settings-link" href="/profile/password">
                        <KeyRound size={22} />
                        <span>
                            <strong>Đổi mật khẩu</strong>
                            <small>Cập nhật mật khẩu đăng nhập của bạn</small>
                        </span>
                        <ArrowUpRight size={19} />
                    </Link>
                    <Button
                        variant="outline"
                        className="w-full"
                        onClick={() => void logout()}
                    >
                        <LogOut size={17} />
                        Đăng xuất
                    </Button>
                </section>
            </div>
        </div>
    );
}
