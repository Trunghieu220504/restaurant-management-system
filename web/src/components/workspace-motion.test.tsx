import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnimatedValue } from "./workspace-motion";

const settings = vi.hoisted(() => ({ motion: true }));
vi.mock("./workspace-appearance", () => ({
    useWorkspaceMotion: () => settings.motion,
}));
let root: Root;
let container: HTMLDivElement;
const format = (value: number) => `${value} đ`;
beforeEach(() => {
    settings.motion = true;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal(
        "requestAnimationFrame",
        vi.fn(() => 1),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});
const render = (value: number | null) =>
    act(() =>
        root.render(
            <AnimatedValue
                value={value}
                display={value === null ? "—" : format(value)}
                format={format}
            />,
        ),
    );
it("keeps the latest financial value after an in-flight reveal is interrupted by a refresh", async () => {
    await render(100);
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
    await render(200);
    expect(container.textContent).toBe("200 đ");
    expect(
        container.querySelector('[role="img"]')?.getAttribute("aria-label"),
    ).toBe("200 đ");
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
});
it("removes the previous financial amount immediately when access or source data is unavailable", async () => {
    await render(100);
    await render(null);
    expect(container.textContent).toBe("—");
    expect(container.innerHTML).not.toContain("100");
});
it("shows the actual value without scheduling optional motion when reduced", async () => {
    settings.motion = false;
    await render(-250);
    expect(container.textContent).toBe("-250 đ");
    expect(requestAnimationFrame).not.toHaveBeenCalled();
});
