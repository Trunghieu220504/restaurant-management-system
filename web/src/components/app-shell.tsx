"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    useEffect,
    useRef,
    useState,
    ViewTransition,
    Suspense,
    type ReactNode,
} from "react";
import {
    BarChart2,
    Boxes,
    CalendarDays,
    ChefHat,
    LayoutDashboard,
    LayoutGrid,
    LogOut,
    Menu,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    Package,
    ReceiptText,
    UsersRound,
    CupSoda,
    Truck,
    ShieldCheck,
    ChevronRight,
    X,
    type LucideIcon,
} from "lucide-react";
import { RestaurantLogo } from "@/components/restaurant-logo";
import { WorkspaceMotion } from "./workspace-motion";
import { usePermissions } from "@/components/permission-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { Forbidden } from "@/components/forbidden";
import { canAccess } from "@/lib/auth/route-permissions";
import { authFetch } from "@/lib/auth/auth-client";
import { displayDate } from "@/lib/vietnam-date";
import { SALES_DAY_CHANGED, type BusinessDay } from "@/features/sales-day/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
    WorkspaceAppearanceControls,
    WorkspaceAppearanceSync,
} from "./workspace-appearance";
import {
    workspaceDescriptions,
    workspaceNames,
    workspaceNavigation,
    workspaceRole,
    type WorkspaceLink,
} from "@/lib/auth/workspace-navigation";

const workspaceIcons = {
    overview: LayoutDashboard,
    day: CalendarDays,
    tables: LayoutGrid,
    orders: ReceiptText,
    menu: Boxes,
    inventory: Package,
    exceptions: ShieldCheck,
    reports: BarChart2,
    accounts: UsersRound,
    kitchen: ChefHat,
    bar: CupSoda,
    service: Truck,
    more: MoreHorizontal,
};
function WorkspaceIcon({
    name,
    className,
}: {
    name: WorkspaceLink["icon"];
    className: string;
}) {
    const Icon = workspaceIcons[name];
    return <Icon aria-hidden="true" className={className} />;
}

type NavTab = { label: string; href: string; icon: LucideIcon };
export const primaryTabs: readonly NavTab[] = [
    { label: "Bàn", href: "/tables", icon: LayoutGrid },
    { label: "Đơn hàng", href: "/orders", icon: ReceiptText },
    { label: "Thực đơn", href: "/menu", icon: Boxes },
    { label: "Kho", href: "/inventory", icon: Package },
    { label: "Thêm", href: "/more", icon: MoreHorizontal },
];

export function AppShell({ children }: { children: ReactNode }) {
    const pathname = usePathname();
    const { can } = usePermissions();
    const { user, logout } = useAuth();
    const dialog = useRef<HTMLDialogElement>(null);
    const menuButton = useRef<HTMLButtonElement>(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [expanded, setExpanded] = useState(true);
    const [day, setDay] = useState<{
        status: string;
        businessDate: string;
    } | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        const updateDay = (event: Event) => {
            controller.abort();
            setDay((event as CustomEvent<BusinessDay | null>).detail);
        };
        window.addEventListener(SALES_DAY_CHANGED, updateDay);
        void authFetch("/api/salesday/current", {
            cache: "no-store",
            signal: controller.signal,
        })
            .then(async (response) => {
                if (!response.ok) return null;
                const body = await response.text();
                return body ? JSON.parse(body) : null;
            })
            .then((value) => {
                if (!controller.signal.aborted) setDay(value);
            })
            .catch(() => {});
        return () => {
            controller.abort();
            window.removeEventListener(SALES_DAY_CHANGED, updateDay);
        };
    }, [pathname]);
    function closeMenu() {
        dialog.current?.close();
        setSidebarOpen(false);
        menuButton.current?.focus();
    }
    const role = workspaceRole(user?.roles ?? [], can);
    const navigationPath =
        pathname === "/kitchen" && role === "bar" ? "/bar" : pathname;
    const { links: tabs, mobile: mobileTabs } = workspaceNavigation(role, can);
    const currentTab = tabs.find(
        (tab) =>
            navigationPath === tab.href ||
            (tab.href !== "/" && navigationPath.startsWith(tab.href + "/")),
    );
    const nav = (mobile = false) => (
        <nav
            aria-label={mobile ? "Menu di động" : "Điều hướng chính"}
            className="grid content-start gap-1 p-3"
        >
            {tabs.map(({ label, href, icon }) => {
                const active =
                    navigationPath === href ||
                    (href !== "/" && navigationPath.startsWith(href + "/"));
                return (
                    <Link
                        key={href}
                        href={href}
                        aria-label={label}
                        title={label}
                        aria-current={active ? "page" : undefined}
                        transitionTypes={["workspace-nav"]}
                        onClick={mobile ? closeMenu : undefined}
                        className={cn(
                            "relative isolate flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                            active
                                ? "bg-primary/10 text-primary"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                    >
                        {active && (
                            <ViewTransition
                                name={
                                    mobile
                                        ? "mobile-nav-indicator"
                                        : "desktop-nav-indicator"
                                }
                                default="none"
                                share="nav-indicator"
                            >
                                <span
                                    className="nav-active-indicator"
                                    aria-hidden="true"
                                />
                            </ViewTransition>
                        )}
                        <WorkspaceIcon
                            name={icon}
                            className="size-4 shrink-0"
                        />
                        <span>{label}</span>
                        {active && (
                            <ChevronRight
                                aria-hidden="true"
                                className="nav-chevron size-3.5"
                            />
                        )}
                    </Link>
                );
            })}
        </nav>
    );
    const brand = (
        <Link
            href="/"
            className="sidebar-brand flex min-h-16 items-center gap-2 border-b px-4 text-sm font-semibold"
            aria-label="Restaurant OS"
        >
            <RestaurantLogo />
            <span className="brand-copy">
                Restaurant OS<small>Vận hành nhà hàng</small>
            </span>
        </Link>
    );
    const account = (
        <div className="sidebar-account mt-auto space-y-2 border-t p-3">
            <Link
                href="/profile"
                className="sidebar-user block truncate px-3 py-2 text-sm font-semibold"
            >
                {user?.userName ?? "Tài khoản"}
                <small className="workspace-account-role">
                    {workspaceNames[role]}
                </small>
            </Link>
            <Button
                variant="ghost"
                className="w-full justify-start"
                aria-label="Đăng xuất"
                title="Đăng xuất"
                onClick={() => void logout()}
            >
                <LogOut aria-hidden="true" size={16} />
                <span>Đăng xuất</span>
            </Button>
        </div>
    );
    return (
        <div
            data-workspace-role={role}
            data-nav-expanded={expanded}
            className="min-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] pb-20 md:grid app-shell md:grid-cols-[14rem_minmax(0,1fr)] md:pb-0"
        >
            <WorkspaceAppearanceSync />
            <a
                href="#staff-content"
                className="sr-only focus:not-sr-only focus:fixed focus:left-[calc(.5rem+var(--safe-left))] focus:top-[calc(.5rem+var(--safe-top))] focus:z-[60] focus:bg-card focus:p-3"
            >
                Đến nội dung chính
            </a>
            <aside className="app-sidebar sticky hidden flex-col md:flex">
                {brand}
                <p className="workspace-nav-caption">
                    {workspaceDescriptions[role]}
                </p>
                {nav()}
                {account}
            </aside>
            <dialog
                ref={dialog}
                id="staff-sidebar"
                aria-label="Điều hướng nhà hàng"
                className="app-sidebar m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r bg-card p-0 text-foreground backdrop:bg-black/40"
                onCancel={() => {
                    setSidebarOpen(false);
                    menuButton.current?.focus();
                }}
                onClose={() => setSidebarOpen(false)}
                onKeyDown={(event) => {
                    if (event.key !== "Tab") return;
                    const controls = Array.from(
                        event.currentTarget.querySelectorAll<HTMLElement>(
                            'a[href], button:not([disabled]), [tabindex="0"]',
                        ),
                    ).filter((node) => node.getClientRects().length > 0);
                    const first = controls[0],
                        last = controls.at(-1);
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last?.focus();
                    } else if (
                        !event.shiftKey &&
                        document.activeElement === last
                    ) {
                        event.preventDefault();
                        first?.focus();
                    }
                }}
                onClick={(event) => {
                    if (event.target === dialog.current) closeMenu();
                }}
            >
                <div className="flex min-h-full flex-col">
                    <div className="flex items-center justify-between border-b px-4">
                        <span className="flex items-center gap-2 font-semibold">
                            <RestaurantLogo />
                            Restaurant OS
                        </span>
                        <Button
                            autoFocus
                            variant="ghost"
                            size="icon"
                            aria-label="Đóng menu"
                            title="Đóng menu"
                            onClick={closeMenu}
                        >
                            <X aria-hidden="true" size={20} />
                        </Button>
                    </div>
                    {nav(true)}
                    {account}
                </div>
            </dialog>
            <div className="min-w-0">
                <header className="app-header sticky z-20 flex min-h-16 items-center justify-between gap-3 border-b bg-card px-3 sm:px-6">
                    <div className="header-location">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="hidden shrink-0 md:inline-flex"
                            aria-label={
                                expanded
                                    ? "Thu gọn điều hướng"
                                    : "Mở rộng điều hướng"
                            }
                            title={
                                expanded
                                    ? "Thu gọn điều hướng"
                                    : "Mở rộng điều hướng"
                            }
                            aria-expanded={expanded}
                            onClick={() => setExpanded((value) => !value)}
                        >
                            {expanded ? (
                                <PanelLeftClose aria-hidden="true" />
                            ) : (
                                <PanelLeftOpen aria-hidden="true" />
                            )}
                        </Button>
                        <Button
                            ref={menuButton}
                            variant="ghost"
                            size="icon"
                            className="shrink-0 md:hidden"
                            aria-label="Mở menu"
                            title="Mở menu"
                            aria-controls="staff-sidebar"
                            aria-expanded={sidebarOpen}
                            onClick={() => {
                                dialog.current?.showModal();
                                setSidebarOpen(true);
                            }}
                        >
                            <Menu aria-hidden="true" size={20} />
                        </Button>
                        <div className="workspace-crumb">
                            <span>{workspaceNames[role]}</span>
                            <ChevronRight aria-hidden="true" size={14} />
                            <strong>{currentTab?.label ?? "Tài khoản"}</strong>
                        </div>
                    </div>
                    <Link
                        href="/sales-day"
                        className="staff-day-link min-w-0 text-xs text-muted-foreground"
                    >
                        {day?.businessDate ? (
                            <>
                                <span className="hidden sm:inline">
                                    Ngày bán{" "}
                                </span>
                                {displayDate(day.businessDate)}
                            </>
                        ) : (
                            "Chưa mở ngày bán"
                        )}
                        {day?.status && (
                            <span className="ml-2 inline-block rounded bg-success-bg px-2 py-1 font-semibold text-success">
                                {day.status === "DANG_BAN"
                                    ? "Đang bán"
                                    : day.status === "CHO_CHOT"
                                      ? "Chờ chốt"
                                      : "Đã chốt"}
                            </span>
                        )}
                    </Link>
                    <div className="header-user">
                        <WorkspaceAppearanceControls />
                        <Link
                            href="/profile"
                            aria-label={`Tài khoản ${user?.userName ?? "nhân viên"}`}
                            className="account-link min-w-0 max-w-[45%] text-sm font-semibold"
                        >
                            <span
                                className="account-avatar shrink-0"
                                aria-hidden="true"
                            >
                                {user?.userName.slice(0, 2).toUpperCase() ??
                                    "OS"}
                            </span>
                            <span className="truncate" title={user?.userName}>
                                {user?.userName ?? "Tài khoản"}
                            </span>
                        </Link>
                    </div>
                </header>
                <main
                    id="staff-content"
                    tabIndex={-1}
                    className="app-content mx-auto w-full max-w-[1600px] p-3 sm:p-5 lg:p-6"
                >
                    <ViewTransition
                        default="none"
                        update={{
                            "workspace-nav": "workspace-fade",
                            default: "none",
                        }}
                    >
                        <Suspense
                            fallback={
                                <div className="workspace-route">
                                    {children}
                                </div>
                            }
                        >
                            <WorkspaceMotion>
                                {canAccess(pathname, can) ? (
                                    children
                                ) : (
                                    <Forbidden />
                                )}
                            </WorkspaceMotion>
                        </Suspense>
                    </ViewTransition>
                </main>
            </div>
            <nav
                aria-label="Thanh điều hướng đáy màn hình di động"
                className="app-bottom-nav fixed bottom-0 z-30 flex gap-1 border-t bg-card px-1 pt-2 md:hidden"
            >
                {mobileTabs.map(({ label, href, icon }) => (
                    <Link
                        key={href}
                        href={href}
                        transitionTypes={["workspace-nav"]}
                        aria-current={
                            navigationPath === href ? "page" : undefined
                        }
                        className={cn(
                            "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 text-center text-xs",
                            navigationPath === href
                                ? "bg-primary/10 font-semibold text-primary"
                                : "text-muted-foreground",
                        )}
                    >
                        <WorkspaceIcon name={icon} className="size-5" />
                        <span className="break-words">{label}</span>
                    </Link>
                ))}
            </nav>
        </div>
    );
}
