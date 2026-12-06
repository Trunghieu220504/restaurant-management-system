import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth/auth-guard";
import { IncidentDecisionNotifications } from "@/features/kitchen/incident-decision-notifications";

export default function DashboardLayout({ children }: { children: ReactNode }) {
    return (
        <AuthGuard>
            <IncidentDecisionNotifications />
            <AppShell>{children}</AppShell>
        </AuthGuard>
    );
}
