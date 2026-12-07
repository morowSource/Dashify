import * as React from "react";
import { Download, ExternalLink, Globe2, LockKeyhole, RefreshCw, ShieldAlert, TriangleAlert, Undo2 } from "lucide-react";
import { api } from "@/lib/api";
import type { TlsInfo, UpdateStatus } from "@/lib/types";
import { Badge, Button, Card, Input, Label, Modal, Spinner, Switch } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

function useT() {
  const { lang } = useI18n();
  return (ru: string, en: string) => (lang === "en" ? en : ru);
}

function TlsModal({ open, onClose, onDone, info }: { open: boolean; onClose: () => void; onDone: () => void; info: TlsInfo }) {
  const t = useT();
  const [step, setStep] = React.useState(1);
  const [understood, setUnderstood] = React.useState(false);
  const [w1, setW1] = React.useState(20);
  const [w2, setW2] = React.useState(5);
  const [word, setWord] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setStep(1); setUnderstood(false); setWord(""); setErr(null); setW1(20); setW2(5);
  }, [open]);
  React.useEffect(() => {
    if (!open || step !== 1 || w1 <= 0) return;
    const id = setInterval(() => setW1((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [open, step, w1]);
  React.useEffect(() => {
    if (!open || step !== 2 || w2 <= 0) return;
    const id = setInterval(() => setW2((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [open, step, w2]);

  const finish = async () => {
    setBusy(true); setErr(null);
    try { await api.setTls(true, "I_UNDERSTAND"); onDone(); onClose(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  const phrase = t("ПОНЯЛ", "I UNDERSTAND");
  const okWord = word.trim().toUpperCase() === phrase.toUpperCase();

  return (
    <Modal open={open} onClose={onClose} title={t("Публикация панели в интернет", "Expose the panel to the internet")}>
      {step === 1 ? (
        <div className="space-y-3">
          <div className="flex gap-3 rounded-xl border border-[var(--warn)]/30 bg-[var(--warn)]/[0.06] p-3 text-[12px] leading-relaxed text-[var(--muted)]">
            <ShieldAlert size={18} className="mt-0.5 shrink-0 text-[var(--warn)]" />
            <div className="space-y-2">
              <p>{t("HTTPS на этом роутере использует самоподписанный сертификат: браузер покажет предупреждение один раз.", "HTTPS on this router uses a self-signed certificate: the browser will warn you once.")}</p>
              <p>{t("Включение не открывает порт само по себе. Чтобы панель была доступна из интернета, нужен проброс TCP-порта на роутере и публичный IP у провайдера. Если IP за CGNAT — проброс не сработает.", "Enabling this does not open the port by itself. Internet access requires a TCP port forward on the router and a public IP from the ISP. Behind CGNAT a forward will not work.")}</p>
              <p>{t("Пароль администратора должен быть сильным. Панель получает доступ к VPN, Wi-Fi и конфигурации роутера.", "The administrator password must be strong. The panel can control VPN, Wi-Fi, and router configuration.")}</p>
            </div>
          </div>
          <div className="rounded-xl border border-[var(--line)] p-3 text-[11px] text-[var(--dim)]">
            <div>{t("Порт", "Port")}: <span className="mono text-[var(--muted)]">{info.port}</span></div>
            {info.fingerprint && <div className="mt-1 break-all">{t("Отпечаток", "Fingerprint")}: <span className="mono text-[var(--accent)]">{info.fingerprint}</span></div>}
          </div>
          <label className="flex items-start gap-2 text-[12px] text-[var(--muted)]">
            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 accent-[var(--accent)]" />
            <span>{t("Я понимаю риски и хочу включить HTTPS-доступ.", "I understand the risks and want to enable HTTPS access.")}</span>
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--dim)]">{w1 > 0 ? t(`Подождите ${w1} с`, `Wait ${w1}s`) : t("Можно продолжать", "You can continue")}</span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={onClose}>{t("Отмена", "Cancel")}</Button>
              <Button variant="primary" size="sm" disabled={!understood || w1 > 0} onClick={() => setStep(2)}>{t("Продолжить", "Continue")}</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-3 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/[0.06] p-3 text-[12px] leading-relaxed text-[var(--muted)]">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" />
            <div>{t("Последнее подтверждение. После включения любой, кто знает адрес и пароль, сможет управлять роутером. Убедитесь, что проброс порта ограничен и пароль надёжен.", "Final confirmation. After enabling, anyone with the address and password can manage the router. Make sure the port forward is limited and the password is strong.")}</div>
          </div>
          <div className="space-y-1.5">
            <Label>{t(`Введите «${phrase}»`, `Type “${phrase}”`)}</Label>
            <Input value={word} onChange={(e) => setWord(e.target.value)} autoFocus />
          </div>
          {err && <div className="text-[11px] text-[var(--danger)]">{err}</div>}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--dim)]">{w2 > 0 ? t(`Подождите ${w2} с`, `Wait ${w2}s`) : t("Готово", "Ready")}</span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>{t("Назад", "Back")}</Button>
              <Button variant="danger" size="sm" disabled={!okWord || w2 > 0 || busy} onClick={finish}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <LockKeyhole size={13} />} {t("Включить HTTPS", "Enable HTTPS")}</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function TlsCard() {
  const t = useT();
  const [info, setInfo] = React.useState<TlsInfo | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true); setErr(null);
    try { setInfo(await api.tls()); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);

  const disable = async () => {
    if (!confirm(t("Выключить HTTPS-доступ из интернета?", "Disable HTTPS internet access?"))) return;
    setBusy(true); setErr(null);
    try { await api.setTls(false); await load(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  const url = info ? `https://${location.hostname}:${info.port}/` : "";

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><Globe2 size={16} className="text-[var(--accent)]" /></div>
          <div>
            <div className="flex items-center gap-2 text-[13px] font-medium">{t("Доступ из интернета", "Internet access")} {info && <Badge tone={info.enabled ? "ok" : "neutral"}>{info.enabled ? "HTTPS ON" : "HTTPS OFF"}</Badge>}</div>
            <div className="mt-0.5 max-w-[540px] text-[11px] leading-relaxed text-[var(--dim)]">{t("Отдельный HTTPS-порт с самоподписанным сертификатом. Проброс порта настраивается вручную на роутере.", "A separate HTTPS port with a self-signed certificate. The port forward is configured manually on the router.")}</div>
          </div>
        </div>
        {loading ? <Spinner /> : info?.enabled ? (
          <Button size="sm" variant="danger" onClick={disable} disabled={busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <ShieldAlert size={13} />} {t("Выключить", "Disable")}</Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => setOpen(true)} disabled={!info || !info.available}><LockKeyhole size={13} /> {t("Включить HTTPS", "Enable HTTPS")}</Button>
        )}
      </div>

      {info && !info.available && <div className="text-[11px] text-[var(--warn)]">{t("HTTPS-порт недоступен (занят другим процессом). Освободите 8443 и перезапустите панель.", "The HTTPS port is unavailable (used by another process). Free 8443 and restart the panel.")}</div>}
      {info && (
        <div className="grid gap-2 rounded-xl border border-[var(--line)] p-3 text-[11px] sm:grid-cols-2">
          <div><span className="text-[var(--dim)]">{t("Адрес", "Address")}: </span><a href={url} target="_blank" rel="noreferrer" className="mono break-all text-[var(--accent)]">{url} <ExternalLink size={11} className="inline" /></a></div>
          <div><span className="text-[var(--dim)]">{t("Порт", "Port")}: </span><span className="mono">{info.port}</span></div>
          <div className="sm:col-span-2"><span className="text-[var(--dim)]">{t("Отпечаток сертификата", "Certificate fingerprint")}: </span><span className="mono break-all text-[var(--muted)]">{info.fingerprint ?? "—"}</span></div>
          <div className="sm:col-span-2 text-[var(--dim)]">{t("Сертификат самоподписанный: браузер предупредит. Проверьте отпечаток перед вводом пароля.", "The certificate is self-signed: the browser will warn. Verify the fingerprint before entering the password.")}</div>
        </div>
      )}
      {err && <div className="text-[11px] text-[var(--danger)]">{err}</div>}
      {info && <TlsModal open={open} onClose={() => setOpen(false)} onDone={load} info={info} />}
    </Card>
  );
}

export function UpdateCard() {
  const t = useT();
  const [st, setSt] = React.useState<UpdateStatus | null>(null);
  const [auto, setAuto] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const check = React.useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [s, cfg] = await Promise.all([api.updateStatus(), api.settings()]);
      setSt(s); setAuto(cfg.auto_update);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { check(); }, [check]);

  const toggleAuto = async (v: boolean) => {
    setAuto(v); setMsg(null); setErr(null);
    try { await api.saveSettings({ auto_update: v }); setMsg(t("Автообновление сохранено", "Auto-update saved")); }
    catch (e: any) { setErr(e?.message ?? String(e)); setAuto(!v); }
  };

  const apply = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await api.applyUpdate();
      setConfirmOpen(false);
      setMsg(t(`Установлено ${r.version}. Панель перезапускается…`, `Installed ${r.version}. The panel is restarting…`));
      setTimeout(() => location.reload(), 8000);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  const rollback = async () => {
    if (!confirm(t("Откатить последнее обновление?", "Roll back the last update?"))) return;
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await api.rollbackUpdate();
      setMsg(r.note);
      setTimeout(() => location.reload(), 8000);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><RefreshCw size={16} className="text-[var(--accent)]" /></div>
          <div>
            <div className="flex items-center gap-2 text-[13px] font-medium">{t("Обновления панели", "Panel updates")} {st && <Badge tone={st.available ? "accent" : "neutral"}>{st.current}</Badge>}</div>
            <div className="mt-0.5 text-[11px] text-[var(--dim)]">{t("GitHub Releases, SHA-256 из API и ручной откат.", "GitHub Releases, SHA-256 from the API, and manual rollback.")}</div>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={check} disabled={loading}>{loading ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw size={13} />} {t("Проверить", "Check")}</Button>
      </div>

      {loading && !st ? <div className="flex items-center gap-2 text-[12px] text-[var(--muted)]"><Spinner /> {t("Проверяю GitHub…", "Checking GitHub…")}</div> : st && (
        <div className="space-y-2 rounded-xl border border-[var(--line)] p-3 text-[12px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--dim)]">{t("Сейчас", "Current")}:</span><span className="mono">{st.current}</span>
            <span className="text-[var(--dim)]">→</span><span className="mono">{st.latest ?? "—"}</span>
            {st.available && <Badge tone="accent">{t("доступно", "available")}</Badge>}
          </div>
          {st.error && !st.available && <div className="text-[11px] text-[var(--warn)]">{st.error.includes("no published releases") ? t("Релизов пока нет. Опубликуйте тег vX.Y.Z — workflow соберёт архив.", "No releases yet. Push a vX.Y.Z tag and the workflow will build the archive.") : st.error}</div>}
          {st.published_at && <div className="text-[10.5px] text-[var(--dim)]">{t("Опубликовано", "Published")}: {new Date(st.published_at).toLocaleString()}</div>}
          {st.release_url && <a href={st.release_url} target="_blank" rel="noreferrer" className="text-[11px] text-[var(--accent)]">{t("Открыть релиз", "Open release")} <ExternalLink size={11} className="inline" /></a>}
          {st.available && <div className="flex flex-wrap gap-2 pt-1"><Button size="sm" variant="primary" onClick={() => setConfirmOpen(true)} disabled={busy}><Download size={13} /> {t("Установить", "Install")}</Button>{st.rollback_available && <Button size="sm" variant="ghost" onClick={rollback} disabled={busy}><Undo2 size={13} /> {t("Откатить", "Roll back")}</Button>}</div>}
          {!st.available && st.rollback_available && <div className="pt-1"><Button size="sm" variant="ghost" onClick={rollback} disabled={busy}><Undo2 size={13} /> {t("Откатить последнее обновление", "Roll back the last update")}</Button></div>}
          <div className="text-[10.5px] text-[var(--dim)]">{t("Каталог установки", "Install directory")}: <span className="mono">{st.install_dir}</span></div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] px-3 py-3">
        <div><div className="text-[12.5px]">{t("Автообновление", "Auto-update")}</div><div className="text-[11px] text-[var(--dim)]">{t("Проверка раз в 6 часов и установка новой версии без участия пользователя.", "Check every 6 hours and install a new version without prompting.")}</div></div>
        <Switch checked={auto} onChange={toggleAuto} label="auto-update" />
      </div>

      {msg && <div className="text-[11px] text-[var(--ok)]">{msg}</div>}
      {err && <div className="text-[11px] text-[var(--danger)]">{err}</div>}

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title={t("Установить обновление?", "Install the update?")}>
        <div className="space-y-3 text-[12px] leading-relaxed text-[var(--muted)]">
          <p>{t("Панель скачает архив с GitHub, проверит SHA-256, заменит бинарник и статику и перезапустится. Старая версия сохранится для отката.", "The panel will download the archive from GitHub, verify SHA-256, replace the binary and static files, and restart. The previous version is kept for rollback.")}</p>
          {st?.latest && <div className="mono text-[13px] text-[var(--text)]">{st.current} → {st.latest}</div>}
          <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setConfirmOpen(false)}>{t("Отмена", "Cancel")}</Button><Button variant="primary" size="sm" onClick={apply} disabled={busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Download size={13} />} {t("Установить", "Install")}</Button></div>
        </div>
      </Modal>
    </Card>
  );
}
