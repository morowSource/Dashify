import * as React from "react";
import { Check, Plus, Save, Trash2, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import type { Rule, Settings, User } from "@/lib/types";
import { Badge, Button, Card, Input, Label, Modal, Select, Spinner, Switch } from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { useMode } from "@/lib/mode";
import { useI18n } from "@/lib/i18n";

function RulesCard() {
  const { data, loading, refresh } = useAsync<Rule[]>(() => api.rules(), []);
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState("domain_suffix");
  const [value, setValue] = React.useState("");
  const [action, setAction] = React.useState("proxy");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const rules = data ?? [];

  const add = async () => {
    if (!value.trim()) return;
    setBusy(true); setErr(null);
    try {
      await api.addRule({ kind, value: value.trim(), action });
      setValue(""); setOpen(false); refresh();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  const del = async (id: string) => {
    setErr(null);
    try { await api.deleteRule(id); refresh(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };
  const tone = (a: string) => a === "block" ? "danger" : a === "direct" ? "neutral" : "accent";

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-medium">Правила маршрутизации</div>
          <div className="text-[11px] text-[var(--dim)]">Домены и подсети: напрямую, через VPN или блок.</div>
        </div>
        <Button size="sm" variant="primary" onClick={() => setOpen(true)}><Plus size={13} /> Добавить правило</Button>
      </div>
      <div className="mt-3 divide-y divide-[var(--line)] overflow-hidden rounded-xl border border-[var(--line)]">
        {loading && rules.length === 0 ? <div className="p-4 text-[12px] text-[var(--dim)]"><Spinner /> загрузка…</div> : rules.length === 0 ? (
          <div className="p-5 text-center text-[12px] text-[var(--dim)]">Правил пока нет. Добавьте домен или IP-подсеть.</div>
        ) : rules.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-3 py-2.5">
            <Badge tone="neutral">{r.kind}</Badge>
            <span className="mono min-w-0 flex-1 truncate text-[11.5px] text-[var(--muted)]">{r.value}</span>
            <Badge tone={tone(r.action)}>{r.action}</Badge>
            <button onClick={() => del(r.id)} className="rounded-lg p-1.5 text-[var(--dim)] hover:text-[var(--danger)]" title="Удалить"><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
      {err && <div className="mt-2 text-[11px] text-[var(--danger)]">{err}</div>}
      <div className="mt-2 text-[10.5px] text-[var(--dim)]">После изменения правил нажмите «Применить» на странице VPN.</div>

      <Modal open={open} onClose={() => setOpen(false)} title="Новое правило">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>Тип</Label>
            <Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-full">
              <option value="domain_suffix">Домен и поддомены (domain_suffix)</option>
              <option value="domain">Точный домен (domain)</option>
              <option value="ip_cidr">IP / подсеть (ip_cidr)</option>
            </Select>
          </div>
          <div className="space-y-1.5"><Label>Значение</Label>
            <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === "ip_cidr" ? "203.0.113.0/24" : "example.com"} autoFocus />
          </div>
          <div className="space-y-1.5"><Label>Действие</Label>
            <Select value={action} onChange={(e) => setAction(e.target.value)} className="w-full">
              <option value="proxy">Через VPN</option>
              <option value="direct">Напрямую</option>
              <option value="block">Блокировать</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Отмена</Button>
            <Button variant="primary" size="sm" onClick={add} disabled={busy || !value.trim()}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Plus size={13} />} Добавить</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}

export default function SettingsPage({ user }: { user: User }) {
  const { mode, setMode } = useMode();
  const { lang, setLang } = useI18n();
  const { data, loading, error } = useAsync<Settings>(() => api.settings(), []);
  const [form, setForm] = React.useState<Settings | null>(null);
  const [password, setPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => { if (data) setForm(data); }, [data]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true); setMsg(null); setErr(null);
    try {
      const body: any = { ...form, adguard_password: password || undefined };
      const next = await api.saveSettings(body);
      setForm(next); setPassword(""); setMsg("Сохранено");
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setSaving(false); }
  };

  if (loading || !form) return <div className="flex items-center gap-3 text-[13px] text-[var(--muted)]"><Spinner /> Загружаю настройки…</div>;
  if (error) return <div className="text-[12px] text-[var(--danger)]">{error}</div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Настройки</h1>
        <p className="mt-1 text-[12.5px] text-[var(--muted)]">Маршрутизация, правила, AdGuard и хранение истории.</p>
      </div>

      <Card className="flex items-center gap-3 p-4">
        <div className="grid h-10 w-10 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><UserRound size={17} className="text-[var(--accent)]" /></div>
        <div className="flex-1">
          <div className="text-[13px] font-medium">{user.username}</div>
          <div className="text-[11px] text-[var(--dim)]">роль: {user.role}</div>
        </div>
        <Badge tone="ok">сессия активна</Badge>
      </Card>

      <Card className="space-y-4 p-4">
        <div className="text-[13px] font-medium">Интерфейс</div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-3">
          <div><div className="text-[12.5px]">Режим панели</div><div className="text-[11px] text-[var(--dim)]">Simple скрывает расширенные разделы.</div></div>
          <div className="flex gap-1 rounded-xl border border-[var(--line)] p-1">
            {(["simple", "advanced"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={`rounded-lg px-3 py-1.5 text-[11.5px] ${mode === m ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-[var(--muted)]"}`}>{m === "simple" ? "Simple" : "Advanced"}</button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-3">
          <div><div className="text-[12.5px]">Язык</div><div className="text-[11px] text-[var(--dim)]">Определяется по браузеру; переключатель запоминает выбор.</div></div>
          <div className="flex gap-1 rounded-xl border border-[var(--line)] p-1">
            {(["ru", "en"] as const).map((l) => (
              <button key={l} onClick={() => setLang(l)} className={`rounded-lg px-3 py-1.5 text-[11.5px] ${lang === l ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-[var(--muted)]"}`}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="flex items-center justify-between gap-4 p-4">
        <div>
          <div className="text-[13px] font-medium">Экспериментальная запись</div>
          <div className="text-[11px] text-[var(--dim)]">Разрешить MIB-запись Wi‑Fi/LAN. По умолчанию выключено — сначала проверка на живом роутере.</div>
        </div>
        <Switch checked={form.allow_writes} onChange={(v) => setForm({ ...form, allow_writes: v })} label="Запись" />
      </Card>

      <RulesCard />

      <form onSubmit={save} className="space-y-4">
        <Card className="space-y-4 p-4">
          <div className="text-[13px] font-medium">Маршрутизация</div>
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--line)] px-3 py-3">
            <div>
              <div className="text-[12.5px]">.ru — напрямую</div>
              <div className="text-[11px] text-[var(--dim)]">Российские домены идут мимо VPN, остальное — через выбранный сервер.</div>
            </div>
            <Switch checked={form.split_ru_direct} onChange={(v) => setForm({ ...form, split_ru_direct: v })} label=".ru напрямую" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label>Часы автообновления</Label><Input type="number" min={1} max={168} value={form.refresh_hours} onChange={(e) => setForm({ ...form, refresh_hours: Number(e.target.value) })} /></div>
            <div className="space-y-1.5"><Label>Лимит активных серверов</Label><Input type="number" min={1} max={2000} value={form.active_limit} onChange={(e) => setForm({ ...form, active_limit: Number(e.target.value) })} /></div>
            <div className="space-y-1.5"><Label>История, дней</Label><Input type="number" min={1} max={365} value={form.traffic_retention_days} onChange={(e) => setForm({ ...form, traffic_retention_days: Number(e.target.value) })} /></div>
          </div>
        </Card>

        <Card className="space-y-4 p-4">
          <div className="text-[13px] font-medium">sing-box</div>
          <div className="space-y-1.5"><Label>Каталог конфигурации</Label><Input value={form.singbox_conf_dir} onChange={(e) => setForm({ ...form, singbox_conf_dir: e.target.value })} /></div>
          <div className="text-[11px] text-[var(--dim)]">Панель читает outbounds и генерирует 01-sub.json / 02-route.json с резервной копией.</div>
        </Card>

        <Card className="space-y-4 p-4">
          <div className="text-[13px] font-medium">AdGuard Home</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>URL API</Label><Input value={form.adguard_url} onChange={(e) => setForm({ ...form, adguard_url: e.target.value })} placeholder="http://127.0.0.1:3000" /></div>
            <div className="space-y-1.5"><Label>Пользователь</Label><Input value={form.adguard_user} onChange={(e) => setForm({ ...form, adguard_user: e.target.value })} placeholder="admin" /></div>
            <div className="space-y-1.5"><Label>Пароль</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={form.adguard_password_set ? "уже задан — оставьте пустым" : "не задан"} /></div>
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" disabled={saving}>{saving ? <Spinner className="h-3.5 w-3.5" /> : <Save size={14} />} Сохранить</Button>
          {msg && <span className="inline-flex items-center gap-1 text-[12px] text-[var(--ok)]"><Check size={13} /> {msg}</span>}
          {err && <span className="text-[12px] text-[var(--danger)]">{err}</span>}
        </div>
      </form>
    </div>
  );
}
