import * as React from "react";
import { AlertTriangle, Play, Stethoscope, Terminal } from "lucide-react";
import { api } from "@/lib/api";
import { useMode } from "@/lib/mode";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Input, Label, Section, Spinner } from "@/components/ui";

const SEP = /[\s;|&`$><()\\]/;

export default function Diagnostics() {
  const { mode } = useMode();
  const { lang } = useI18n();
  const tr = (ru: string, en: string) => (lang === "en" ? en : ru);
  const [host, setHost] = React.useState("8.8.8.8");
  const [count, setCount] = React.useState(4);
  const [busy, setBusy] = React.useState(false);
  const [out, setOut] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);

  const run = async () => {
    setErr(null); setOut("");
    if (!host.trim()) return;
    if (SEP.test(host.trim())) {
      setErr(mode === "simple"
        ? tr("В простом режиме разделители команд и пробелы запрещены.", "Command separators and spaces are blocked in Simple mode.")
        : tr("Разделители команд и спецсимволы запрещены. Введите только домен или IP.", "Command separators and special characters are blocked. Enter a domain or IP only."));
      return;
    }
    setBusy(true);
    try {
      const r = await api.diagPing({ host: host.trim(), count, simple: mode === "simple" });
      setOut(r.output);
      if (!r.ok) setErr(tr("ping завершился с ошибкой", "ping failed"));
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">Диагностика</h1>
        <p className="mt-1 text-[12.5px] text-[var(--muted)]">Пинг доменов и IP. Команды не передаются в shell; разделители отклоняются.</p>
      </div>

      <Section title="Ping" hint="ICMP, без shell-инъекций" right={<Badge tone={mode === "simple" ? "accent" : "neutral"}>{mode === "simple" ? "Simple" : "Advanced"}</Badge>}>
        <Card className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_120px_auto]">
            <div className="space-y-1.5"><Label>Домен или IP</Label><Input value={host} onChange={(e) => setHost(e.target.value)} placeholder="8.8.8.8" /></div>
            <div className="space-y-1.5"><Label>Пакетов</Label><Input type="number" min={1} max={10} value={count} onChange={(e) => setCount(Number(e.target.value))} /></div>
            <div className="flex items-end"><Button variant="primary" onClick={run} disabled={busy || !host.trim()}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Play size={14} />} Запустить</Button></div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["8.8.8.8", "1.1.1.1", "ya.ru", "google.com"].map((h) => (
              <button key={h} onClick={() => setHost(h)} className="rounded-lg border border-[var(--line)] px-2 py-1 text-[10.5px] text-[var(--muted)] hover:text-[var(--text)]">{h}</button>
            ))}
          </div>
          {err && <div className="flex items-start gap-2 rounded-xl border border-[var(--danger)]/20 bg-[var(--danger)]/5 px-3 py-2 text-[11.5px] text-[var(--danger)]"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> {err}</div>}
        </Card>
      </Section>

      {(out || busy) && (
        <Section title="Результат" hint="stdout/stderr ping" right={<Terminal size={14} className="text-[var(--dim)]" />}>
          <Card className="overflow-hidden">
            <pre className="max-h-[420px] overflow-auto bg-black/30 p-3 text-[10.5px] leading-relaxed text-[var(--muted)]">{busy ? "выполняется…" : out}</pre>
          </Card>
        </Section>
      )}

      <div className="flex items-center gap-2 text-[10.5px] text-[var(--dim)]"><Stethoscope size={12} /> Другие инструменты (traceroute/DNS/интерфейсы) — в следующем обновлении.</div>
    </div>
  );
}
