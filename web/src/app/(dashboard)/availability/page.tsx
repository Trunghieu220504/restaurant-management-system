"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { Forbidden } from "@/components/forbidden";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { AvailabilityWorkspace } from "@/features/catalog/availability-workspace";

export default function AvailabilityPage() {
    const { user } = useAuth();
    const { can } = usePermissions();
    if (!user || !can("catalog.availability.manage")) return <Forbidden />;
    return (
        <LiveQueryScope key={user.id}>
            <AvailabilityWorkspace />
        </LiveQueryScope>
    );
}
