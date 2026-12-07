import * as React from "react";
import { KeyRound, Lock, Plus, ShieldCheck, Trash2, UserPlus, Users as UsersIcon } from "lucide-react";
import { api } from "@/lib/api";
import type { UserRow } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Input, Label, Modal, Select, Section, Spinner, Switch } from "@/components/ui";
import { useAsync } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

const ALL_PERMS = [
  ["network.read", "Сеть: чтение"], ["network.write", "Сеть: запись"],
  ["vpn.manage", "VPN"], ["diagnostics.run", "Диагностика"],
  ["users.manage", "Пользователи"], ["system.manage", "Система"],
  ["settings.manage", "Настройки"],
] as const;

const TEMPLATES: Record<string, string[]> = {
  admin: ["all"],
  operator: ["network.read", "network.write", "vpn.manage", "diagnostics.run"],
  viewer: ["network.read", "diagnostics.run"],
};

function UserModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [username, setUsername] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [role, setRole] = React.useState("viewer");
  const [perms, setPerms] = React.useState<string[]>(TEMPLATES.viewer);
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const pickRole = (r: string) => { setRole(r); setPerms(TEMPLATES[r] ?? TEMPLATES.viewer); };
  const toggle = (p: string) => setPerms((old) => old.includes(p) ? old.filter((x) => x !== p) : [...old, p]);
  const save = async () => {
    setBusy(true); setErr(null);
    try { await api.createUser({ username, password, role, permissions: perms, security_question: question || undefined, security_answer: answer || undefined }); onSaved(); onClose(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Новый пользователь">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Логин</Label><Input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></div>
          <div className="space-y-1.5"><Label>Пароль</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        </div>
        <div className="space-y-1.5"><Label>Роль</Label>
          <Select value={role} onChange={(e) => pickRole(e.target.value)} className="w-full">
            <option value="viewer">Viewer — только чтение</option>
            <option value="operator">Operator — сеть/VPN</option>
            <option value="admin">Admin — всё</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Права</Label>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {ALL_PERMS.map(([p, label]) => (
              <label key={p} className="flex items-center gap-2 rounded-lg border border-[var(--line)] px-2 py-1.5 text-[11px] text-[var(--muted)]">
                <input type="checkbox" checked={perms.includes(p) || perms.includes("all")} onChange={() => toggle(p)} disabled={role === "admin"} />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Контрольный вопрос</Label><Input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="необязательно" /></div>
          <div className="space-y-1.5"><Label>Ответ</Label><Input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="необязательно" /></div>
        </div>
        {err && <div className="text-[11.5px] text-[var(--danger)]">{err}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button>
          <Button variant="primary" size="sm" onClick={save} disabled={busy || username.length < 3 || password.length < 6}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <UserPlus size={13} />} Создать</Button>
        </div>
      </div>
    </Modal>
  );
}

function PasswordModal({ user, onClose, onSaved }: { user: UserRow; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null);
    try { await api.updateUser(user.id, { password }); onSaved(); onClose(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Сбросить пароль: ${user.username}`}>
      <div className="space-y-3">
        <div className="space-y-1.5"><Label>Новый пароль</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus /></div>
        {err && <div className="text-[11.5px] text-[var(--danger)]">{err}</div>}
        <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button><Button variant="primary" size="sm" onClick={save} disabled={busy || password.length < 6}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <KeyRound size={13} />} Сбросить</Button></div>
      </div>
    </Modal>
  );
}

export default function Users() {
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const { data, loading, error, refresh } = useAsync<UserRow[]>(() => api.users(), []);
  const [add, setAdd] = React.useState(false);
  const [pwd, setPwd] = React.useState<UserRow | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [cur, setCur] = React.useState("");
  const [newPw, setNewPw] = React.useState("");
  const [q, setQ] = React.useState("");
  const [a, setA] = React.useState("");

  const del = async (u: UserRow) => {
    if (!confirm(`${tr("Удалить пользователя", "Delete user")} ${u.username}?`)) return;
    setErr(null);
    try { await api.deleteUser(u.id); refresh(); } catch (e: any) { setErr(e?.message ?? String(e)); }
  };
  const changePw = async () => {
    setErr(null); setMsg(null);
    try { await api.changePassword(cur, newPw); setMsg(tr("Пароль изменён", "Password changed")); setCur(""); setNewPw(""); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };
  const saveSecurity = async () => {
    setErr(null); setMsg(null);
    try { await api.setSecurity(q, a); setMsg(tr("Контрольный вопрос сохранён", "Security question saved")); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Пользователи</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">Роли, права и шаблоны. Доступно администратору.</p>
        </div>
        <Button variant="primary" onClick={() => setAdd(true)}><Plus size={14} /> Добавить пользователя</Button>
      </div>

      {err && <div className="text-[12px] text-[var(--danger)]">{err}</div>}
      {msg && <div className="text-[12px] text-[var(--ok)]">{msg}</div>}

      <Section title="Учётные записи" hint="Шаблоны: Admin / Operator / Viewer">
        {loading && !data ? <Spinner /> : !data?.length ? <EmptyState title="Нет пользователей" /> : (
          <Card className="divide-y divide-[var(--line)] overflow-hidden">
            {data.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><UsersIcon size={15} className="text-[var(--muted)]" /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="text-[13px] font-medium">{u.username}</span><Badge tone={u.role === "admin" ? "accent" : u.role === "operator" ? "warn" : "neutral"}>{u.role}</Badge>{u.security_question_set && <Badge tone="ok">Q/A</Badge>}</div>
                  <div className="truncate text-[10.5px] text-[var(--dim)]">{u.permissions.join(", ")}</div>
                </div>
                <button onClick={() => setPwd(u)} className="rounded-lg border border-[var(--line)] p-2 text-[var(--dim)] hover:text-[var(--text)]" title="Сбросить пароль"><KeyRound size={14} /></button>
                <button onClick={() => del(u)} className="rounded-lg border border-[var(--line)] p-2 text-[var(--dim)] hover:text-[var(--danger)]" title="Удалить"><Trash2 size={14} /></button>
              </div>
            ))}
          </Card>
        )}
      </Section>

      <div className="grid gap-3 md:grid-cols-2">
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium"><Lock size={14} /> Мой пароль</div>
          <div className="space-y-1.5"><Label>Текущий</Label><Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Новый</Label><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} /></div>
          <Button size="sm" variant="secondary" onClick={changePw} disabled={!cur || newPw.length < 6}>Изменить пароль</Button>
        </Card>
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2 text-[13px] font-medium"><ShieldCheck size={14} /> Контрольный вопрос</div>
          <div className="space-y-1.5"><Label>Вопрос</Label><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Например: кличка питомца" /></div>
          <div className="space-y-1.5"><Label>Ответ</Label><Input value={a} onChange={(e) => setA(e.target.value)} /></div>
          <Button size="sm" variant="secondary" onClick={saveSecurity} disabled={!q.trim() || a.trim().length < 2}>Сохранить вопрос</Button>
        </Card>
      </div>

      {add && <UserModal onClose={() => setAdd(false)} onSaved={refresh} />}
      {pwd && <PasswordModal user={pwd} onClose={() => setPwd(null)} onSaved={refresh} />}
    </div>
  );
}
