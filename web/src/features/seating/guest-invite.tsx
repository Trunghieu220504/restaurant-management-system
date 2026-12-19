import { useEffect, useState } from "react";
import Image from "next/image";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { authFetch } from "@/lib/auth/auth-client";
import { createGuestInviteImage } from "./guest-invite-image";

export function GuestInviteButton({
    sessionId,
    name,
}: {
    sessionId: string;
    name: string;
}) {
    const [invite, setInvite] = useState<{
        image: string;
        width: number;
        height: number;
        filename: string;
        expires: number;
    } | null>(null);
    const [busy, setBusy] = useState(false),
        [error, fail] = useState("");
    useEffect(() => {
        if (!invite) return;
        const t = setTimeout(
            () => setInvite(null),
            Math.min(600000, Math.max(0, invite.expires - Date.now())),
        );
        return () => clearTimeout(t);
    }, [invite]);
    async function issue() {
        setBusy(true);
        fail("");
        try {
            const res = await authFetch(
                `/api/seating/sessions/${sessionId}/guest-access`,
                { method: "POST", cache: "no-store" },
            );
            if (!res.ok) throw Error();
            const data = await res.json();
            const url = new URL(
                "/guest/" + encodeURIComponent(data.tableCode),
                location.origin,
            );
            url.hash = new URLSearchParams({ j: data.joinCode }).toString();
            const expires = Date.parse(data.expiresAt);
            setInvite({
                ...(await createGuestInviteImage(url.href, name, expires)),
                expires,
            });
        } catch {
            fail("Không thể cấp mã. Kiểm tra lại phiên bàn.");
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="min-w-0 max-w-full space-y-2">
            <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                aria-busy={busy}
                onClick={() => (invite ? setInvite(null) : void issue())}
            >
                {invite ? "Ẩn mã QR" : "Mời khách qua QR"}
            </Button>
            {invite && (
                <div className="flex max-w-full flex-col items-start gap-2">
                    <Image
                        unoptimized
                        src={invite.image}
                        alt={"Mã QR tham gia " + name}
                        width={invite.width}
                        height={invite.height}
                        className="h-auto w-64 max-w-full"
                    />
                    <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                    >
                        <a href={invite.image} download={invite.filename}>
                            <Download size={16} aria-hidden="true" />
                            Tải QR
                        </a>
                    </Button>
                </div>
            )}
            {error && <p role="alert">{error}</p>}
        </div>
    );
}
