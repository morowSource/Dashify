import * as React from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import {
  Activity, BarChart3, Gauge, LayoutDashboard, LayoutGrid, LogOut, Menu, RadioTower,
  Router, Server, Settings, Shield, Stethoscope, Users, Wifi, WifiOff, X, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { User } from "@/lib/types";
import { useMode } from "@/lib/mode";
import { useI18n } from "@/lib/i18n";

const nav = [
  { to: "/", key: "nav.dashboard", icon: LayoutDashboard, group: "main", always: true, mobile: true },
  { to: "/singbox", key: "nav.vpn", icon: Zap, group: "network", always: true, mobile: true },
  { to: "/network", key: "nav.network", icon: Router, group: "network", always: true, mobile: true },
  { to: "/analytics", key: "nav.analytics", icon: BarChart3, group: "network" },
  { to: "/diagnostics", key: "nav.diagnostics", icon: Stethoscope, group: "network" },
  { to: "/servers", key: "nav.servers", icon: Server, group: "manage" },
  { to: "/subscriptions", key: "nav.subscriptions", icon: RadioTower, group: "manage" },
  { to: "/adguard", key: "nav.adguard", icon: Shield, group: "manage" },
  { to: "/users", key: "nav.users", icon: Users, group: "manage", adminOnly: true },
  { to: "/settings", key: "nav.settings", icon: Settings, group: "system", always: true, mobile: true },
];
const GROUPS = ["main", "network", "manage", "system"];

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line-strong)] bg-[var(--surface-2)]">
        <Gauge size={18} className="text-[var(--accent)]" />
      </div>
      <div>
        <div className="text-[14px] font-semibold tracking-[-0.02em]">Dashify</div>
        <div className="text-[10px] text-[var(--dim)]">router control</div>
      </div>
    </div>
  );
}

export default function Layout({ user, online, onLogout }: { user: User; online: boolean; onLogout: () => void }) {
  const loc = useLocation();
  const { mode } = useMode();
  const { t, lang, setLang } = useI18n();
  const [allOpen, setAllOpen] = React.useState(false);
  const visible = nav.filter((n) => (mode === "advanced" || n.always) && (!("adminOnly" in n) || !n.adminOnly || user.role === "admin"));
  const primary = visible.filter((n) => "mobile" in n && n.mobile);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <aside className="hidden md:flex md:flex-col md:border-r md:border-[var(--line)] md:bg-[var(--bg)]/60 md:px-4 md:py-5">
        <Brand />
        <nav className="mt-8 space-y-1">
          {GROUPS.map((g) => {
            const items = visible.filter((n) => n.group === g);
            if (!items.length) return null;
            return (
              <div key={g} className="pb-2">
                <div className="px-3 pb-1 pt-2 text-[9.5px] uppercase tracking-[0.16em] text-[var(--dim)]">{t(`group.${g}`)}</div>
                {items.map((n) => (
                  <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition-colors",
                    isActive ? "bg-white/[0.06] text-[var(--text)]" : "text-[var(--muted)] hover:text-[var(--text)] hover:bg-white/[0.035]"
                  )}>
                    <n.icon size={16} /> {t(n.key)}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2.5 text-[11.5px] text-[var(--muted)]">
            {online ? <Wifi size={14} className="text-[var(--ok)]" /> : <WifiOff size={14} className="text-[var(--danger)]" />}
            {online ? "Роутер на связи" : "Нет связи"}
          </div>
          <div className="flex items-center justify-between rounded-xl px-3 py-2 text-[12px] text-[var(--muted)]">
            <span className="truncate">{user.username}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => setLang(lang === "ru" ? "en" : "ru")} className="rounded-lg px-1.5 py-1 text-[10px] font-semibold hover:bg-white/[0.06] hover:text-[var(--text)]" title="RU / EN">{lang.toUpperCase()}</button>
              <button onClick={onLogout} className="rounded-lg p-1.5 hover:bg-white/[0.06] hover:text-[var(--text)]" aria-label="Выйти"><LogOut size={15} /></button>
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--line)] bg-[var(--bg)]/80 px-4 py-3 backdrop-blur-xl md:hidden">
          <Brand />
          <div className="flex items-center gap-2 text-[11px] text-[var(--muted)]">
            <button onClick={() => setLang(lang === "ru" ? "en" : "ru")} className="rounded-lg px-1.5 py-1 text-[10px] font-semibold">{lang.toUpperCase()}</button>
            <span className={cn("h-1.5 w-1.5 rounded-full", online ? "bg-[var(--ok)]" : "bg-[var(--danger)]")} />
          </div>
        </header>

        <motion.main key={loc.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className="mx-auto w-full max-w-[1400px] px-4 pb-24 pt-5 md:px-8 md:pb-12 md:pt-8">
          <Outlet />
        </motion.main>

        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--bg)]/95 px-2 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl md:hidden">
          <div className="grid grid-cols-5">
            {primary.slice(0, 4).map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => cn(
                "flex flex-col items-center gap-1 rounded-xl py-2 text-[9px]",
                isActive ? "text-[var(--accent)]" : "text-[var(--dim)]"
              )}>
                <n.icon size={19} /> {t(n.key)}
              </NavLink>
            ))}
            <button onClick={() => setAllOpen(true)} className="flex flex-col items-center gap-1 rounded-xl py-2 text-[9px] text-[var(--dim)]">
              <LayoutGrid size={19} /> {t("nav.all")}
            </button>
          </div>
        </nav>
      </div>

      {allOpen && (
        <div className="fixed inset-0 z-[60] flex items-end bg-black/60 p-3 backdrop-blur-sm md:hidden" onClick={() => setAllOpen(false)}>
          <div className="card max-h-[78vh] w-full overflow-auto p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <div className="text-[14px] font-semibold">{t("nav.all")}</div>
              <button onClick={() => setAllOpen(false)} className="rounded-lg p-1.5 text-[var(--dim)]"><X size={16} /></button>
            </div>
            <div className="space-y-3">
              {GROUPS.map((g) => {
                const items = visible.filter((n) => n.group === g);
                if (!items.length) return null;
                return (
                  <div key={g}>
                    <div className="mb-1 text-[9.5px] uppercase tracking-[0.16em] text-[var(--dim)]">{t(`group.${g}`)}</div>
                    <div className="grid grid-cols-2 gap-2">
                      {items.map((n) => (
                        <NavLink key={n.to} to={n.to} end={n.to === "/"} onClick={() => setAllOpen(false)}
                          className={({ isActive }) => cn("flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-3 text-[12px]", isActive ? "text-[var(--accent)]" : "text-[var(--muted)]")}>
                          <n.icon size={16} /> {t(n.key)}
                        </NavLink>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
