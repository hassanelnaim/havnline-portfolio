"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { LogOut, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/app/actions/auth";
import { LogoMark } from "@/components/brand/logo";
import { ToastProvider } from "@/components/ui/toast";
import { initials } from "@/lib/format";

export interface NavItem { href: string; label: string; icon: ReactNode; }
export interface NavGroup { label: string; items: NavItem[] }

function NavLinks({ groups, pathname, onNavigate }: { groups: NavGroup[]; pathname: string; onNavigate?: () => void }) {
  const home = groups[0]?.items[0]?.href;
  return (
    <nav className="space-y-5 px-3" aria-label="Main">
      {groups.map((g) => (
        <div key={g.label}>
          <div className="px-3 pb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#8A93A6]">{g.label}</div>
          <div className="space-y-0.5">
            {g.items.map((item) => {
              const active = item.href === home ? pathname === item.href : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                    active ? "bg-brand text-white shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]" : "text-[#B8C0D0] hover:bg-white/5 hover:text-white"
                  )}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand({ roleLabel }: { roleLabel: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark className="h-9 w-9" />
      <div>
        <div className="font-display text-[15px] font-semibold tracking-tight text-white">HavnLine</div>
        <div className="text-[11.5px] text-[#8A90A0]">{roleLabel}</div>
      </div>
    </div>
  );
}

function UserCard({ userName, userDetail }: { userName: string; userDetail?: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-ink-soft p-2.5 ring-1 ring-white/5">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand/20 text-[12px] font-semibold text-[#BFD3FB]">{initials(userName)}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium text-white">{userName}</div>
        {userDetail && <div className="truncate text-[11.5px] text-[#8A93A6]">{userDetail}</div>}
      </div>
      <form action={signOutAction}>
        <button type="submit" className="rounded-md p-1.5 text-[#8A90A0] hover:bg-white/5 hover:text-white" aria-label="Log out" title="Log out"><LogOut className="h-4 w-4" /></button>
      </form>
    </div>
  );
}

/** Same frame as the main HavnLine dashboard: dark sidebar on desktop, a slide-out menu on phones. */
export function DashboardShell({ groups, roleLabel, userName, userDetail, children }: { groups: NavGroup[]; roleLabel: string; userName: string; userDetail?: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  return (
    <ToastProvider>
      <div className="min-h-screen bg-paper">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-[13px] focus:font-medium focus:text-ink focus:shadow-popover">Skip to content</a>

        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-ink py-6 lg:flex">
          <div className="mb-7 px-5"><Brand roleLabel={roleLabel} /></div>
          <NavLinks groups={groups} pathname={pathname} />
          <div className="mt-auto px-3 pt-4"><UserCard userName={userName} userDetail={userDetail} /></div>
        </aside>

        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="-ml-1 rounded-md p-1 text-text-muted" aria-label="Open menu" data-testid="open-menu"><Menu className="h-5 w-5" /></button>
          <Link href={groups[0]?.items[0]?.href || "/"} className="flex items-center gap-2">
            <LogoMark className="h-7 w-7" />
            <span className="font-display text-[14px] font-semibold text-ink">HavnLine</span>
          </Link>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-brand-dark">{initials(userName)}</div>
        </header>

        {open && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-ink py-6 shadow-popover">
              <div className="mb-7 flex items-center justify-between px-5">
                <Brand roleLabel={roleLabel} />
                <button onClick={() => setOpen(false)} className="rounded-md p-1 text-white" aria-label="Close menu"><X className="h-5 w-5" /></button>
              </div>
              <NavLinks groups={groups} pathname={pathname} onNavigate={() => setOpen(false)} />
              <div className="mt-auto px-3 pt-4"><UserCard userName={userName} userDetail={userDetail} /></div>
            </div>
          </div>
        )}

        <div className="lg:pl-64">
          <main id="main-content" className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
