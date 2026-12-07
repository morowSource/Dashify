import * as React from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import Layout from "@/components/Layout";
import Dashboard from "@/pages/Dashboard";
import Servers from "@/pages/Servers";
import Subscriptions from "@/pages/Subscriptions";
import Traffic from "@/pages/Traffic";
import AdGuard from "@/pages/AdGuard";
import SettingsPage from "@/pages/Settings";
import Singbox from "@/pages/Singbox";
import Network from "@/pages/Network";
import Analytics from "@/pages/Analytics";
import Diagnostics from "@/pages/Diagnostics";
import Users from "@/pages/Users";
import type { Me } from "@/lib/types";
import { useMode } from "@/lib/mode";

export default function App() {
  const [me, setMe] = React.useState<Me | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const nav = useNavigate();
  const { setMode } = useMode();

  React.useEffect(() => {
    api.me().then((m) => { api.setCsrf(m.csrf); setMe(m); if (!localStorage.getItem("dashify_mode")) setMode(m.mode); }).catch((e) => setError(e?.message ?? "auth"));
  }, []);

  if (error) return <div className="grid min-h-dvh place-items-center text-[13px] text-[var(--muted)]">Нет доступа. <a className="ml-1 text-[var(--accent)]" href="/login">Войти</a></div>;
  if (!me) return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex items-center gap-3 text-[13px] text-[var(--muted)]">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--line-strong)] border-t-[var(--accent)]" />
        Dashify загружается…
      </div>
    </div>
  );

  const logout = async () => {
    try { await api.logout(); } catch {}
    nav("/login");
    location.href = "/login";
  };

  return (
    <Routes>
      <Route element={<Layout user={me.user} online={true} onLogout={logout} />}>
        <Route index element={<Dashboard />} />
        <Route path="singbox" element={<Singbox />} />
        <Route path="network" element={<Network />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="diagnostics" element={<Diagnostics />} />
        <Route path="users" element={<Users />} />
        <Route path="servers" element={<Servers />} />
        <Route path="subscriptions" element={<Subscriptions />} />
        <Route path="traffic" element={<Traffic />} />
        <Route path="adguard" element={<AdGuard />} />
        <Route path="settings" element={<SettingsPage user={me.user} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
