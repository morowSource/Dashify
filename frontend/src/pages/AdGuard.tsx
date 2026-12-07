import * as React from "react";
import { AlertCircle, Shield, ShieldCheck, ShieldOff } from "lucide-react";
import { api } from "@/lib/api";
import type { AdGuardStatus } from "@/lib/types";
import { pct } from "@/lib/utils";
import { Badge, Card, EmptyState, Spinner, Switch } from "@/components/ui";
import { useAsync } from "@/lib/hooks";

export default function AdGuard() {
  const { data, error, loading, refresh } = useAsync<AdGuardStatus>(() => api.adguard(), []);
  const [enabled, setEnabled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  React.useEffect(() => { if (data?.filtering_enabled != null) setEnabled(data.filtering_enabled); }, [data]);

  const toggle = async (v: boolean) => {
    setEnabled(v); setBusy(true); setMsg(null);
    try {
      const r = await api.adguardToggle(v);
      if (!r.ok) throw new Error(r.error ?? "Ошибка AdGuard");
      refresh();
    } catch (e: any) { setEnabled(!v); setMsg(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="flex items-center gap-3 text-[13px] text-[var(--muted)]"><Spinner /> Проверяю AdGuard…</div>;
  if (error) return <div className="rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[12px] text-[var(--danger)]">{error}</div>;

  if (!data?.configured) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">AdGuard Home</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">DNS-фильтрация, статистика и управление по API.</p>
        </div>
        <EmptyState
          title="AdGuard Home не настроен"
          description="Укажите URL и учётные данные AdGuard Home в настройках. Панель не встраивает AGH — она управляет уже установленным экземпляром по API."
          action={<div className="flex items-center gap-2 text-[11px] text-[var(--dim)]"><AlertCircle size={13} /> Settings → AdGuard</div>}
        />
      </div>
    );
  }

  if (!data.ok) {
    return (
      <div className="space-y-6">
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">AdGuard Home</h1>
        <EmptyState title="AdGuard не отвечает" description={data.error ?? "Проверьте URL и доступность API."} action={<button onClick={refresh} className="text-[12px] text-[var(--accent)]">Повторить</button>} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">AdGuard Home</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">v{data.version ?? "—"} · управление фильтрацией по API</p>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={enabled ? "ok" : "warn"}>{enabled ? "фильтрация включена" : "фильтрация выключена"}</Badge>
          <Switch checked={enabled} onChange={toggle} label="Фильтрация AdGuard" />
        </div>
      </div>
      {busy && <div className="text-[11px] text-[var(--dim)]">Применяю…</div>}
      {msg && <div className="text-[12px] text-[var(--danger)]">{msg}</div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><Shield size={12} /> Запросы</div>
          <div className="mono mt-2 text-[24px] font-semibold">{data.queries ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><ShieldOff size={12} /> Заблокировано</div>
          <div className="mono mt-2 text-[24px] font-semibold">{data.blocked ?? 0}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><ShieldCheck size={12} /> Доля блокировок</div>
          <div className="mono mt-2 text-[24px] font-semibold">{data.blocked_ratio != null ? pct(data.blocked_ratio * 100) : "—"}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><Shield size={12} /> Среднее время</div>
          <div className="mono mt-2 text-[24px] font-semibold">{data.avg_processing_ms != null ? `${Math.round(data.avg_processing_ms)} ms` : "—"}</div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="border-b border-[var(--line)] px-4 py-3 text-[12px] font-medium">Топ клиентов</div>
        {(() => {
          const top = data.top_clients ?? [];
          if (!top.length) return <div className="px-4 py-8 text-center text-[12px] text-[var(--dim)]">Нет данных</div>;
          const max = Math.max(1, ...top.map((c) => c.count));
          return top.slice(0, 10).map((c) => (
            <div key={c.name} className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-2.5 last:border-0">
              <span className="mono w-40 truncate text-[11.5px] text-[var(--muted)]">{c.name}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${(c.count / max) * 100}%` }} /></div>
              <span className="mono w-16 text-right text-[11px] text-[var(--dim)]">{c.count}</span>
            </div>
          ));
        })()}
      </Card>

      <div className="text-[10.5px] text-[var(--dim)]">Управление: включение/выключение фильтрации, статистика, топ клиентов. Фильтры и upstreams меняются на стороне AdGuard Home.</div>
    </div>
  );
}
