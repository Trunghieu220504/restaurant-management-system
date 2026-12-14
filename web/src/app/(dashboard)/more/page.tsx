"use client";
import Link from "next/link";
import { SepayReviews } from "@/features/billing/sepay-reviews";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import {
    ArrowUpRight,
    BarChart2,
    CalendarDays,
    ChefHat,
    ClipboardList,
    Users,
    UserRound,
    QrCode,
} from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import {
    canAccess,
    guestQrPreviewPermissions,
    hasAnyPermission,
} from "@/lib/auth/route-permissions";
const items = [
    {
        href: "/reports",
        label: "Báo cáo kinh doanh (KD)",
        description: "Doanh thu, giá vốn và dòng tiền theo ngày đã chốt.",
        icon: BarChart2,
    },
    {
        href: "/sales-day",
        label: "Ngày bán & Chốt ca",
        description:
            "Mở ngày bán, kiểm tra công việc còn lại và đối soát tiền.",
        icon: CalendarDays,
    },
    {
        href: "/staff",
        label: "Quản lý tài khoản nhân viên",
        description: "Tạo tài khoản và quản lý quyền của đội ngũ.",
        icon: Users,
    },
    {
        href: "/kitchen",
        label: "Màn hình Bếp & Bar KDS",
        description: "Theo dõi phiếu món và tiến độ chế biến theo trạm.",
        icon: ChefHat,
    },
    {
        href: "/profile",
        label: "Hồ sơ tài khoản",
        description: "Thông tin tài khoản, mật khẩu và đăng xuất.",
        icon: UserRound,
    },
];
export default function MorePage() {
    const { user } = useAuth();
    const { can } = usePermissions();
    return (
        <div className="redesign-page more-workspace">
            <header className="workspace-heading">
                <div>
                    <p className="workspace-kicker">KHÔNG GIAN LÀM VIỆC</p>
                    <h1>Thêm</h1>
                    <p>Các công cụ và thông tin dành cho {user?.userName}.</p>
                </div>
            </header>
            {user?.roles.includes("Manager") && (
                <LiveQueryScope key={user.id}>
                    <SepayReviews />
                </LiveQueryScope>
            )}
            <div className="tools-grid">
                {user?.roles.includes("Manager") && (
                    <Link className="tool-card" href="/billing-audit">
                        <span className="tool-icon">
                            <ClipboardList aria-hidden="true" size={24} />
                        </span>
                        <ArrowUpRight
                            aria-hidden="true"
                            className="tool-arrow"
                            size={20}
                        />
                        <h2>Nhật ký Billing</h2>
                    </Link>
                )}
                {items
                    .filter((item) => canAccess(item.href, can))
                    .map(({ href, label, description, icon: Icon }) => (
                        <Link className="tool-card" href={href} key={href}>
                            <span className="tool-icon">
                                <Icon size={24} />
                            </span>
                            <ArrowUpRight className="tool-arrow" size={20} />
                            <h2>{label}</h2>
                            <p>{description}</p>
                            <span className="tool-open">
                                Mở không gian làm việc{" "}
                                <ArrowUpRight size={15} />
                            </span>
                        </Link>
                    ))}
                {hasAnyPermission(guestQrPreviewPermissions, can) && (
                    <Link href="/guest?table=T04" className="tool-card">
                        <span className="tool-icon">
                            <QrCode size={24} />
                        </span>
                        <h2>Thực đơn tại bàn</h2>
                        <p>
                            Xem giao diện thực đơn dành cho khách gọi món qua
                            QR.
                        </p>
                        <span className="tool-open">
                            Xem thực đơn <ArrowUpRight size={15} />
                        </span>
                    </Link>
                )}
            </div>
        </div>
    );
}
