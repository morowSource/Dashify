import * as React from "react";
import { AlertCircle, Clock, Pencil, Plus, RadioTower, RefreshCw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Subscription } from "@/lib/types";
import { ago } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Label, Modal, Section, Select, Spinner, Switch } from "@/components/ui";

const UA_PRESETS = [
  { id: "happ", label: "Happ", value: "Happ/4.13.0 (Linux; Android 15; Pixel 8 Pro)" },
  { id: "v2rayng", label: "v2rayNG", value: "v2rayNG/1.9.16" },
  { id: "streisand", label: "Streisand", value: "Streisand/1.0" },
  { id: "hiddify", label: "Hiddify", value: "Hiddify/2.0" },
];

type Form = { name: string; url: string; hwid: string; insecure: boolean };

export function VpnSubscriptions({ onChanged }: { onChanged: () => void }) {
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const [items, setItems] = React.useState<Subscription[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Subscription | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState<Form>({ name: "", url: "", hwid: "", insecure: false });
  const [uaMode, setUaMode] = React.useState("happ");
  const [customUa, setCustomUa] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    try { setItems(await api.subscriptions()); setError(null); }
    catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm({ name: "", url: "", hwid: "", insecure: false });
    setUaMode("happ"); setCustomUa("");
    setError(null); setOpen(true);
  };

  const openEdit = (s: Subscription) => {
    const ua = s.user_agent ?? "";
    const preset = UA_PRESETS.find((p) => p.value === ua);
    setEditing(s);
    setForm({ name: s.name, url: s.url, hwid: s.hwid ?? "", insecure: !!s.insecure });
    setUaMode(preset ? preset.id : "custom");
    setCustomUa(preset ? "" : ua);
    setError(null); setOpen(true);
  };

  const uaValue = () => {
    if (uaMode === "custom") return customUa.trim();
    return UA_PRESETS.find((p) => p.id === uaMode)?.value ?? "";
  };

  const save = async () => {
    if (!form.name.trim() || !form.url.trim()) return;
    setSaving(true); setError(null);
    const body = {
      name: form.name.trim(),
      url: form.url.trim(),
      user_agent: uaValue() || undefined,
      hwid: form.hwid.trim() || undefined,
      insecure: form.insecure,
    };
    try {
      if (editing) {
        await api.updateSubscription(editing.id, body);
        setOpen(false);
        await load();
        onChanged();
      } else {
        const r = await api.addSubscription(body);
        setOpen(false);
        let refreshErr: string | null = null;
        try { await api.refreshSubscription(r.id); }
        catch (e: any) { refreshErr = e?.message ?? String(e); }
        await load();
        if (refreshErr) setError(refreshErr);
        onChanged();
      }
    } catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setSaving(false); }
  };

  const refresh = async (id: number) => {
    setBusy(id); setError(null);
    try { await api.refreshSubscription(id); await load(); onChanged(); }
    catch (e: any) { setError(e?.message ?? String(e)); }
    finally { setBusy(null); }
  };

  const remove = async (s: Subscription) => {
    if (!confirm(`${tr("Удалить подписку", "Delete subscription")} «${s.name}»?`)) return;
    setError(null);
    try { await api.deleteSubscription(s.id); await load(); onChanged(); }
    catch (e: any) { setError(e?.message ?? String(e)); }
  };

  return (
    <Section
      title={tr("Подписки", "Subscriptions")}
      hint={tr("Ссылка, User-Agent, HWID и обновление", "Link, User-Agent, HWID and refresh")}
      right={<Button size="sm" variant="primary" onClick={openAdd}><Plus size={13} /> {tr("Добавить", "Add")}</Button>}
    >
      {error && <div className="mb-2 rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[11.5px] text-[var(--danger)]">{error}</div>}
      {loading && items.length === 0 ? (
        <Card className="p-4"><Spinner /> <span className="ml-2 text-[12px] text-[var(--dim)]">{tr("загрузка…", "loading…")}</span></Card>
      ) : items.length === 0 ? (
        <EmptyState title={tr("Подписок нет", "No subscriptions")} description={tr("Добавьте ссылку с серверами — панель скачает её и разложит по SQLite.", "Add a link with servers — the panel will download it into SQLite.")} />
      ) : (
        <Card className="divide-y divide-[var(--line)] overflow-hidden">
          {items.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-white/[0.02]"><RadioTower size={14} className="text-[var(--accent)]" /></div>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="truncate text-[12.5px] font-medium">{s.name}</span>
                  <Badge tone={s.enabled ? "ok" : "neutral"}>{s.enabled ? tr("включена", "enabled") : tr("выключена", "disabled")}</Badge>
                  <Badge tone="neutral">{s.server_count} {tr("серверов", "servers")}</Badge>
                  {s.insecure ? <Badge tone="warn">TLS -k</Badge> : null}
                </div>
                <div className="mono mt-0.5 truncate text-[10px] text-[var(--dim)]">{s.url.replace(/([?&](token|key|hwid)=)[^&]+/gi, "$1***")}</div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-[var(--dim)]">
                  <span className="inline-flex items-center gap-1"><Clock size={10} /> {ago(s.last_refresh)}</span>
                  {s.user_agent && <span className="truncate">UA: {s.user_agent}</span>}
                  {s.hwid && <span className="inline-flex items-center gap-1"><AlertCircle size={10} /> HWID</span>}
                </div>
                {s.last_error && <div className="mt-1 text-[10.5px] text-[var(--danger)]">{s.last_error}</div>}
              </div>
              <div className="flex w-full items-center justify-end gap-1.5 sm:w-auto">
                <Button size="sm" variant="secondary" onClick={() => refresh(s.id)} disabled={busy === s.id || saving}>{busy === s.id ? <Spinner className="h-3 w-3" /> : <RefreshCw size={12} />} {tr("Обновить", "Refresh")}</Button>
                <button onClick={() => openEdit(s)} className="rounded-lg border border-[var(--line)] p-2 text-[var(--dim)] hover:text-[var(--text)]" title={tr("Изменить", "Edit")}><Pencil size={13} /></button>
                <button onClick={() => remove(s)} className="rounded-lg border border-[var(--line)] p-2 text-[var(--dim)] hover:border-[var(--danger)]/30 hover:text-[var(--danger)]" title={tr("Удалить", "Delete")}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? tr("Изменить подписку", "Edit subscription") : tr("Добавить подписку", "Add subscription")}>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>{tr("Название", "Name")}</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr("Основная", "Main")} autoFocus /></div>
          <div className="space-y-1.5"><Label>URL</Label><Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" /></div>
          <div className="space-y-1.5">
            <Label>User-Agent</Label>
            <Select value={uaMode} onChange={(e) => setUaMode(e.target.value)} className="w-full">
              {UA_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              <option value="custom">{tr("Свой…", "Custom…")}</option>
            </Select>
            {uaMode === "custom" && <Input value={customUa} onChange={(e) => setCustomUa(e.target.value)} placeholder={tr("Свой User-Agent", "Custom User-Agent")} />}
          </div>
          <div className="space-y-1.5"><Label>X-HWID</Label><Input value={form.hwid} onChange={(e) => setForm({ ...form, hwid: e.target.value })} placeholder={tr("UUID устройства (необязательно)", "Device UUID (optional)")} /></div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-2.5">
            <div><div className="text-[12.5px]">{tr("Не проверять TLS", "Skip TLS verification")}</div><div className="text-[10.5px] text-[var(--dim)]">{tr("Разрешить curl -k для этой подписки", "Allow curl -k for this subscription")}</div></div>
            <Switch checked={form.insecure} onChange={(v) => setForm({ ...form, insecure: v })} label="TLS -k" />
          </div>
          {error && <div className="text-[11.5px] text-[var(--danger)]">{error}</div>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>{tr("Отмена", "Cancel")}</Button>
            <Button variant="primary" size="sm" onClick={save} disabled={saving || !form.name.trim() || !form.url.trim()}>{saving ? <Spinner className="h-3.5 w-3.5" /> : <Plus size={13} />} {editing ? tr("Сохранить", "Save") : tr("Добавить", "Add")}</Button>
          </div>
        </div>
      </Modal>
    </Section>
  );
}
