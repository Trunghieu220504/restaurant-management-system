"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useWorkspaceMotion } from "./workspace-appearance";

const arrival = [
    { opacity: 0, transform: "translateY(12px)" },
    { opacity: 1, transform: "translateY(0)" },
];

export function WorkspaceMotion({ children }: { children: ReactNode }) {
    const root = useRef<HTMLDivElement>(null);
    const pathname = usePathname();
    const params = useSearchParams();
    const destination = pathname + "?" + params.toString();
    const motion = useWorkspaceMotion();
    useEffect(() => {
        const container = root.current;
        if (!container || !motion || !container.animate) return;
        const animated = new WeakSet<Element>();
        const animations: Animation[] = [];
        let index = 0;
        const reveal = () => {
            const nodes = container.querySelectorAll<HTMLElement>(
                ":scope > * > header, :scope > * > h1, :scope > * > section, :scope > * > dl, :scope > * > form, :scope > * > nav, [data-reveal-group], .manager-operations > section",
            );
            for (const node of nodes) {
                if (animated.has(node) || node.closest("dialog")) continue;
                animated.add(node);
                animations.push(
                    node.animate(arrival, {
                        duration: 380,
                        delay: Math.min(index++, 5) * 55,
                        easing: "cubic-bezier(.22,1,.36,1)",
                        fill: "backwards",
                    }),
                );
            }
        };
        reveal();
        // Observe only initial content arrival; polling must not replay the workspace.
        const observer = new MutationObserver(reveal);
        observer.observe(container, { childList: true, subtree: true });
        const timer = window.setTimeout(() => observer.disconnect(), 1800);
        return () => {
            clearTimeout(timer);
            observer.disconnect();
            animations.forEach((animation) => animation.cancel());
        };
    }, [destination, motion]);
    return (
        <div className="workspace-route" ref={root}>
            {children}
        </div>
    );
}

export function AnimatedValue({
    value,
    display,
    format,
}: {
    value: number | null;
    display: string;
    format: (value: number) => string;
}) {
    const visual = useRef<HTMLSpanElement>(null);
    const revealed = useRef(false);
    const motion = useWorkspaceMotion();
    useEffect(() => {
        const node = visual.current;
        if (node) node.textContent = display;
        if (
            !node ||
            value === null ||
            !Number.isFinite(value) ||
            !motion ||
            revealed.current
        )
            return;
        revealed.current = true;
        let frame = 0;
        const start = performance.now();
        const tick = (now: number) => {
            const progress = Math.min(1, (now - start) / 850);
            node.textContent =
                progress === 1
                    ? display
                    : format(Math.round(value * (1 - (1 - progress) ** 3)));
            if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(frame);
            node.textContent = display;
        };
    }, [value, display, format, motion]);
    return (
        <span role="img" aria-label={display}>
            <span ref={visual} aria-hidden="true">
                {display}
            </span>
        </span>
    );
}
