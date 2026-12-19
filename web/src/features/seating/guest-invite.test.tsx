import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { authFetch } from "@/lib/auth/auth-client";
import { createGuestInviteImage } from "./guest-invite-image";
import { GuestInviteButton } from "./guest-invite";

vi.mock("@/lib/auth/auth-client", () => ({ authFetch: vi.fn() }));
vi.mock("./guest-invite-image", () => ({ createGuestInviteImage: vi.fn() }));

let container: HTMLDivElement;
let root: Root;
let expires: number;
const image = "data:image/png;base64,dGVzdA==";

beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    expires = Date.now() + 60_000;
    vi.mocked(authFetch).mockImplementation(async () =>
        Response.json({
            tableCode: "T12",
            joinCode: "test-invite",
            expiresAt: new Date(expires).toISOString(),
        }),
    );
    vi.mocked(createGuestInviteImage).mockResolvedValue({
        image,
        width: 576,
        height: 644,
        filename: "qr-ban-12.png",
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

const mount = () =>
    act(() => root.render(<GuestInviteButton sessionId="42" name="Bàn 12" />));
const click = () => act(() => container.querySelector("button")!.click());

it("downloads the displayed table image without issuing another invitation", async () => {
    await mount();
    expect(container.querySelector("a[download]")).toBeNull();
    await click();
    expect(authFetch).toHaveBeenCalledExactlyOnceWith(
        "/api/seating/sessions/42/guest-access",
        { method: "POST", cache: "no-store" },
    );
    expect(createGuestInviteImage).toHaveBeenCalledExactlyOnceWith(
        `${location.origin}/guest/T12#j=test-invite`,
        "Bàn 12",
        expires,
    );
    const download = container.querySelector<HTMLAnchorElement>("a[download]")!;
    expect(download.download).toBe("qr-ban-12.png");
    expect(download.href).toBe(image);
    expect(container.querySelector("img")?.src).toBe(download.href);
    expect(container.querySelector("img")?.alt).toBe("Mã QR tham gia Bàn 12");
    await click();
    expect(container.querySelector("a[download]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(authFetch).toHaveBeenCalledTimes(1);
});

it("removes the download as soon as the invitation expires", async () => {
    await mount();
    await click();
    await act(() => vi.advanceTimersByTime(60_000));
    expect(container.querySelector("a[download]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("button")?.textContent).toBe(
        "Mời khách qua QR",
    );
});

it.each(["request", "image"])(
    "shows a retryable error without a download when %s fails",
    async (failure) => {
        if (failure === "request") {
            vi.mocked(authFetch).mockResolvedValueOnce(
                new Response(null, { status: 403 }),
            );
        } else {
            vi.mocked(createGuestInviteImage).mockRejectedValueOnce(
                Error("Canvas unavailable"),
            );
        }
        await mount();
        await click();
        expect(
            container.querySelector('[role="alert"]')?.textContent,
        ).toContain("Không thể cấp mã");
        expect(container.querySelector("a[download]")).toBeNull();
        expect(container.querySelector("button")?.disabled).toBe(false);
        await click();
        expect(container.querySelector("a[download]")).not.toBeNull();
        expect(container.querySelector('[role="alert"]')).toBeNull();
    },
);
