import * as React from "react";
import { ArrowDown, ArrowUp, Users } from "lucide-react";
import { api } from "@/lib/api";
import { bps, bytes } from "@/lib/utils";
import { usePolling } from "@/lib/hooks";
import type { TrafficLive, TrafficPoint } from "@/lib/types";
import { Card, EmptyState, Skeleton } from "@/components/ui";
import { BklitChart } from "@/components/BklitChart";

const RANGES = [
  { hours: 1, label: "1 час" },
  { hours: 24, label: "24 часа" },
  { hours: 168, label: "7 дней" },
  { hours: 720, label: "30 дней" },
];

export default function Traffic() {
  const [hours, setHours] = React.useState(24);
  const [points, setPoints] = React.useState<TrafficPoint[]>([]);
  const [clients, setClients] = React.useState<{ ip: string; rx: number; tx: number }[]>([]);
  const [live, setLive] = React.useState<TrafficLive | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setLoading(true);
    api.trafficHistory(hours)
      .then((r) => { setPoints(r.points); setClients(r.clients); setError(null); })
      .catch((e) => setError(e?.message ?? String(e)))
      .finally(() => setLoading(false));
  }, [hours]);

  usePolling(async () => setLive(await api.trafficLive()), 3000);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Трафик</h1>
        <p className="mt-1 text-[12.5px] text-[var(--muted)]">История из SQLite на USB и текущая нагрузка по клиентам.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><ArrowDown size={12} className="text-[var(--accent)]" /> Сейчас вниз</div>
          <div className="mono mt-2 text-[26px] font-semibold tracking-[-0.03em]">{live ? bps(live.rx_bps) : "—"}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]"><ArrowUp size={12} /> Сейчас вверх</div>
          <div className="mono mt-2 text-[26px] font-semibold tracking-[-0.03em]">{live ? bps(live.tx_bps) : "—"}</div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13px] font-medium">График</div>
          <div className="flex gap-1 rounded-xl border border-[var(--line)] p-1">
            {RANGES.map((r) => (
              <button key={r.hours} onClick={() => setHours(r.hours)}
                className={`rounded-lg px-2.5 py-1 text-[11px] transition-colors ${hours === r.hours ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-[var(--muted)] hover:text-[var(--text)]"}`}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4">
          {loading ? <Skeleton className="h-[260px]" /> : points.length < 2 ? <EmptyState title="Данных пока нет" description="История появится после нескольких замеров." /> : <BklitChart data={points} height={260} />}
        </div>
      </Card>

      {error && <div className="rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[12px] text-[var(--danger)]">{error}</div>}

      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--line)] px-4 py-3 text-[12px] font-medium"><Users size={14} /> Топ клиентов</div>
        {clients.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px] text-[var(--dim)]">Нет данных по клиентам</div>
        ) : (
          <div className="divide-y divide-[var(--line)]">
            {clients.slice(0, 20).map((c) => (
              <div key={c.ip} className="flex items-center gap-3 px-4 py-2.5">
                <span className="mono w-32 shrink-0 text-[11.5px] text-[var(--muted)]">{c.ip}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(100, (c.rx / Math.max(1, clients[0].rx)) * 100)}%` }} />
                </div>
                <span className="mono w-24 text-right text-[11px] text-[var(--dim)]">↓ {bytes(c.rx)}</span>
                <span className="mono w-24 text-right text-[11px] text-[var(--dim)]">↑ {bytes(c.tx)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
