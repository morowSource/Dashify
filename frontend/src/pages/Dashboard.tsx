import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronRight, Cpu, Database, Gauge, MemoryStick, RefreshCw, Server, Timer, Wifi } from "lucide-react";
import { animate } from "animejs";
import { api } from "@/lib/api";
import { bytes, bps, cn, pct } from "@/lib/utils";
import { usePolling } from "@/lib/hooks";
import type { Server as S, Status, TrafficLive, WifiSecret } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Modal, Section, Skeleton, Spinner } from "@/components/ui";
import { BklitChart } from "@/components/BklitChart";
import { QRCodeSVG } from "qrcode.react";
import { StatusIsland } from "@/components/kokonut/StatusIsland";
import { useI18n } from "@/lib/i18n";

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

export default function Dashboard() {
  const { lang } = useI18n();
  const [status, setStatus] = React.useState<Status | null>(null);
  const [live, setLive] = React.useState<TrafficLive | null>(null);
  const [servers, setServers] = React.useState<S[]>([]);
  const [wifiOpen, setWifiOpen] = React.useState(false);
  const [wifi, setWifi] = React.useState<WifiSecret | null>(null);
  const [wifiLoading, setWifiLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  usePolling(async () => setStatus(await api.status()), 5000);
  usePolling(async () => {
    const l = await api.trafficLive();
    setLive(l);
  }, 3000);
  React.useEffect(() => {
    api.servers("", "", 0, 5).then((r) => setServers(r.items)).catch(() => {});
  }, []);

  const select = async (id: number) => {
    setBusy(true); setErr(null);
    try { const r = await api.selectServer(id); if (!r.ok) throw new Error(r.error ?? (lang === "en" ? "Could not select" : "Не удалось выбрать")); setStatus(await api.status()); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  const openWifi = async () => {
    setWifiOpen(true);
    if (wifi) return;
    setWifiLoading(true);
    try { setWifi(await api.wifiSecret()); } catch {}
    finally { setWifiLoading(false); }
  };

  const memUsed = status ? Math.max(0, status.mem_total_kb - status.mem_available_kb) : 0;
  const memPct = status && status.mem_total_kb ? (memUsed / status.mem_total_kb) * 100 : 0;
  const uptime = status ? (lang === "en"
    ? `${Math.floor(status.uptime_sec / 86400)}d ${Math.floor((status.uptime_sec % 86400) / 3600)}h`
    : `${Math.floor(status.uptime_sec / 86400)}д ${Math.floor((status.uptime_sec % 86400) / 3600)}ч`) : "—";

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
        <StatCard label="Память" value={status ? `${pct(memPct)}` : "—"} hint={status ? `${bytes(memUsed * 1024)} ${lang === "en" ? "of" : "из"} ${bytes(status.mem_total_kb * 1024)}` : "—"} icon={<MemoryStick size={15} />} />
        <StatCard label="Сейчас" value={live ? bps(live.rx_bps) : "—"} hint={live ? `↑ ${bps(live.tx_bps)}` : "—"} icon={<ArrowDown size={15} />} />
      </div>

      <Section title="Скорость" hint="Живой график, последние 60 замеров" right={<Badge tone="neutral">{status?.hostname ?? "router"}</Badge>}>
        <Card className="p-4">
          {!live || live.points.length < 2 ? <Skeleton className="h-[240px]" /> : <BklitChart data={live.points.slice(-60)} height={240} />}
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

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><MemoryStick size={13} /> RAM</div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-[20px] font-semibold">{status ? pct(memPct) : "—"}</span><span className="text-[11px] text-[var(--dim)]">использовано</span></div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><MemoryMeter value={memPct} /></div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><Database size={13} /> Подписки</div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-[20px] font-semibold">{status?.subscription_count ?? "—"}</span><span className="text-[11px] text-[var(--dim)]">{lang === "en" ? "active" : "активных"}</span></div>
          <div className="mt-1 text-[11.5px] text-[var(--muted)]">{status?.server_count ?? 0} {lang === "en" ? "servers in the database" : "серверов в базе"}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><Cpu size={13} /> Система</div>
          <div className="mt-3 text-[12px] text-[var(--muted)]">{status?.kernel ?? "—"}</div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--dim)]"><RefreshCw size={11} /> {lang === "en" ? "updates every 5 s" : "обновление каждые 5 сек"}</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.12em] text-[var(--dim)]"><Wifi size={13} /> Wi-Fi доступ</div>
          <div className="mt-3 text-[12px] text-[var(--muted)]">Пароль и QR для 2.4 и 5 ГГц.</div>
          <Button size="sm" variant="secondary" className="mt-3" onClick={openWifi}>Показать пароль и QR</Button>
        </Card>
      </div>

      {wifiOpen && (
        <Modal open onClose={() => setWifiOpen(false)} title="Wi-Fi доступ">
          {wifiLoading || !wifi ? <div className="flex items-center gap-2 text-[12px] text-[var(--muted)]"><Spinner /> читаю MIB…</div> : (
            <div className="grid gap-4 sm:grid-cols-2">
              {[{band:"2.4 ГГц", ssid:wifi.ssid_24, psk:wifi.psk_24},{band:"5 ГГц", ssid:wifi.ssid_5, psk:wifi.psk_5}].map((x) => (
                <div key={x.band} className="space-y-2 rounded-xl border border-[var(--line)] p-3">
                  <div className="text-[12px] font-medium">{x.band}</div>
                  <div className="mono break-all text-[11px] text-[var(--muted)]">{x.ssid}</div>
                  <div className="mono break-all text-[13px] text-[var(--accent)]">{x.psk || "без пароля"}</div>
                  {x.psk && <div className="mx-auto w-fit rounded-lg bg-white p-2"><QRCodeSVG value={`WIFI:T:WPA;S:${x.ssid};P:${x.psk};;`} size={150} bgColor="#ffffff" fgColor="#0a0c10" /></div>}
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
