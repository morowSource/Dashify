import * as React from "react";
import { Check, Filter, Gauge, RefreshCw, Search, Server as ServerIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { Server } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton, Spinner } from "@/components/ui";

const PAGE = 50;

export default function Servers() {
  const [q, setQ] = React.useState("");
  const [group, setGroup] = React.useState("");
  const [groups, setGroups] = React.useState<string[]>([]);
  const [items, setItems] = React.useState<Server[]>([]);
  const [total, setTotal] = React.useState(0);
  const [offset, setOffset] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [latency, setLatency] = React.useState<Record<number, number | null>>({});
  const [busy, setBusy] = React.useState<number | null>(null);

  React.useEffect(() => { api.groups().then(setGroups).catch(() => {}); }, []);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true);
      api.servers(q, group, 0, PAGE)
        .then((r) => { setItems(r.items); setTotal(r.total); setOffset(r.items.length); setError(null); })
        .catch((e) => setError(e?.message ?? String(e)))
        .finally(() => setLoading(false));
    }, 220);
    return () => clearTimeout(t);
  }, [q, group]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const r = await api.servers(q, group, offset, PAGE);
      setItems((old) => [...old, ...r.items]);
      setTotal(r.total);
      setOffset(offset + r.items.length);
    } catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setLoading(false); }
  };

  const pick = async (s: Server) => {
    setBusy(s.id); setError(null);
    try {
      const r = await api.selectServer(s.id);
      if (!r.ok) throw new Error(r.error ?? "Не удалось выбрать сервер");
      setSelected(s.id);
    } catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const ping = async (s: Server) => {
    setLatency((l) => ({ ...l, [s.id]: null }));
    try {
      const r = await api.latency(s.id);
      if (r.ok && r.latency_ms != null) setLatency((l) => ({ ...l, [s.id]: r.latency_ms! }));
    } catch {}
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Серверы</h1>
        <p className="mt-1 text-[12.5px] text-[var(--muted)]">Поиск, проверка задержки и переключение активного узла.</p>
      </div>

      <Card className="p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по имени, хосту, группе…" className="pl-9" />
          </div>
          <div className="flex items-center gap-2">
            <Filter size={14} className="text-[var(--dim)]" />
            <Select value={group} onChange={(e) => setGroup(e.target.value)} className="min-w-[150px]">
              <option value="">Все группы</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </Select>
            <Badge tone="neutral">{total}</Badge>
          </div>
        </div>
      </Card>

      {error && <div className="rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[12px] text-[var(--danger)]">{error}</div>}

      {loading && items.length === 0 ? (
        <div className="space-y-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-[64px]" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState title="Серверов не найдено" description="Измените запрос или добавьте подписку на странице «Подписки»." />
      ) : (
        <Card className="divide-y divide-[var(--line)] overflow-hidden">
          {items.map((s) => (
            <div key={s.id} className={cn("flex items-center gap-3 px-4 py-3 transition-colors", selected === s.id && "bg-[var(--accent)]/[0.04]")}>
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]">
                <ServerIcon size={15} className={selected === s.id ? "text-[var(--accent)]" : "text-[var(--muted)]"} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[13px] font-medium">{s.tag}</span>
                  <Badge tone="neutral" className="hidden sm:inline-flex">{s.kind}</Badge>
                  {s.group_name && <span className="hidden truncate text-[10.5px] text-[var(--dim)] sm:inline">/ {s.group_name}</span>}
                </div>
                <div className="mono truncate text-[10.5px] text-[var(--dim)]">{s.host}:{s.port}</div>
              </div>
              <div className="hidden items-center gap-2 sm:flex">
                {latency[s.id] != null ? <Badge tone={latency[s.id]! < 120 ? "ok" : latency[s.id]! < 300 ? "warn" : "danger"}>{latency[s.id]} ms</Badge> : s.latency_ms != null ? <Badge tone="neutral">{s.latency_ms} ms</Badge> : null}
                <button onClick={() => ping(s)} className="rounded-lg border border-[var(--line)] p-1.5 text-[var(--dim)] hover:text-[var(--text)]" title="Проверить задержку">
                  <Gauge size={13} />
                </button>
              </div>
              <Button size="sm" variant={selected === s.id ? "primary" : "secondary"} disabled={busy === s.id} onClick={() => pick(s)}>
                {busy === s.id ? <Spinner className="h-3.5 w-3.5" /> : selected === s.id ? <Check size={13} /> : null}
                {selected === s.id ? "Активен" : "Выбрать"}
              </Button>
            </div>
          ))}
        </Card>
      )}

      {items.length < total && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={loadMore} disabled={loading}>
            {loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw size={14} />} Показать ещё
          </Button>
        </div>
      )}
      <div className="text-center text-[10.5px] text-[var(--dim)]">Показано {items.length} из {total}</div>
    </div>
  );
}
