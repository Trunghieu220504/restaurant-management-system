"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth/auth-provider";
import { usePermissions } from "@/components/permission-provider";
import { LiveQueryScope } from "@/lib/realtime/live-query";
import { IncidentPanel } from "./incident-panel";

export type IncidentDialogHandle = { open: (ticketId?: string) => void };
export function KitchenIncidents({ ref }: { ref?: Ref<IncidentDialogHandle> }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const [open, setOpen] = useState(false);
    const [initialTicketId, setInitialTicketId] = useState<string>();
    const lastFocus = useRef<HTMLElement | null>(null);
    function openDialog(ticketId?: string) {
        lastFocus.current =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        setInitialTicketId(ticketId);
        setOpen(true);
        dialog.current?.showModal();
    }
    useImperativeHandle(ref, () => ({ open: openDialog }));
    const { user } = useAuth();
    const { can } = usePermissions();
    if (!user || !can("fulfillment.incidents.report")) return null;
    return (
        <LiveQueryScope key={user.id}>
            <Button
                ref={trigger}
                variant="outline"
                onClick={() => {
                    openDialog();
                }}
            >
                <TriangleAlert aria-hidden="true" size={16} />
                Báo sự cố món
            </Button>
            <dialog
                ref={dialog}
                aria-label="Báo sự cố món"
                onKeyDown={(event) => {
                    if (event.key !== "Tab") return;
                    const controls = [
                        ...event.currentTarget.querySelectorAll<HTMLElement>(
                            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]',
                        ),
                    ].filter((node) => node.getClientRects().length > 0);
                    const first = controls[0],
                        last = controls.at(-1);
                    if (!first || !last) {
                        event.preventDefault();
                        return;
                    }
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (
                        !event.shiftKey &&
                        document.activeElement === last
                    ) {
                        event.preventDefault();
                        first.focus();
                    }
                }}
                className="workspace-drawer fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-md border bg-background p-5 text-foreground backdrop:bg-black/40"
                onClose={() => {
                    setOpen(false);
                    (lastFocus.current ?? trigger.current)?.focus();
                }}
            >
                <div className="flex justify-end">
                    <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Đóng sự cố"
                        title="Đóng sự cố"
                        onClick={() => dialog.current?.close()}
                    >
                        <X size={18} />
                    </Button>
                </div>
                {open && (
                    <IncidentPanel
                        key={initialTicketId ?? "all"}
                        initialTicketId={initialTicketId}
                    />
                )}
            </dialog>
        </LiveQueryScope>
    );
}
