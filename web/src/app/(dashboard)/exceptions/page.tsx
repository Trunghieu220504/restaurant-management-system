"use client";

import Link from "next/link";
import { ClipboardCheck, ReceiptText, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Forbidden } from "@/components/forbidden";
import { IncidentPanel } from "@/features/kitchen/incident-panel";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { canAccess } from "@/lib/auth/route-permissions";

export default function ExceptionsPage() {
    const { user } = useAuth();
    const { can } = usePermissions();
    if (!user?.roles.includes("Manager")) return <Forbidden />;
    return (
        <div className="redesign-page">
            <header className="workspace-heading">
                <div>
                    <p className="role-label">Điều hành nhà hàng</p>
                    <h1>Duyệt ngoại lệ</h1>
                    <p>Đối chiếu yêu cầu và xử lý theo quyền được cấp.</p>
                </div>
                <ShieldCheck aria-hidden="true" size={27} />
            </header>
            <nav
                className="exception-shortcuts"
                aria-label="Công việc cần duyệt"
            >
                {can("inventory.counts.approve") && (
                    <Link href="/inventory">
                        <ClipboardCheck aria-hidden="true" />
                        Duyệt kiểm kê
                    </Link>
                )}
                {can("billing.waivers.approve") &&
                    canAccess("/orders", can) && (
                        <Link href="/orders?view=work">
                            <ReceiptText aria-hidden="true" />
                            Đối soát và miễn thu
                        </Link>
                    )}
                {can("billing.refunds.approve") &&
                    canAccess("/orders", can) && (
                        <Link href="/orders?view=refunds">
                            <ReceiptText aria-hidden="true" />
                            Duyệt hoàn tiền
                        </Link>
                    )}
            </nav>
            {can("fulfillment.incidents.approve") && (
                <LiveQueryScope key={user.id}>
                    <IncidentPanel />
                </LiveQueryScope>
            )}
        </div>
    );
}
