import * as React from "react";
import { AlertCircle, Clock, Plus, RefreshCw, RadioTower, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { ago } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Label, Spinner, Switch } from "@/components/ui";

export default function Subscriptions() {
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const [items, setItems] = React.useState<Subscription[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState({ name: "", url: "", user_agent: "Happ/4.13.0 (Linux; Android 15; Pixel 8 Pro)", hwid: "", insecure: false });
  const [adding, setAdding] = React.useState(false);

  const load = async () => {
    setLoading(true);
    try { setItems(await api.subscriptions()); setError(null); }
    catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setLoading(false); }
  };
  React.useEffect(() => { load(); }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.url.trim()) return;
    setAdding(true); setError(null);
    try {
      await api.addSubscription({ name: form.name.trim(), url: form.url.trim(), user_agent: form.user_agent.trim() || undefined, hwid: form.hwid.trim() || undefined, insecure: form.insecure });
      setForm((f) => ({ ...f, name: "", url: "", hwid: "" }));
      await load();
    } catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setAdding(false); }
  };

  const refresh = async (id: number) => {
    setBusy(id); setError(null);
    try { const r = await api.refreshSubscription(id); if (!r.ok) throw new Error(r.error ?? "Ошибка обновления"); await load(); }
    catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const remove = async (s: Subscription) => {
    if (!confirm(`${tr("Удалить подписку", "Delete subscription")} «${s.name}»?`)) return;
    setError(null);
    try { await api.deleteSubscription(s.id); await load(); }
    catch (e: any) { setError(e?.message ?? String(e)); }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Подписки</h1>
        <p className="mt-1 text-[12.5px] text-[var(--muted)]">Ссылка, заголовки и обновление. Ссылки и HWID хранятся только в базе на роутере.</p>
      </div>

      {error && <div className="rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[12px] text-[var(--danger)]">{error}</div>}

      <Card className="p-4">
        <form onSubmit={add} className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5"><Label>Название</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Основная" /></div>
          <div className="space-y-1.5"><Label>URL подписки</Label><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></div>
          <div className="space-y-1.5"><Label>User-Agent</Label><Input value={form.user_agent} onChange={(e) => setForm({ ...form, user_agent: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>X-HWID</Label><Input value={form.hwid} onChange={(e) => setForm({ ...form, hwid: e.target.value })} placeholder="UUID устройства (необязательно)" /></div>
          <div className="flex items-center gap-3">
            <Switch checked={form.insecure} onChange={(v) => setForm({ ...form, insecure: v })} label="Не проверять TLS" />
            <div className="text-[11.5px] text-[var(--muted)]">Разрешить `curl -k` для этой подписки</div>
          </div>
          <div className="flex items-end justify-end">
            <Button type="submit" variant="primary" disabled={adding}>{adding ? <Spinner className="h-3.5 w-3.5" /> : <Plus size={14} />} Добавить</Button>
          </div>
        </form>
      </Card>

      {loading && items.length === 0 ? (
        <div className="space-y-2">{[...Array(3)].map((_, i) => <div key={i} className="h-[80px] animate-pulse rounded-[var(--radius-card)] bg-white/[0.05]" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState title="Подписок нет" description="Добавьте ссылку с серверами. Панель скачает её и разложит по SQLite." />
      ) : (
        <div className="space-y-2">
          {items.map((s) => (
            <Card key={s.id} className="p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><RadioTower size={15} className="text-[var(--accent)]" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium">{s.name}</span>
                    <Badge tone={s.enabled ? "ok" : "neutral"}>{s.enabled ? "включена" : "выключена"}</Badge>
                    <Badge tone="neutral">{s.server_count} серверов</Badge>
                  </div>
                  <div className="mono mt-0.5 truncate text-[10.5px] text-[var(--dim)]">{s.url.replace(/([?&](token|key|hwid)=)[^&]+/gi, "$1***")}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[10.5px] text-[var(--dim)]">
                    <span className="inline-flex items-center gap-1"><Clock size={11} /> {ago(s.last_refresh)}</span>
                    {s.hwid && <span className="inline-flex items-center gap-1"><AlertCircle size={11} /> HWID задан</span>}
                  </div>
                  {s.last_error && <div className="mt-1 text-[11px] text-[var(--danger)]">{s.last_error}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => refresh(s.id)} disabled={busy === s.id}>
                    {busy === s.id ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw size={13} />} Обновить
                  </Button>
                  <button onClick={() => remove(s)} className="rounded-lg border border-[var(--line)] p-2 text-[var(--dim)] hover:border-[var(--danger)]/30 hover:text-[var(--danger)]" title="Удалить"><Trash2 size={14} /></button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
