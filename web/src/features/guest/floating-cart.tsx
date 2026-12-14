"use client";

import { useEffect, useRef, useId, type ReactNode } from "react";
import { ArrowUpRight, ShoppingBag, X } from "lucide-react";
import { useWorkspaceMotion } from "@/components/workspace-appearance";
import { money } from "./use-guest-orders";

export function FloatingCart({
    count,
    total,
    open,
    motion,
    loading = false,
}: {
    count: number;
    total: number | string;
    open: () => void;
    motion: boolean;
    loading?: boolean;
}) {
    const button = useRef<HTMLButtonElement>(null);
    const previous = useRef(count);
    const osMotion = useWorkspaceMotion();
    useEffect(() => {
        const changed = count > previous.current;
        previous.current = count;
        if (!changed || !motion || !osMotion || !button.current?.animate)
            return;
        const animation = button.current.animate(
            [
                { transform: "translateY(0) scale(1)" },
                { transform: "translateY(-4px) scale(1.025)" },
                { transform: "translateY(0) scale(1)" },
            ],
            { duration: 320, easing: "cubic-bezier(.22,1,.36,1)" },
        );
        return () => animation.cancel();
    }, [count, motion, osMotion]);
    return (
        <button
            ref={button}
            type="button"
            className="qr-floating-cart"
            aria-label={
                loading ? "Đang tải giỏ hàng" : `Mở giỏ hàng, ${count} phần`
            }
            aria-haspopup="dialog"
            disabled={loading}
            onClick={open}
        >
            <span className="qr-floating-icon">
                <ShoppingBag aria-hidden="true" size={23} />
                <b aria-hidden="true">
                    {loading ? "—" : count > 99 ? "99+" : count}
                </b>
            </span>
            <span className="qr-floating-copy">
                <small>Giỏ món · Tạm tính</small>
                <strong>{loading ? "—" : money(total)}</strong>
            </span>
            <ArrowUpRight
                className="qr-floating-arrow"
                size={20}
                aria-hidden="true"
            />
        </button>
    );
}

export function GuestCartSheet({
    close,
    children,
}: {
    close: () => void;
    children: ReactNode;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const title = useId();
    useEffect(() => {
        const node = dialog.current!;
        const origin =
            document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        node.showModal();
        return () => {
            node.close();
            document.body.style.overflow = overflow;
            if (origin?.isConnected) origin.focus();
        };
    }, []);
    return (
        <dialog
            ref={dialog}
            className="qr-cart-sheet"
            aria-labelledby={title}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
        >
            <header className="qr-sheet-heading">
                <div>
                    <span className="qr-sheet-handle" aria-hidden="true" />
                    <h2 id={title}>Giỏ hàng</h2>
                </div>
                <button
                    type="button"
                    className="qr-icon"
                    aria-label="Đóng giỏ hàng"
                    title="Đóng giỏ hàng"
                    onClick={close}
                >
                    <X aria-hidden="true" size={20} />
                </button>
            </header>
            <div className="qr-sheet-content">{children}</div>
        </dialog>
    );
}
