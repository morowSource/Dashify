import * as React from "react";
import {
  Check, ChevronDown, Gauge, ListFilter, Loader2, Plus, Power,
  PowerOff, RefreshCw, RotateCcw, Search, Server as ServerIcon, Settings2,
  ShieldCheck, Terminal, Trash2, Wrench, X, Zap,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Server, Settings, Status } from "@/lib/types";
import { bps, cn } from "@/lib/utils";
import { usePolling } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { BklitChart } from "@/components/BklitChart";
import { VpnSubscriptions } from "@/components/VpnSubscriptions";
import { Badge, Button, Card, EmptyState, Input, Label, Modal, Section, Select, Skeleton, Spinner, Switch } from "@/components/ui";

type Action = "connect" | "disconnect" | "restart" | "apply" | "validate" | "repair" | "select" | "add" | "save" | "delete" | null;

function matchesActive(s: Server, active: string | null) {
  if (!active) return false;
  return active === `${s.tag}#${s.id}` || active.startsWith(`${s.tag}#${s.id}`);
}

function ServerModal({
  server, onClose, onSaved, onDeleted,
}: {
  server: Server;
  onClose: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const [tag, setTag] = React.useState(server.tag);
  const [group, setGroup] = React.useState(server.group_name ?? "");
  const [enabled, setEnabled] = React.useState(!!server.enabled);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const save = async () => {
    setBusy(true); setErr(null);
    try { await api.updateServer(server.id, { tag, group_name: group || null, enabled }); onSaved(); onClose(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  const del = async () => {
    if (!confirm(`${tr("Удалить сервер", "Delete server")} «${server.tag}»?`)) return;
    setBusy(true); setErr(null);
    try { await api.deleteServer(server.id); onDeleted(); onClose(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-3 backdrop-blur-sm sm:place-items-center" onClick={onClose}>
      <Card className="w-full max-w-md space-y-4 p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <div className="text-[14px] font-semibold">Настройка сервера</div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-[var(--dim)] hover:bg-white/[0.06]"><X size={16} /></button>
        </div>
        <div className="mono rounded-xl border border-[var(--line)] bg-white/[0.02] px-3 py-2 text-[10.5px] text-[var(--dim)]">
          {server.kind} · {server.host}:{server.port}
        </div>
        <div className="space-y-1.5"><Label>Название</Label><Input value={tag} onChange={(e) => setTag(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Группа</Label><Input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="manual" /></div>
        <div className="flex items-center justify-between rounded-xl border border-[var(--line)] px-3 py-2.5">
          <div><div className="text-[12.5px]">Использовать сервер</div><div className="text-[10.5px] text-[var(--dim)]">Отключённые не попадут в новый конфиг</div></div>
          <Switch checked={enabled} onChange={setEnabled} label="Использовать" />
        </div>
        {err && <div className="text-[12px] text-[var(--danger)]">{err}</div>}
        <div className="flex items-center justify-between gap-2 pt-1">
          <Button variant="danger" size="sm" onClick={del} disabled={busy}><Trash2 size={13} /> Удалить</Button>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button>
            <Button variant="primary" size="sm" onClick={save} disabled={busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Check size={13} />} Сохранить</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

export default function Singbox() {
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const [status, setStatus] = React.useState<Status | null>(null);
  const [servers, setServers] = React.useState<Server[]>([]);
  const [groups, setGroups] = React.useState<string[]>([]);
  const [settings, setSettings] = React.useState<Settings | null>(null);
  const [q, setQ] = React.useState("");
  const [group, setGroup] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<Action>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [logs, setLogs] = React.useState("");
  const [logPath, setLogPath] = React.useState("");
  const [showLogs, setShowLogs] = React.useState(false);
  const [modal, setModal] = React.useState<Server | null>(null);
  const [uri, setUri] = React.useState("");
  const [uriTag, setUriTag] = React.useState("");
  const [uriGroup, setUriGroup] = React.useState("manual");
  const [addOpen, setAddOpen] = React.useState(false);
  const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
  const [traffic, setTraffic] = React.useState<{ ts: string; rx: number; tx: number }[]>([]);
  const [live, setLive] = React.useState<{ rx: number; tx: number } | null>(null);

  const loadStatus = React.useCallback(async () => {
    try { setStatus(await api.status()); } catch {}
  }, []);
  usePolling(loadStatus, 4000);
  usePolling(async () => {
    try {
      const l = await api.trafficLive();
      setLive({ rx: l.rx_bps, tx: l.tx_bps });
      setTraffic((old) => [...old, { ts: l.points.at(-1)?.ts ?? new Date().toISOString(), rx: l.rx_bps, tx: l.tx_bps }].slice(-60));
    } catch {}
  }, 3000);

  const loadServers = React.useCallback(async (query: string, g: string) => {
    setLoading(true);
    try {
      const r = await api.servers(query, g, 0, 200);
      setServers(r.items);
      setErr(null);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setLoading(false); }
  }, []);

  React.useEffect(() => {
    const t = setTimeout(() => loadServers(q, group), 220);
    return () => clearTimeout(t);
  }, [q, group, loadServers]);

  React.useEffect(() => {
    api.groups().then(setGroups).catch(() => {});
    api.settings().then(setSettings).catch(() => {});
    api.singboxLogs(120).then((l) => { setLogs(l.lines); setLogPath(l.path); }).catch(() => {});
  }, []);

  const refreshLogs = async () => {
    try { const l = await api.singboxLogs(160); setLogs(l.lines); setLogPath(l.path); } catch {}
  };

  const run = async (action: Exclude<Action, null>, fn: () => Promise<{ ok: boolean; output?: string }>) => {
    setBusy(action); setErr(null); setMsg(null);
    try {
      const r = await fn();
      setMsg(r.output?.trim() || tr("Готово", "Done"));
      await loadStatus();
      if (action !== "select") await loadServers(q, group);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const connect = () => run("connect", () => api.singboxConnect());
  const disconnect = () => run("disconnect", () => api.singboxDisconnect());
  const restart = () => run("restart", () => api.singboxRestart());
  const apply = () => run("apply", () => api.singboxApply());
  const validate = () => run("validate", () => api.singboxValidate());
  const repair = () => run("repair", () => api.singboxRepair());

  const pick = async (s: Server) => {
    setBusy("select"); setErr(null); setMsg(null);
    try {
      const r = await api.selectServer(s.id);
      if (!r.ok) throw new Error(r.error ?? tr("Не удалось выбрать", "Could not select"));
      if (r.saved) setMsg(r.note ?? tr("Сервер сохранён; подключите VPN для применения", "Server saved; connect VPN to apply"));
      else setMsg(`${tr("Активен", "Active")}: ${s.tag}`);
      await loadStatus();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const addUri = async () => {
    if (!uri.trim()) return;
    setBusy("add"); setErr(null); setMsg(null);
    try {
      const r = await api.addServer({ uri: uri.trim(), group: uriGroup.trim() || "manual", tag: uriTag.trim() || undefined });
      setUri(""); setUriTag(""); setAddOpen(false);
      setMsg(`${tr("Добавлен", "Added")}: ${r.tag}`);
      await loadServers(q, group);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const toggleSplit = async (v: boolean) => {
    if (!settings) return;
    setSettings({ ...settings, split_ru_direct: v });
    try { await api.saveSettings({ split_ru_direct: v }); setMsg(tr("Маршрутизация сохранена. Нажмите «Применить».", "Routing saved. Press Apply.")); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };

  const toggleAutostart = async (v: boolean) => {
    if (!settings) return;
    setSettings({ ...settings, vpn_autostart: v });
    try { await api.saveSettings({ vpn_autostart: v }); setMsg(tr("Автозапуск VPN сохранён", "VPN autostart saved")); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };

  const grouped = React.useMemo(() => {
    const m = new Map<string, Server[]>();
    for (const s of servers) { const a = m.get(s.tag) ?? []; a.push(s); m.set(s.tag, a); }
    return Array.from(m.entries());
  }, [servers]);
  const active = status?.singbox_running ?? false;
  const activeName = status?.active_server ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">VPN</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">Подключение, серверы и конфигурация sing-box.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={active ? "ok" : "warn"}>{active ? "sing-box работает" : "sing-box выключен"}</Badge>
          {status?.clash_api ? <Badge tone="accent">Clash API</Badge> : <Badge tone="neutral">без Clash API</Badge>}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="grid gap-4 p-4 md:grid-cols-[1.4fr_1fr]">
          <div className="flex items-center gap-4">
            <div className={cn("grid h-14 w-14 place-items-center rounded-2xl border", active ? "border-[var(--ok)]/25 bg-[var(--ok)]/10 text-[var(--ok)]" : "border-[var(--line-strong)] bg-white/[0.03] text-[var(--muted)]")}>
              {active ? <ShieldCheck size={26} /> : <PowerOff size={26} />}
            </div>
            <div className="min-w-0">
              <div className="text-[18px] font-semibold tracking-[-0.03em]">{active ? "Подключено" : "Отключено"}</div>
              <div className="truncate text-[11.5px] text-[var(--muted)]">{activeName ?? (servers.length ? "сервер не выбран" : "нет серверов")}</div>
              <div className="mt-1 text-[10.5px] text-[var(--dim)]">sing-box {status?.singbox_version ?? "—"}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {active ? (
              <Button variant="secondary" onClick={disconnect} disabled={busy !== null}>{busy === "disconnect" ? <Spinner className="h-3.5 w-3.5" /> : <PowerOff size={14} />} Отключить</Button>
            ) : (
              <Button variant="primary" onClick={connect} disabled={busy !== null}>{busy === "connect" ? <Spinner className="h-3.5 w-3.5" /> : <Power size={14} />} Подключить</Button>
            )}
            <Button variant="ghost" onClick={restart} disabled={busy !== null}>{busy === "restart" ? <Spinner className="h-3.5 w-3.5" /> : <RotateCcw size={14} />} Перезапуск</Button>
            <Button variant="ghost" onClick={validate} disabled={busy !== null}>{busy === "validate" ? <Spinner className="h-3.5 w-3.5" /> : <Check size={14} />} Проверить</Button>
            <Button variant="secondary" onClick={apply} disabled={busy !== null}>{busy === "apply" ? <Spinner className="h-3.5 w-3.5" /> : <Zap size={14} />} Применить</Button>
            <Button variant="ghost" onClick={repair} disabled={busy !== null}>{busy === "repair" ? <Spinner className="h-3.5 w-3.5" /> : <Wrench size={14} />} Починить сеть</Button>
          </div>
        </div>
        <div className="border-t border-[var(--line)] bg-white/[0.015] px-4 py-2.5 text-[10.5px] text-[var(--dim)]">
          «Проверить» генерирует конфиг и валидирует его без рестарта. «Подключить» и «Применить» перезапускают sing-box (с бэкапом). «Выбрать» использует Clash API без разрыва, если он включён. «Починить сеть» останавливает sing-box и снимает redirect/NAT, если после выключения пропал интернет.
        </div>
      </Card>

      <Section title="Канал" hint="живая нагрузка, последние 60 замеров" right={live ? <div className="mono text-[11px] text-[var(--muted)]">↓ {bps(live.rx)} · ↑ {bps(live.tx)}</div> : null}>
        <Card className="p-4">
          {traffic.length < 2 ? <Skeleton className="h-[180px]" /> : <BklitChart data={traffic} height={180} />}
        </Card>
      </Section>

      {(msg || err) && (
        <div className={cn("rounded-xl border px-3 py-2 text-[11.5px] whitespace-pre-wrap", err ? "border-[var(--danger)]/20 bg-[var(--danger)]/5 text-[var(--danger)]" : "border-[var(--ok)]/20 bg-[var(--ok)]/5 text-[var(--ok)]")}>
          {(err ?? msg)?.slice(0, 1200)}
        </div>
      )}

      <VpnSubscriptions onChanged={() => { loadServers(q, group); api.groups().then(setGroups).catch(() => {}); }} />

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Section title="Серверы" hint={`${servers.length} в текущей выборке`} right={<Button size="sm" variant="primary" onClick={() => setAddOpen(true)}><Plus size={13} /> Добавить</Button>}>
          <Card className="mb-3 p-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск сервера…" className="pl-9" />
              </div>
              <div className="flex items-center gap-2">
                <ListFilter size={14} className="text-[var(--dim)]" />
                <Select value={group} onChange={(e) => setGroup(e.target.value)} className="min-w-[140px]">
                  <option value="">Все группы</option>
                  {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                </Select>
              </div>
            </div>
          </Card>
          {(() => {
            const withLat = servers.filter((s) => s.latency_ms != null).sort((a, b) => (a.latency_ms! - b.latency_ms!)).slice(0, 6);
            if (!withLat.length) return null;
            const max = Math.max(1, ...withLat.map((s) => s.latency_ms!));
            return (
              <Card className="mb-3 p-3">
                <div className="mb-2 flex items-center gap-2 text-[10.5px] uppercase tracking-[0.12em] text-[var(--dim)]"><Gauge size={12} /> Задержки</div>
                <div className="space-y-1.5">
                  {withLat.map((s) => (
                    <div key={s.id} className="flex items-center gap-2">
                      <span className="w-28 truncate text-[10.5px] text-[var(--muted)]">{s.tag}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                        <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.max(3, (s.latency_ms! / max) * 100)}%` }} />
                      </div>
                      <span className="mono w-14 text-right text-[10px] text-[var(--dim)]">{s.latency_ms} ms</span>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })()}

          {loading && servers.length === 0 ? <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-[58px]" />)}</div> : servers.length === 0 ? (
            <EmptyState title="Серверов нет" description="Добавьте подписку или URI ниже." />
          ) : (
            <Card className="divide-y divide-[var(--line)] overflow-hidden">
              {grouped.map(([tag, list]) => {
                const best = [...list].sort((a, b) => (a.latency_ms ?? 1e9) - (b.latency_ms ?? 1e9))[0];
                const isActive = list.some((s) => matchesActive(s, activeName));
                const open = !!expanded[tag];
                return (
                  <div key={tag} className={cn("border-b border-[var(--line)] last:border-0", isActive && "bg-[var(--accent)]/[0.045]")}>
                    <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <div className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg border", isActive ? "border-[var(--accent)]/30 text-[var(--accent)]" : "border-[var(--line)] text-[var(--muted)]")}><ServerIcon size={14} /></div>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[12.5px] font-medium">{tag}</span>
                            {list.length > 1 && <Badge tone="neutral">×{list.length}</Badge>}
                            {isActive && <Badge tone="accent">активен</Badge>}
                          </div>
                          <div className="mono truncate text-[10px] text-[var(--dim)]">{best.kind} · {best.host}:{best.port}</div>
                        </div>
                      </div>
                      <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
                        {best.latency_ms != null && <Badge tone={best.latency_ms < 120 ? "ok" : best.latency_ms < 300 ? "warn" : "danger"}>{best.latency_ms} ms</Badge>}
                        {list.length > 1 && <button onClick={() => setExpanded((e) => ({ ...e, [tag]: !e[tag] }))} className="rounded-lg border border-[var(--line)] p-1.5 text-[var(--dim)] hover:text-[var(--text)]" title="Варианты"><ChevronDown size={13} className={cn("transition-transform", open && "rotate-180")} /></button>}
                        <button onClick={() => setModal(best)} className="rounded-lg border border-[var(--line)] p-1.5 text-[var(--dim)] hover:text-[var(--text)]" title="Настройки"><Settings2 size={13} /></button>
                        <Button size="sm" variant={isActive ? "primary" : "secondary"} disabled={busy !== null} onClick={() => pick(best)}>
                          {busy === "select" ? <Spinner className="h-3 w-3" /> : isActive ? <Check size={12} /> : null}
                          {isActive ? "Активен" : "Выбрать"}
                        </Button>
                      </div>
                    </div>
                    {open && list.length > 1 && (
                      <div className="border-t border-[var(--line)]">
                        {list.map((v) => (
                          <div key={v.id} className="flex flex-wrap items-center gap-2 px-3 py-2 pl-14">
                            <span className="mono min-w-0 flex-1 truncate text-[10px] text-[var(--dim)]">{v.kind} · {v.host}:{v.port}</span>
                            {v.latency_ms != null && <Badge tone="neutral">{v.latency_ms} ms</Badge>}
                            <Button size="sm" variant="ghost" onClick={() => pick(v)} disabled={busy !== null}>Выбрать</Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </Card>
          )}
        </Section>

        <div className="space-y-4">

          <Section title="Маршрутизация">
            <Card className="flex items-center justify-between gap-4 p-4">
              <div>
                <div className="text-[12.5px]">.ru — напрямую</div>
                <div className="text-[10.5px] text-[var(--dim)]">Российские домены мимо VPN, остальное — через выбранный сервер.</div>
              </div>
              <Switch checked={!!settings?.split_ru_direct} onChange={toggleSplit} label=".ru напрямую" />
            </Card>
            <Card className="mt-3 flex items-center justify-between gap-4 p-4">
              <div>
                <div className="text-[12.5px]">Автозапуск VPN</div>
                <div className="text-[10.5px] text-[var(--dim)]">Поднимать туннель через 15 секунд после старта панели.</div>
              </div>
              <Switch checked={!!settings?.vpn_autostart} onChange={toggleAutostart} label="VPN autostart" />
            </Card>
          </Section>

          <Section title="Логи sing-box" hint={logPath} right={<Button size="sm" variant="ghost" onClick={refreshLogs}><RefreshCw size={13} /> Обновить</Button>}>
            <Card className="overflow-hidden">
              <button onClick={() => setShowLogs((v) => !v)} className="flex w-full items-center gap-2 px-3 py-2.5 text-[11.5px] text-[var(--muted)]">
                <Terminal size={14} /> {showLogs ? "Скрыть" : "Показать"} последние строки
              </button>
              {showLogs && <pre className="max-h-72 overflow-auto border-t border-[var(--line)] bg-black/30 p-3 text-[10px] leading-relaxed text-[var(--muted)]">{logs || "пусто"}</pre>}
            </Card>
          </Section>
        </div>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Добавить сервер">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>URI</Label><Input value={uri} onChange={(e) => setUri(e.target.value)} placeholder="vless://…" autoFocus /></div>
          <div className="space-y-1.5"><Label>Название</Label><Input value={uriTag} onChange={(e) => setUriTag(e.target.value)} placeholder="необязательно" /></div>
          <div className="space-y-1.5"><Label>Группа</Label><Input value={uriGroup} onChange={(e) => setUriGroup(e.target.value)} placeholder="manual" /></div>
          <div className="text-[10.5px] text-[var(--dim)]">После добавления нажмите «Применить», чтобы включить сервер в конфиг.</div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setAddOpen(false)}>Отмена</Button>
            <Button variant="primary" size="sm" onClick={addUri} disabled={busy !== null || !uri.trim()}>{busy === "add" ? <Spinner className="h-3.5 w-3.5" /> : <Plus size={13} />} Добавить</Button>
          </div>
        </div>
      </Modal>

      {modal && <ServerModal server={modal} onClose={() => setModal(null)} onSaved={() => loadServers(q, group)} onDeleted={() => loadServers(q, group)} />}
    </div>
  );
}
