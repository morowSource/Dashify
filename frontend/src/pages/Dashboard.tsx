import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronRight, Cpu, Database, Gauge, MemoryStick, RefreshCw, Server, Timer } from "lucide-react";
import { animate } from "animejs";
import { api } from "@/lib/api";
import { bytes, bps, cn, pct } from "@/lib/utils";
import { usePolling } from "@/lib/hooks";
import type { Server as S, Status, TrafficLive } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Progress, Section, Skeleton } from "@/components/ui";
import { BklitChart, Sparkline } from "@/components/BklitChart";
import MetricCard, { type MetricPoint } from "@/components/kokonut/MetricCard";
import { StatusIsland } from "@/components/kokonut/StatusIsland";

function MemoryMeter({ value }: { value: number }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!ref.current) return;
    animate(ref.current, { width: `${Math.max(1, Math.min(100, value))}%`, duration: 650, ease: "outExpo" });
  }, [value]);
  return <div className="h-full rounded-full bg-[var(--accent)]" ref={ref} style={{ width: "0%" }} />;
}

function StatCard({ label, value, hint, icon, accent }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ReactNode; accent?: boolean }) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between">
        <div className="text-[10.5px] uppercase tracking-[0.14em] text-[var(--dim)]">{label}</div>
        {icon && <div className={cn("rounded-lg border border-[var(--line)] p-1.5", accent ? "text-[var(--accent)]" : "text-[var(--muted)]")}>{icon}</div>}
      </div>
      <div className="mt-2 text-[24px] font-semibold leading-none tracking-[-0.03em]">{value}</div>
      {hint && <div className="mt-1.5 text-[11.5px] text-[var(--dim)]">{hint}</div>}
    </Card>
  );
}

function buildDaily(points: { ts: string; rx: number; tx: number }[], days = 30): MetricPoint[] {
  const map = new Map<string, { rx: number; tx: number }>();
  for (const p of points) {
    const d = p.ts.slice(0, 10);
    const cur = map.get(d) ?? { rx: 0, tx: 0 };
    cur.rx += p.rx; cur.tx += p.tx;
    map.set(d, cur);
  }
  const out: MetricPoint[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now); d.setDate(now.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const v = map.get(key) ?? { rx: 0, tx: 0 };
    out.push({ date: key, parts: [Math.round(v.rx), Math.round(v.tx)] });
  }
  return out;
}

export default function Dashboard() {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [live, setLive] = React.useState<TrafficLive | null>(null);
  const [servers, setServers] = React.useState<S[]>([]);
  const [history, setHistory] = React.useState<{ ts: string; rx: number; tx: number }[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  usePolling(async () => setStatus(await api.status()), 5000);
  usePolling(async () => {
    const l = await api.trafficLive();
    setLive(l);
    setHistory((old) => {
      const next = [...old, { ts: l.points.at(-1)?.ts ?? new Date().toISOString(), rx: l.rx_bps, tx: l.tx_bps }];
      return next.slice(-60);
    });
  }, 3000);
  React.useEffect(() => {
    api.servers("", "", 0, 5).then((r) => setServers(r.items)).catch(() => {});
  }, []);

  const select = async (id: number) => {
    setBusy(true); setErr(null);
    try { const r = await api.selectServer(id); if (!r.ok) throw new Error(r.error ?? "Не удалось выбрать"); setStatus(await api.status()); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  const memUsed = status ? Math.max(0, status.mem_total_kb - status.mem_available_kb) : 0;
  const memPct = status && status.mem_total_kb ? (memUsed / status.mem_total_kb) * 100 : 0;
  const daily = buildDaily(history, 30);
  const uptime = status ? `${Math.floor(status.uptime_sec / 86400)}д ${Math.floor((status.uptime_sec % 86400) / 3600)}ч` : "—";

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Обзор</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">Состояние туннеля, трафик и быстрый доступ к серверам.</p>
        </div>
        <div className="flex items-center gap-2">
          {status?.singbox_running ? <Badge tone="ok">sing-box запущен</Badge> : <Badge tone="danger">sing-box не отвечает</Badge>}
          {status?.usb_mounted ? <Badge tone="accent">USB</Badge> : <Badge>без USB</Badge>}
        </div>
      </div>

      {status && (
        <StatusIsland
          tasks={[{
            id: "vpn",
            label: status.singbox_running ? "VPN активен" : "VPN не отвечает",
            detail: status.active_server ?? (status.singbox_running ? "сервер не выбран" : "проверьте sing-box"),
            status: status.singbox_running ? "done" : "error",
          }]}
          dismissAfter={9999999}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Активный сервер" value={status?.active_server ?? "не выбран"} hint={status?.clash_api ? "Clash API доступен" : "Clash API не включён"} icon={<Gauge size={15} />} accent />
        <StatCard label="Аптайм" value={uptime} hint={status ? `load ${status.load1.toFixed(2)}` : "—"} icon={<Timer size={15} />} />
        <StatCard label="Память" value={status ? `${pct(memPct)}` : "—"} hint={status ? `${bytes(memUsed * 1024)} из ${bytes(status.mem_total_kb * 1024)}` : "—"} icon={<MemoryStick size={15} />} />
        <StatCard label="Сейчас" value={live ? bps(live.rx_bps) : "—"} hint={live ? `↑ ${bps(live.tx_bps)}` : "—"} icon={<ArrowDown size={15} />} />
      </div>

      <Section title="Трафик" hint="Живой график, последние 60 замеров" right={<Badge tone="neutral">{status?.hostname ?? "router"}</Badge>}>
        <div className="grid gap-3 xl:grid-cols-[1.5fr_1fr]">
          <Card className="p-4">
            {history.length < 2 ? <Skeleton className="h-[240px]" /> : <BklitChart data={history} height={240} />}
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--line)] pt-3">
              <div>
                <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><ArrowDown size={12} className="text-[var(--accent)]" /> Download</div>
                <div className="mono mt-1 text-[22px] font-semibold tracking-[-0.03em]">{live ? bps(live.rx_bps) : "—"}</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><ArrowUp size={12} /> Upload</div>
                <div className="mono mt-1 text-[22px] font-semibold tracking-[-0.03em]">{live ? bps(live.tx_bps) : "—"}</div>
              </div>
            </div>
          </Card>
          <MetricCard
            label="Трафик за 30 дней"
            segments={["RX", "TX"]}
            data={daily}
            periods={[7, 30]}
            defaultPeriod={7}
            format="number"
          />
        </div>
      </Section>

      <Section
        title="Серверы"
        hint="Быстрый выбор из подписки"
        right={<Link to="/servers" className="text-[12px] text-[var(--accent)]">Все серверы <ChevronRight size={13} className="inline" /></Link>}
      >
        {servers.length === 0 ? (
          <EmptyState title="Серверов пока нет" description="Добавьте подписку — серверы появятся здесь." action={<Link to="/subscriptions"><Button size="sm">Добавить подписку</Button></Link>} />
        ) : (
          <Card className="divide-y divide-[var(--line)] overflow-hidden">
            {servers.map((s) => (
              <div key={s.id} className="flex items-center gap-3 px-4 py-3">
                <div className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--line)] bg-white/[0.02]"><Server size={14} className="text-[var(--muted)]" /></div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{s.tag}</div>
                  <div className="mono truncate text-[10.5px] text-[var(--dim)]">{s.kind} · {s.host}:{s.port}</div>
                </div>
                {s.latency_ms != null && <Badge tone={s.latency_ms < 120 ? "ok" : s.latency_ms < 300 ? "warn" : "danger"}>{s.latency_ms} ms</Badge>}
                <button disabled={busy} onClick={() => select(s.id)} className="rounded-lg border border-[var(--line)] px-2.5 py-1 text-[11px] text-[var(--muted)] hover:border-[var(--line-strong)] hover:text-[var(--text)] disabled:opacity-50">Выбрать</button>
              </div>
            ))}
          </Card>
        )}
        {err && <div className="text-[12px] text-[var(--danger)]">{err}</div>}
      </Section>

      <div className="grid gap-3 md:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><MemoryStick size={13} /> RAM</div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-[20px] font-semibold">{status ? pct(memPct) : "—"}</span><span className="text-[11px] text-[var(--dim)]">использовано</span></div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><MemoryMeter value={memPct} /></div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><Database size={13} /> Подписки</div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-[20px] font-semibold">{status?.subscription_count ?? "—"}</span><span className="text-[11px] text-[var(--dim)]">активных</span></div>
          <div className="mt-1 text-[11.5px] text-[var(--muted)]">{status?.server_count ?? 0} серверов в базе</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><Cpu size={13} /> Система</div>
          <div className="mt-3 text-[12px] text-[var(--muted)]">{status?.kernel ?? "—"}</div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--dim)]"><RefreshCw size={11} /> обновление каждые 5 сек</div>
        </Card>
      </div>
    </div>
  );
}
