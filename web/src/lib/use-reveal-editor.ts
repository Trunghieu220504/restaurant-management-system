import { useCallback } from "react";

export function useRevealEditor() {
    return useCallback(
        (form: HTMLFormElement | null) => {
            if (!form) return;
            const frame = requestAnimationFrame(() => {
                form.focus({ preventScroll: true });
                form.scrollIntoView({
                    block: "start",
                    inline: "nearest",
                    behavior: window.matchMedia(
                        "(prefers-reduced-motion: reduce)",
                    ).matches
                        ? "instant"
                        : "smooth",
                });
            });
            return () => cancelAnimationFrame(frame);
        },
        [],
    );
}
