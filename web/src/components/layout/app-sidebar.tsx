"use client";

import { ExternalLink, Menu, PanelLeftClose, PanelLeftOpen, Settings2 } from "lucide-react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Avatar } from "antd";
import { CreditSymbol } from "@/constant/credits";
import { useMoney } from "@/hooks/use-money";
import { fetchAccountApps } from "@/services/api/account";
import { useAccountStore } from "@/stores/use-account-store";
import { useUserStore } from "@/stores/use-user-store";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { MobileNavDrawer } from "@/components/layout/mobile-nav-drawer";
import { UserStatusActions } from "@/components/layout/user-status-actions";
import { isNavigationActive, navigationTools } from "@/constant/navigation-tools";
import { cn } from "@/lib/utils";
import { useConfigStore } from "@/stores/use-config-store";

const SIDEBAR_COLLAPSED_KEY = "infinite-canvas:sidebar-collapsed";
const navigationGroups = [
    { label: "", links: navigationTools.filter(({ key }) => key === "canvas" || key === "assets") },
    { label: "创作工具", links: navigationTools.filter(({ key }) => key !== "canvas" && key !== "assets") },
];
const navItemClass = "flex min-h-10 w-full items-center gap-3 overflow-hidden rounded-md px-3 text-sm text-muted-foreground transition-colors [&_svg]:size-4 [&_svg]:shrink-0";

export function AppSidebar() {
    const pathname = usePathname();
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const user = useUserStore((state) => state.user);
    const token = useUserStore((state) => state.token);
    const summary = useAccountStore((state) => state.summary);
    const money = useMoney();
    const { data: apps = [] } = useQuery({ queryKey: ["account", "apps", token], queryFn: () => fetchAccountApps(token), enabled: Boolean(token), retry: false, staleTime: 60_000 });

    useEffect(() => {
        setCollapsed(document.documentElement.classList.contains("sidebar-collapsed"));
    }, []);

    const toggleCollapsed = () => {
        const next = !document.documentElement.classList.contains("sidebar-collapsed");
        document.documentElement.classList.toggle("sidebar-collapsed", next);
        try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? "1" : "0"); } catch { }
        setCollapsed(next);
    };

    return (
        <>
            <aside className="relative flex h-16 shrink-0 items-center justify-between border-b border-border bg-background px-3 text-foreground transition-[width] duration-200 md:z-20 md:h-auto md:min-h-0 md:w-48 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0 md:pb-5 md:sidebar-collapsed:w-16">
                <button
                    type="button"
                    className="hidden size-6 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-colors hover:bg-sidebar-accent hover:text-foreground md:absolute md:-right-3 md:top-[58px] md:z-20 md:inline-flex"
                    onClick={toggleCollapsed}
                    aria-label={collapsed ? "展开侧边栏" : "收起侧边栏"}
                    title={collapsed ? "展开侧边栏" : "收起侧边栏"}
                >
                    <PanelLeftClose className="size-3.5 sidebar-collapsed:hidden" />
                    <PanelLeftOpen className="hidden size-3.5 sidebar-collapsed:block" />
                </button>
                <div className="flex shrink-0 items-center overflow-hidden px-2 md:h-[86px]">
                    <Link href="/" aria-label="无限画布首页" title="无限画布" className="inline-flex items-center gap-2 overflow-hidden">
                        <span className="size-6 shrink-0 bg-current" style={{ mask: "url(/logo.svg) center / contain no-repeat", WebkitMask: "url(/logo.svg) center / contain no-repeat" }} aria-hidden="true" />
                        <span className="whitespace-nowrap text-lg font-semibold leading-none tracking-tight transition-opacity duration-150 md:sidebar-collapsed:opacity-0">无限画布</span>
                    </Link>
                    <button type="button" className="ml-3 inline-flex size-8 shrink-0 items-center justify-center text-muted-foreground transition hover:text-foreground md:hidden" onClick={() => setMobileNavOpen(true)} aria-label="打开导航菜单" title="导航菜单">
                        <Menu className="size-5" />
                    </button>
                </div>

                <nav aria-label="主导航" className="hidden min-h-0 flex-1 space-y-6 overflow-y-auto md:block">
                    {navigationGroups.map(({ label, links }) => (
                        <div key={label} className="space-y-1">
                            {label && (
                                <div className="relative flex h-5 items-center overflow-hidden px-3">
                                    <span className="whitespace-nowrap text-[11px] text-muted-foreground transition-opacity duration-150 md:sidebar-collapsed:opacity-0">{label}</span>
                                    <span className="pointer-events-none absolute inset-x-2 top-1/2 hidden h-px bg-border opacity-0 transition-opacity duration-150 md:block md:sidebar-collapsed:opacity-100" />
                                </div>
                            )}
                            {links.map(({ key: itemSlug, href, label: name, icon: Icon }) => {
                                const active = isNavigationActive(pathname, href);
                                return (
                                    <Link key={itemSlug} href={href} aria-current={active ? "page" : undefined} title={collapsed ? name : undefined} className={cn(navItemClass, active ? "bg-sidebar-accent! font-medium text-sidebar-accent-foreground" : "hover:bg-sidebar-accent/50! hover:text-sidebar-accent-foreground")}>
                                        <Icon aria-hidden="true" />
                                        <span className="whitespace-nowrap transition-opacity duration-150 md:sidebar-collapsed:opacity-0">{name}</span>
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                    {apps.length > 0 && <div className="space-y-1">
                        <div className="px-3 text-[11px] text-muted-foreground md:sidebar-collapsed:hidden">更多应用</div>
                        {apps.map((app) => <a key={app.clientId} href={app.launchUrl} target="_blank" rel="noreferrer" title={app.name} className={navItemClass}><ExternalLink /><span className="truncate md:sidebar-collapsed:hidden">{app.name}</span></a>)}
                    </div>}
                </nav>

                {user && <div className="hidden items-center gap-2 border-t border-border px-3 py-3 md:flex md:sidebar-collapsed:hidden">
                    <Avatar src={user.avatarUrl || undefined}>{(user.displayName || user.username).slice(0, 1).toUpperCase()}</Avatar>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{user.displayName || user.username}</div>{summary && <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-500"><CreditSymbol />{summary.team ? `${summary.team.name} ${money.quota(summary.team.balanceQuota)}` : money.quota(summary.quota)}</div>}</div>
                    <Link href="/recharge" className="text-xs">充值</Link>
                </div>}
                <div className="flex shrink-0 items-center gap-1 pr-3 md:mt-auto md:block md:pr-0 md:pt-6">
                    <button type="button" className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center !overflow-hidden text-muted-foreground transition-colors hover:text-foreground md:flex md:size-auto md:min-h-10 md:w-full md:justify-start md:gap-3 md:rounded-md md:px-3 md:text-sm md:hover:bg-sidebar-accent/50 md:hover:text-sidebar-accent-foreground" onClick={() => openConfigDialog()} aria-label="模型与设置" title="模型与设置">
                        <Settings2 className="size-4 shrink-0" aria-hidden="true" />
                        <span className="hidden whitespace-nowrap transition-opacity duration-150 md:inline md:sidebar-collapsed:opacity-0">模型与设置</span>
                    </button>
                    <div className="md:mt-2 md:flex md:items-center md:overflow-hidden md:border-t md:border-border md:pl-1.5 md:pt-3">
                        <UserStatusActions showConfig={false} collapsible />
                    </div>
                </div>
            </aside>

            <MobileNavDrawer open={mobileNavOpen} pathname={pathname} onClose={() => setMobileNavOpen(false)} />
        </>
    );
}
