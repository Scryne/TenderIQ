"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronsUpDown,
  CircleGauge,
  FolderOpen,
  LayoutDashboard,
  LogOut,
  Medal,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/brand";
import { SegmentBar } from "@/components/metric";
import { SkipLink } from "@/components/skip-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useTenderOverviews } from "@/lib/overview";
import { useMe, useSessionActions } from "@/lib/session";
import { useSidebarCollapsed } from "@/lib/use-sidebar-collapsed";
import { cn } from "@/lib/utils";

/**
 * Uygulama kabuğu: gri zeminde menü, yanında kendi içinde kayan beyaz çalışma
 * yüzeyi. 1024px altında menü alta iner, sayfa bütün olarak kayar.
 */

type NavItem = { href: string; label: string; short: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { href: "/panel", label: "Panel", short: "Panel", icon: LayoutDashboard },
  { href: "/tenders", label: "İhalelerim", short: "İhaleler", icon: FolderOpen },
  { href: "/capability", label: "Yetkinlik profili", short: "Yetkinlik", icon: Medal },
  { href: "/usage", label: "Kullanım ve abonelik", short: "Kullanım", icon: CircleGauge },
  { href: "/settings", label: "Ayarlar", short: "Ayarlar", icon: SlidersHorizontal },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "Yönetici",
  member: "Üye",
  viewer: "İzleyici",
};

export type ShellUser = { name: string; email: string; role: string };
export type ShellOrg = { id: string; name: string; isActive: boolean };
export type ShellQuota = {
  planName: string;
  items: { label: string; used: number; limit: number | null }[];
};

function initialsOf(source: string): string {
  return source
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase("tr-TR") ?? "")
    .join("");
}

const ROW =
  "flex w-full items-center gap-2.5 rounded-md text-left transition-colors duration-150 disabled:opacity-60";

/* ───────────────────────── Çalışma alanı seçici ─────────────────────────── */

function WorkspaceSwitcher({
  orgs,
  role,
  collapsed,
  onSwitch,
}: {
  orgs: ShellOrg[];
  role: string | undefined;
  collapsed: boolean;
  onSwitch: (id: string) => void;
}) {
  const active = orgs.find((org) => org.isActive) ?? orgs[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={active === undefined}
          className={cn(
            ROW,
            "min-w-0 bg-nav-active p-2 shadow-sm hover:bg-surface-2 dark:hover:bg-surface-3",
            collapsed && "justify-center",
          )}
        >
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-sm bg-accent text-sm font-semibold text-ink-on-accent"
          >
            {active === undefined ? "" : initialsOf(active.name)}
          </span>
          <span className={cn("min-w-0 flex-1", collapsed && "sr-only")}>
            <span className="block truncate leading-tight font-semibold text-ink-1">
              {active?.name ?? "…"}
            </span>
            <span className="block truncate text-sm leading-tight text-ink-2">
              {role === undefined ? "" : (ROLE_LABELS[role] ?? role)}
            </span>
          </span>
          <span className="sr-only">çalışma alanını değiştir</span>
          {!collapsed && <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-2" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Çalışma alanları</DropdownMenuLabel>
        {orgs.map((org) => (
          <DropdownMenuItem
            key={org.id}
            disabled={org.isActive}
            onSelect={() => onSwitch(org.id)}
            className="data-[disabled]:opacity-100"
          >
            <span className="min-w-0 flex-1 truncate">{org.name}</span>
            {org.isActive && <Check aria-label="Etkin" className="text-brand" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Building2 />
            Çalışma alanı ayarları
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ─────────────────────────────── Gezinme ────────────────────────────────── */

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarNav({
  pathname,
  collapsed,
  pending,
}: {
  pathname: string;
  collapsed: boolean;
  pending: number;
}) {
  return (
    <nav aria-label="Sayfalar" className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        const link = (
          <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-[39px] items-center gap-2.5 rounded-md transition-colors duration-150",
              collapsed ? "justify-center" : "px-[11px]",
              active
                ? "bg-nav-active font-semibold text-ink-1 shadow-sm"
                : "font-medium text-ink-2 hover:bg-hover hover:text-ink-1",
            )}
          >
            <item.icon
              aria-hidden
              className={cn("size-[18px] shrink-0", active && "text-brand")}
              strokeWidth={1.8}
            />
            <span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>
            {item.href === "/tenders" && pending > 0 && !collapsed && (
              <span className="ml-auto text-sm font-semibold text-brand">
                {formatNumber(pending)}
                <span className="sr-only"> bulgu karar bekliyor</span>
              </span>
            )}
          </Link>
        );
        return collapsed ? (
          <Tooltip key={item.href}>
            <TooltipTrigger asChild>{link}</TooltipTrigger>
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
        ) : (
          <div key={item.href}>{link}</div>
        );
      })}
    </nav>
  );
}

function BottomNav({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Alt menü"
      className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-30 flex rounded-xl bg-overlay p-1.5 shadow-lg lg:hidden"
    >
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-[50px] min-w-0 flex-1 touch-manipulation flex-col items-center justify-center gap-0.5 rounded-md text-2xs font-semibold",
              active ? "bg-brand-weak text-brand" : "text-ink-2",
            )}
          >
            <item.icon aria-hidden className="size-[18px]" strokeWidth={1.8} />
            {item.short}
          </Link>
        );
      })}
    </nav>
  );
}

/* ────────────────────────────── Kota ve hesap ───────────────────────────── */

function QuotaCard({ quota }: { quota: ShellQuota }) {
  return (
    <section
      aria-label="Plan kullanımı"
      className="rounded-[14px] bg-nav-active px-3.5 py-3 shadow-sm [@media(max-height:620px)]:hidden"
    >
      <p className="font-semibold">{quota.planName} plan</p>
      {quota.items.map((item) => (
        <div key={item.label} className="mt-2">
          <p className="flex justify-between gap-2 text-sm text-ink-2">
            <span>{item.label}</span>
            <span>
              {formatNumber(item.used)} /{" "}
              {item.limit === null ? "sınırsız" : formatNumber(item.limit)}
            </span>
          </p>
          {item.limit !== null && (
            <SegmentBar value={item.used} max={item.limit} segments={18} className="mt-1.5 h-2" />
          )}
        </div>
      ))}
      <Link
        href="/usage"
        className="mt-2.5 inline-block text-sm font-semibold text-brand hover:underline"
      >
        Planı yönet
      </Link>
    </section>
  );
}

function UserMenu({
  user,
  compact,
  onLogout,
}: {
  user: ShellUser | null;
  compact: boolean;
  onLogout: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={user === null}
          className={cn(ROW, "min-w-0 p-1.5 hover:bg-hover", compact && "w-auto justify-center")}
        >
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-weak-2 text-xs font-bold text-brand"
          >
            {user === null ? "" : initialsOf(user.name)}
          </span>
          <span className={cn("min-w-0 flex-1", compact && "sr-only")}>
            <span className="block truncate leading-tight font-semibold">{user?.name ?? "…"}</span>
            <span className="block truncate text-sm leading-tight text-ink-2">{user?.email}</span>
          </span>
          {/* Görünür metin erişilebilir adın içinde kalır (WCAG 2.5.3); `aria-label` yazılmaz. */}
          <span className="sr-only">hesap menüsü</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} className="w-60">
        <DropdownMenuLabel className="truncate font-normal text-ink-2">
          {user?.email}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">
            <Settings />
            Hesap ayarları
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onLogout}>
          <LogOut />
          Oturumu kapat
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SearchLink() {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" asChild aria-label="İhalelerde ara">
          <Link href="/tenders?ara">
            <Search strokeWidth={1.9} />
          </Link>
        </Button>
      </TooltipTrigger>
      <TooltipContent>İhalelerde ara</TooltipContent>
    </Tooltip>
  );
}

/* ───────────────────────── Sunum kabuğu (veri yok) ──────────────────────── */

export function ShellFrame({
  pathname,
  user,
  orgs,
  quota,
  pendingDecisions = 0,
  onSwitchOrg,
  onLogout,
  children,
}: {
  pathname: string;
  user: ShellUser | null;
  orgs: ShellOrg[];
  quota?: ShellQuota;
  pendingDecisions?: number;
  onSwitchOrg: (id: string) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  // İnceleme masası yüzeyi kenardan kenara kullanır ve sütunları ayrı ayrı kayar.
  const fullBleed = pathname.endsWith("/review");

  return (
    <div className="min-h-dvh bg-canvas p-2 pb-[calc(84px+env(safe-area-inset-bottom))] lg:flex lg:h-dvh lg:gap-2.5 lg:p-2.5">
      <SkipLink />

      <aside
        aria-label="Kenar çubuğu"
        className={cn(
          "hidden shrink-0 flex-col px-1 py-1.5 lg:flex",
          collapsed ? "w-[60px]" : "w-[236px]",
        )}
      >
        <div className={cn("mb-3.5 flex items-center", collapsed ? "flex-col gap-1.5" : "pl-2")}>
          <Link
            href="/panel"
            aria-label="TenderIQ, panele git"
            className="flex min-w-0 items-center gap-2.5 rounded-md text-[17px] font-bold tracking-[-0.02em]"
          >
            <BrandMark />
            {!collapsed && "TenderIQ"}
          </Link>
          <div className={cn("flex items-center", collapsed ? "flex-col" : "ml-auto")}>
            <SearchLink />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={collapsed ? "Kenar çubuğunu genişlet" : "Kenar çubuğunu daralt"}
              onClick={toggleCollapsed}
            >
              {collapsed ? <PanelLeftOpen strokeWidth={1.9} /> : <PanelLeftClose strokeWidth={1.9} />}
            </Button>
          </div>
        </div>
        <div className="mb-4">
          <WorkspaceSwitcher
            orgs={orgs}
            role={user?.role}
            collapsed={collapsed}
            onSwitch={onSwitchOrg}
          />
        </div>
        <SidebarNav pathname={pathname} collapsed={collapsed} pending={pendingDecisions} />
        <div className="mt-auto flex min-h-0 flex-col gap-2 pt-4">
          {quota !== undefined && !collapsed && <QuotaCard quota={quota} />}
          <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
            <UserMenu user={user} compact={collapsed} onLogout={onLogout} />
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <header className="mb-2 flex items-center gap-1.5 lg:hidden">
        <div className="min-w-0 flex-1">
          <WorkspaceSwitcher
            orgs={orgs}
            role={user?.role}
            collapsed={false}
            onSwitch={onSwitchOrg}
          />
        </div>
        <SearchLink />
        <ThemeToggle />
        <UserMenu user={user} compact onLogout={onLogout} />
      </header>

      <main
        id="icerik"
        key={pathname}
        tabIndex={-1}
        className={cn(
          "min-w-0 flex-1 rounded-xl bg-surface shadow-frame outline-none lg:min-h-0",
          fullBleed
            ? "flex flex-col overflow-clip"
            : "px-4 pt-4 pb-6 lg:overflow-y-auto lg:px-[22px] lg:pb-7 lg:scroll-slim",
        )}
      >
        {children}
      </main>

      <BottomNav pathname={pathname} />
    </div>
  );
}

/* ──────────────────────── Veri bağlı kabuk ──────────────────────────────── */

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { switchOrg, logout } = useSessionActions();
  const me = useMe();

  const memberships = useQuery({
    queryKey: ["memberships"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/auth/memberships");
      if (error !== undefined) throw new Error("Organizasyonlar alınamadı.");
      return data;
    },
  });
  const usage = useQuery({
    queryKey: ["usage"],
    queryFn: async () => {
      const { data, error } = await api.GET("/api/v1/usage");
      if (error !== undefined) throw new Error("Kullanım bilgisi alınamadı.");
      return data;
    },
  });
  const overviews = useTenderOverviews();

  return (
    <ShellFrame
      pathname={pathname}
      user={
        me.data === undefined
          ? null
          : {
              name: me.data.full_name ?? me.data.email,
              email: me.data.email,
              role: me.data.role,
            }
      }
      orgs={(memberships.data ?? []).map((org) => ({
        id: org.organization_id,
        name: org.organization_name,
        isActive: org.is_active,
      }))}
      quota={
        usage.data === undefined
          ? undefined
          : {
              planName: usage.data.plan_name,
              items: [
                { label: "Doküman", used: usage.data.documents.used, limit: usage.data.documents.limit },
                { label: "Sayfa", used: usage.data.pages.used, limit: usage.data.pages.limit },
              ],
            }
      }
      pendingDecisions={(overviews.data ?? []).reduce(
        (sum, item) => sum + item.finding_count - item.decided_count,
        0,
      )}
      onSwitchOrg={(id) => void switchOrg(id)}
      onLogout={() => void logout()}
    >
      {children}
    </ShellFrame>
  );
}
