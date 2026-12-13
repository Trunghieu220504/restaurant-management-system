"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Moon, Pause, Play, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const storageKey = "restaurant:workspace-appearance";
const eventName = "restaurant:appearance-changed";
const defaults = '{"theme":"light","motion":true}';
const motionQuery = "(prefers-reduced-motion: reduce)";
let memorySnapshot = defaults;

function subscribe(callback: () => void) {
    window.addEventListener("storage", callback);
    window.addEventListener(eventName, callback);
    return () => {
        window.removeEventListener("storage", callback);
        window.removeEventListener(eventName, callback);
    };
}
function snapshot() {
    try {
        return localStorage.getItem(storageKey) ?? memorySnapshot;
    } catch {
        return memorySnapshot;
    }
}
export function parseAppearance(raw: string) {
    try {
        const value = JSON.parse(raw);
        return {
            theme:
                value?.theme === "dark"
                    ? ("dark" as const)
                    : ("light" as const),
            motion: value?.motion !== false,
        };
    } catch {
        return { theme: "light" as const, motion: true };
    }
}
export function useWorkspaceAppearance() {
    const raw = useSyncExternalStore(subscribe, snapshot, () => defaults);
    const settings = parseAppearance(raw);
    function change(next: { theme: "light" | "dark"; motion: boolean }) {
        memorySnapshot = JSON.stringify(next);
        try {
            localStorage.setItem(storageKey, memorySnapshot);
        } catch {
            /* Keep controls usable when browser storage is unavailable. */
        }
        window.dispatchEvent(new Event(eventName));
    }
    return { ...settings, change };
}
function subscribeMotion(callback: () => void) {
    const query = matchMedia(motionQuery);
    query.addEventListener("change", callback);
    return () => query.removeEventListener("change", callback);
}
export function useWorkspaceMotion() {
    const { motion } = useWorkspaceAppearance();
    const reduced = useSyncExternalStore(
        subscribeMotion,
        () => matchMedia(motionQuery).matches,
        () => true,
    );
    return motion && !reduced;
}
export function WorkspaceAppearanceSync() {
    const { theme, motion } = useWorkspaceAppearance();
    useEffect(() => {
        document.documentElement.dataset.workspaceTheme = theme;
        document.documentElement.dataset.workspaceMotion = motion
            ? "on"
            : "off";
        document
            .querySelector('meta[name="theme-color"]')
            ?.setAttribute("content", theme === "dark" ? "#0b130f" : "#ffffff");
    }, [theme, motion]);
    useEffect(
        () => () => {
            delete document.documentElement.dataset.workspaceTheme;
            delete document.documentElement.dataset.workspaceMotion;
            document
                .querySelector('meta[name="theme-color"]')
                ?.setAttribute("content", "#ffffff");
        },
        [],
    );
    return null;
}
export function WorkspaceAppearanceControls() {
    const { theme, motion, change } = useWorkspaceAppearance();
    const themeLabel =
        theme === "light"
            ? "Chuyển sang giao diện tối"
            : "Chuyển sang giao diện sáng";
    const motionLabel = motion ? "Tắt chuyển động" : "Bật chuyển động";
    return (
        <div className="appearance-controls">
            <Button
                type="button"
                variant="outline"
                size="icon"
                title={motionLabel}
                aria-label={motionLabel}
                aria-pressed={!motion}
                onClick={() => change({ theme, motion: !motion })}
            >
                {motion ? (
                    <Pause aria-hidden="true" size={17} />
                ) : (
                    <Play aria-hidden="true" size={17} />
                )}
            </Button>
            <Button
                type="button"
                variant="outline"
                size="icon"
                title={themeLabel}
                aria-label={themeLabel}
                aria-pressed={theme === "dark"}
                onClick={() =>
                    change({
                        theme: theme === "light" ? "dark" : "light",
                        motion,
                    })
                }
            >
                {theme === "light" ? (
                    <Moon aria-hidden="true" size={18} />
                ) : (
                    <Sun aria-hidden="true" size={18} />
                )}
            </Button>
        </div>
    );
}
