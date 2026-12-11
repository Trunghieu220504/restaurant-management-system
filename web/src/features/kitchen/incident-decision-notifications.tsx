"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/auth/auth-provider";
import type { OperationsTransport } from "@/lib/realtime/operations";
import {
    createSignalRTransport,
    operationsAccessToken,
} from "@/lib/realtime/signalr";
import { incidentDecisions, type IncidentDecision } from "./incident-decisions";

type DecisionNotice = {
    incidentId: number;
    ticketId: number;
    decision: Exclude<IncidentDecision, "reject"> | null;
    reason: string;
    remakeTicketId: number | null;
};

export function IncidentDecisionNotifications() {
    const { user } = useAuth();
    const userId = user?.roles.some((role) =>
        ["Staff", "Manager", "Kitchen", "Bar"].includes(role),
    )
        ? user.id
        : null;
    useEffect(() => {
        if (!userId) return;
        let active = true;
        let retry: ReturnType<typeof setTimeout> | undefined;
        let transport: OperationsTransport<DecisionNotice> | undefined;
        const seen = new Set<string>();

        function scheduleReconnect() {
            if (active && retry === undefined)
                retry = setTimeout(connect, 5000);
        }

        function connect() {
            retry = undefined;
            const connection = createSignalRTransport<DecisionNotice>(
                "/hubs/operations",
                "IncidentDecided",
                operationsAccessToken,
            );
            transport = connection;
            void connection
                .start({
                    event({ eventId, payload }) {
                        if (!active || seen.has(eventId)) return;
                        const choice = incidentDecisions.find(
                            ({ code }) =>
                                code === (payload.decision ?? "reject"),
                        );
                        if (!choice) return;
                        seen.add(eventId);
                        if (seen.size > 100)
                            seen.delete(seen.values().next().value!);
                        toast.info(
                            `Sự cố #${payload.incidentId} · Phiếu #${payload.ticketId}`,
                            {
                                id: eventId,
                                description: payload.remakeTicketId
                                    ? `${choice.label} (phiếu mới #${payload.remakeTicketId}). ${payload.reason}`
                                    : `${choice.label}. ${payload.reason}`,
                            },
                        );
                    },
                    reconnecting() {},
                    reconnected() {},
                    closed: scheduleReconnect,
                })
                .catch(scheduleReconnect);
        }

        connect();
        return () => {
            active = false;
            clearTimeout(retry);
            void transport?.stop();
        };
    }, [userId]);
    return null;
}
