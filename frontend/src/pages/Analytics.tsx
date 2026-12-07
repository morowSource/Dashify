import * as React from "react";
import { Link } from "react-router-dom";
import { Activity, ArrowDown, ArrowUp, BarChart3, Cpu, Gauge, Globe, MemoryStick, Users, Wifi } from "lucide-react";
import { api } from "@/lib/api";
import { bytes, bps, cn, pct, volume, type VolumeUnit } from "@/lib/utils";
import { useAsync } from "@/lib/hooks";
import type { PanelData, Server, Status, TrafficPoint } from "@/lib/types";
import { Badge, Card, Section, Select, Skeleton, Spinner } from "@/components/ui";
import { BklitChart } from "@/components/BklitChart";

const RANGES = [
  { hours: 1, label: "1 час" }, { hours: 24, label: "24 ч" },
  { hours: 168, label: "7 дней" }, { hours: 720, label: "30 дней" },
];

function Bars({ title, rows, suffix }: { title: string; rows: { label: string; value: number }[]; suffix?: (v: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card className="p-4">
      <div className="text-[12px] font-medium">{title}</div>
      <div className="mt-3 space-y-2">
        {rows.length === 0 ? <div className="text-[11px] text-[var(--dim)]">нет данных</div> : rows.map((r) => (
          <div key={r.label} className="flex items-center gap-2">
            <span className="w-32 truncate text-[10.5px] text-[var(--muted)]">{r.label}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></div>
            <span className="mono w-20 text-right text-[10px] text-[var(--dim)]">{suffix ? suffix(r.value) : r.value}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function Analytics() {
  const [hours, setHours] = React.useState(24);
  const [unit, setUnit] = React.useState<VolumeUnit>(() => (localStorage.getItem("dashify_volume_unit") as VolumeUnit) || "auto");
  const { data: hist, loading } = useAsync<{ points: TrafficPoint[]; clients: { ip: string; rx: number; tx: number }[] }>(() => api.trafficHistory(hours), [hours]);
  const { data: status } = useAsync<Status>(() => api.status(), []);
  const { data: panel } = useAsync<PanelData>(() => api.panel(), []);
  const { data: servers } = useAsync<{ items: Server[]; total: number }>(() => api.servers("", "", 0, 200), []);
  const setU = (u: VolumeUnit) => { localStorage.setItem("dashify_volume_unit", u); setUnit(u); };

  const points = hist?.points ?? [];
  const clients = hist?.clients ?? [];
  const totalRx = points.reduce((a, p) => a + p.rx * 300, 0);
  const totalTx = points.reduce((a, p) => a + p.tx * 300, 0);
  const withLat = (servers?.items ?? []).filter((s) => s.latency_ms != null).sort((a, b) => (a.latency_ms! - b.latency_ms!)).slice(0, 8);
  const memUsed = status ? Math.max(0, status.mem_total_kb - status.mem_available_kb) : 0;
  const memPct = status && status.mem_total_kb ? (memUsed / status.mem_total_kb) * 100 : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Аналитика</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">Трафик, клиенты, задержки, система и GPON.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="neutral">{points.length} точек</Badge>
          <Link to="/singbox" className="text-[12px] text-[var(--accent)]">VPN →</Link>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[12px] font-medium"><BarChart3 size={15} /> Трафик за период</div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-xl border border-[var(--line)] p-1">
              {RANGES.map((r) => <button key={r.hours} onClick={() => setHours(r.hours)} className={cn("rounded-lg px-2.5 py-1 text-[11px]", hours === r.hours ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-[var(--muted)]")}>{r.label}</button>)}
            </div>
            <Select value={unit} onChange={(e) => setU(e.target.value as VolumeUnit)} className="h-8 text-[11px]">
              <option value="auto">Авто</option><option value="MB">MB</option><option value="GB">GB</option><option value="TB">TB</option>
            </Select>
          </div>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="flex items-baseline justify-between rounded-xl border border-[var(--line)] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><ArrowDown size={12} className="text-[var(--accent)]" /> Объём RX</span>
            <span className="mono text-[16px] font-semibold">{volume(totalRx, unit)}</span>
          </div>
          <div className="flex items-baseline justify-between rounded-xl border border-[var(--line)] px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><ArrowUp size={12} /> Объём TX</span>
            <span className="mono text-[16px] font-semibold">{volume(totalTx, unit)}</span>
          </div>
        </div>
        <div className="mt-4">{loading ? <Skeleton className="h-[240px]" /> : points.length < 2 ? <div className="py-10 text-center text-[12px] text-[var(--dim)]">мало данных</div> : <BklitChart data={points} height={240} />}</div>
      </Card>

      <div className="grid gap-3 xl:grid-cols-2">
        <Bars title="Топ клиентов" rows={clients.slice(0, 10).map((c) => ({ label: c.ip, value: c.rx, tx: c.tx } as any)).map((c) => ({ label: c.label, value: c.value }))} suffix={(v) => bytes(v)} />
        <Bars title="Задержки серверов" rows={withLat.map((s) => ({ label: s.tag, value: s.latency_ms! }))} suffix={(v) => `${v} ms`} />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><MemoryStick size={12} /> RAM</div>
          <div className="mt-2 flex items-baseline justify-between"><span className="text-[22px] font-semibold">{pct(memPct)}</span><span className="text-[10px] text-[var(--dim)]">{bytes(memUsed * 1024)}</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${memPct}%` }} /></div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><Cpu size={12} /> Load1</div>
          <div className="mono mt-2 text-[22px] font-semibold">{status?.load1.toFixed(2) ?? "—"}</div>
          <div className="mt-2 text-[10.5px] text-[var(--dim)]">{status?.kernel?.slice(0, 48) ?? "—"}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><Users size={12} /> Серверов</div>
          <div className="mono mt-2 text-[22px] font-semibold">{status?.server_count ?? 0}</div>
          <div className="mt-2 text-[10.5px] text-[var(--dim)]">{status?.subscription_count ?? 0} подписок</div>
        </Card>
      </div>

      <Section title="GPON" hint="Модель, режим и скорость; оптика зависит от прошивки">
        <Card className="p-4">
          <div className="grid gap-x-6 sm:grid-cols-2">
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">Модель</span><span className="mono">{panel?.gpon.model ?? "—"}</span></div>
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">PON mode</span><span className="mono">{panel?.gpon.mode ?? "—"}</span></div>
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">PON speed</span><span className="mono">{panel?.gpon.speed ?? "—"}</span></div>
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">OLT mode</span><span className="mono">{panel?.gpon.olt_mode ?? "—"}</span></div>
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">Vendor</span><span className="mono">{panel?.gpon.vendor ?? "—"}</span></div>
            <div className="flex justify-between border-b border-[var(--line)] py-2 text-[11.5px]"><span className="text-[var(--muted)]">SN</span><span className="mono">{panel?.gpon.sn ?? "—"}</span></div>
          </div>
          <div className="mt-3 text-[10.5px] text-[var(--dim)]">Оптические RX/TX power и температура в этом стоке через OMCI/MIB не отдаются; графики появятся, если найдём вендорский источник.</div>
        </Card>
      </Section>

      <div className="flex flex-wrap gap-2 text-[11px] text-[var(--dim)]">
        <span className="inline-flex items-center gap-1"><Wifi size={12} /> live {status?.singbox_running ? "VPN" : "VPN off"}</span>
        <span className="inline-flex items-center gap-1"><Gauge size={12} /> load {status?.load1.toFixed(2)}</span>
        <span className="inline-flex items-center gap-1"><Globe size={12} /> {status?.hostname}</span>
      </div>
    </div>
  );
}
