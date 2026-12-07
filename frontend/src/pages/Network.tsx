import * as React from "react";
import { Activity, Edit3, Globe, Lock, Network as NetworkIcon, Router, Shield, Wifi } from "lucide-react";
import { api } from "@/lib/api";
import type { PanelData } from "@/lib/types";
import { bytes, cn } from "@/lib/utils";
import { useAsync } from "@/lib/hooks";
import { useMode } from "@/lib/mode";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, Input, Label, Modal, Section, Skeleton, Spinner, Switch } from "@/components/ui";

type Tab = "wifi" | "lan" | "wan" | "firewall" | "system";

function WifiModal({ band, data, allow, onClose, onSaved }: {
  band: "2.4" | "5"; data: PanelData["wifi"]; allow: boolean; onClose: () => void; onSaved: () => void;
}) {
  const five = band === "5";
  const [ssid, setSsid] = React.useState(five ? data.ssid_5 : data.ssid_24);
  const [password, setPassword] = React.useState("");
  const [channel, setChannel] = React.useState(five ? data.channel_5 : data.channel_24);
  const [hidden, setHidden] = React.useState(five ? data.hidden_5 : data.hidden_24);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try {
      const r = await api.updateWifi({ band, ssid, password: password || undefined, channel, hidden });
      setMsg(r.note); setPassword(""); onSaved();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Wi-Fi ${band} GHz`}>
      <div className="space-y-3">
        {!allow && <div className="rounded-xl border border-[var(--warn)]/20 bg-[var(--warn)]/5 px-3 py-2 text-[11px] text-[var(--warn)]">Запись в MIB выключена. Включите «Экспериментальную запись» в настройках после проверки.</div>}
        <div className="space-y-1.5"><Label>SSID</Label><Input value={ssid} onChange={(e) => setSsid(e.target.value)} disabled={!allow} /></div>
        <div className="space-y-1.5"><Label>Новый пароль</Label><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={five ? (data.psk_5_set ? "задан — оставьте пустым" : "не задан") : (data.psk_24_set ? "задан — оставьте пустым" : "не задан")} disabled={!allow} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Канал</Label><Input value={channel} onChange={(e) => setChannel(e.target.value)} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>Скрытый SSID</Label><div className="flex h-10 items-center"><Switch checked={hidden} onChange={setHidden} label="Скрытый SSID" /></div></div>
        </div>
        {err && <div className="text-[11.5px] text-[var(--danger)]">{err}</div>}
        {msg && <div className="text-[11.5px] text-[var(--ok)]">{msg}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button>
          <Button variant="primary" size="sm" onClick={save} disabled={!allow || busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Edit3 size={13} />} Сохранить</Button>
        </div>
      </div>
    </Modal>
  );
}

function LanModal({ data, allow, onClose, onSaved }: { data: PanelData["lan"]; allow: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = React.useState({ ip: data.ip, subnet: data.subnet, dhcp_start: data.dhcp_start, dhcp_end: data.dhcp_end, lease: data.lease, domain: data.domain });
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try { const r = await api.updateLan(f); setMsg(r.note); onSaved(); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="LAN / DHCP">
      <div className="space-y-3">
        {!allow && <div className="rounded-xl border border-[var(--warn)]/20 bg-[var(--warn)]/5 px-3 py-2 text-[11px] text-[var(--warn)]">Запись в MIB выключена.</div>}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>IP</Label><Input value={f.ip} onChange={(e) => setF({ ...f, ip: e.target.value })} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>Маска</Label><Input value={f.subnet} onChange={(e) => setF({ ...f, subnet: e.target.value })} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>DHCP start</Label><Input value={f.dhcp_start} onChange={(e) => setF({ ...f, dhcp_start: e.target.value })} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>DHCP end</Label><Input value={f.dhcp_end} onChange={(e) => setF({ ...f, dhcp_end: e.target.value })} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>Lease</Label><Input value={f.lease} onChange={(e) => setF({ ...f, lease: e.target.value })} disabled={!allow} /></div>
          <div className="space-y-1.5"><Label>Домен</Label><Input value={f.domain} onChange={(e) => setF({ ...f, domain: e.target.value })} disabled={!allow} /></div>
        </div>
        {err && <div className="text-[11.5px] text-[var(--danger)]">{err}</div>}
        {msg && <div className="text-[11.5px] text-[var(--ok)]">{msg}</div>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button>
          <Button variant="primary" size="sm" onClick={save} disabled={!allow || busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Edit3 size={13} />} Сохранить</Button>
        </div>
      </div>
    </Modal>
  );
}

function WanModal({ data, allow, onClose, onSaved }: { data: PanelData["wan"]; allow: boolean; onClose: () => void; onSaved: () => void }) {
  const [dns1, setDns1] = React.useState(data.dns1);
  const [dns2, setDns2] = React.useState(data.dns2);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try { const r = await api.updateWan({ dns1, dns2 }); setMsg(r.note); onSaved(); }
    catch (e: any) { setErr(e?.message ?? String(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="WAN / DNS">
      <div className="space-y-3">
        {!allow && <div className="rounded-xl border border-[var(--warn)]/20 bg-[var(--warn)]/5 px-3 py-2 text-[11px] text-[var(--warn)]">Запись выключена.</div>}
        <div className="space-y-1.5"><Label>DNS1</Label><Input value={dns1} onChange={(e) => setDns1(e.target.value)} disabled={!allow} /></div>
        <div className="space-y-1.5"><Label>DNS2</Label><Input value={dns2} onChange={(e) => setDns2(e.target.value)} disabled={!allow} /></div>
        {msg && <div className="text-[11px] text-[var(--ok)]">{msg}</div>}{err && <div className="text-[11px] text-[var(--danger)]">{err}</div>}
        <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button><Button variant="primary" size="sm" onClick={save} disabled={!allow || busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Edit3 size={13} />} Сохранить</Button></div>
      </div>
    </Modal>
  );
}

function FwModal({ data, allow, onClose, onSaved }: { data: PanelData["firewall"]; allow: boolean; onClose: () => void; onSaved: () => void }) {
  const [upnp, setUpnp] = React.useState(data.upnp === "1");
  const [dmz, setDmz] = React.useState(data.dmz === "1");
  const [ip, setIp] = React.useState(data.dmz_ip);
  const [wan, setWan] = React.useState(data.dmz_wan);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const save = async () => {
    setBusy(true); setErr(null); setMsg(null);
    try { const r = await api.updateFirewall({ upnp, dmz, dmz_ip: ip, dmz_wan: wan }); setMsg(r.note); onSaved(); }
    catch (e: any) { setErr(e?.message ?? String(e)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Firewall / NAT">
      <div className="space-y-3">
        {!allow && <div className="rounded-xl border border-[var(--warn)]/20 bg-[var(--warn)]/5 px-3 py-2 text-[11px] text-[var(--warn)]">Запись выключена.</div>}
        <div className="flex items-center justify-between rounded-xl border border-[var(--line)] px-3 py-2.5"><span className="text-[12px]">UPnP</span><Switch checked={upnp} onChange={setUpnp} /></div>
        <div className="flex items-center justify-between rounded-xl border border-[var(--line)] px-3 py-2.5"><span className="text-[12px]">DMZ</span><Switch checked={dmz} onChange={setDmz} /></div>
        <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label>DMZ IP</Label><Input value={ip} onChange={(e) => setIp(e.target.value)} disabled={!allow} /></div><div className="space-y-1.5"><Label>DMZ WAN</Label><Input value={wan} onChange={(e) => setWan(e.target.value)} disabled={!allow} /></div></div>
        {msg && <div className="text-[11px] text-[var(--ok)]">{msg}</div>}{err && <div className="text-[11px] text-[var(--danger)]">{err}</div>}
        <div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={onClose}>Отмена</Button><Button variant="primary" size="sm" onClick={save} disabled={!allow || busy}>{busy ? <Spinner className="h-3.5 w-3.5" /> : <Edit3 size={13} />} Сохранить</Button></div>
      </div>
    </Modal>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2 last:border-0"><span className="text-[11.5px] text-[var(--muted)]">{k}</span><span className="mono text-right text-[11.5px] text-[var(--text)]">{v || "—"}</span></div>;
}

export default function Network() {
  const { mode } = useMode();
  const { t } = useI18n();
  const { data, loading, error, refresh } = useAsync<PanelData>(() => api.panel(), []);
  const [tab, setTab] = React.useState<Tab>("wifi");
  const [wifiEdit, setWifiEdit] = React.useState<"2.4" | "5" | null>(null);
  const [lanEdit, setLanEdit] = React.useState(false);
  const [wanEdit, setWanEdit] = React.useState(false);
  const [fwEdit, setFwEdit] = React.useState(false);

  const tabs = [
    { id: "wifi" as Tab, label: t("network.wifi"), icon: Wifi },
    { id: "lan" as Tab, label: t("network.lan"), icon: NetworkIcon },
    { id: "wan" as Tab, label: t("network.wan"), icon: Globe },
    { id: "firewall" as Tab, label: t("network.firewall"), icon: Shield },
    { id: "system" as Tab, label: t("network.system"), icon: Activity },
  ].filter((x) => mode === "advanced" || x.id === "wifi" || x.id === "wan");

  React.useEffect(() => {
    if (!tabs.some((x) => x.id === tab)) setTab(tabs[0]?.id ?? "wifi");
  }, [mode]);

  if (loading || !data) return <div className="flex items-center gap-3 text-[13px] text-[var(--muted)]"><Spinner /> Загружаю настройки MIB…</div>;
  if (error) return <div className="text-[12px] text-[var(--danger)]">{error}</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] md:text-[30px]">{t("network.title")}</h1>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">Стоковые настройки через configd/MIB. Чтение проверено на живом роутере.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={data.allow_writes ? "warn" : "ok"}>{data.allow_writes ? "запись включена" : "только чтение"}</Badge>
          <Badge tone="neutral">MIB</Badge>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-[var(--line)] p-1">
        {tabs.map((x) => (
          <button key={x.id} onClick={() => setTab(x.id)}
            className={cn("flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-[12px] transition-colors", tab === x.id ? "bg-[var(--accent)] text-[var(--accent-ink)]" : "text-[var(--muted)] hover:text-[var(--text)]")}>
            <x.icon size={14} /> {x.label}
          </button>
        ))}
      </div>

      {tab === "wifi" && (
        <div className="grid gap-3 md:grid-cols-2">
          {(["2.4", "5"] as const).map((band) => {
            const five = band === "5";
            const ssid = five ? data.wifi.ssid_5 : data.wifi.ssid_24;
            const psk = five ? data.wifi.psk_5_set : data.wifi.psk_24_set;
            const hidden = five ? data.wifi.hidden_5 : data.wifi.hidden_24;
            const ch = five ? data.wifi.channel_5 : data.wifi.channel_24;
            const width = five ? data.wifi.width_5 : data.wifi.width_24;
            return (
              <Card key={band} className="p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-white/[0.02]"><Wifi size={16} className="text-[var(--accent)]" /></div>
                    <div><div className="text-[13px] font-medium">{band} GHz</div><div className="mono text-[10px] text-[var(--dim)]">SSID</div></div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setWifiEdit(band)}><Edit3 size={13} /> {t("common.edit")}</Button>
                </div>
                <div className="mt-3">
                  <Row k="SSID" v={ssid} />
                  <Row k="Пароль" v={psk ? "задан" : "не задан"} />
                  <Row k="Канал" v={ch} />
                  <Row k="Ширина" v={width} />
                  <Row k="Скрытый" v={hidden ? "да" : "нет"} />
                </div>
              </Card>
            );
          })}
          <Card className="p-4 md:col-span-2">
            <div className="flex items-center gap-2 text-[12px] font-medium"><Lock size={14} /> Безопасность</div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Row k="2.4 GHz WPA" v={data.wifi.wpa_24} />
              <Row k="5 GHz WPA" v={data.wifi.wpa_5} />
              <Row k="2.4 GHz отключён" v={data.wifi.disabled_24 ? "да" : "нет"} />
              <Row k="5 GHz отключён" v={data.wifi.disabled_5 ? "да" : "нет"} />
            </div>
          </Card>
        </div>
      )}

      {tab === "lan" && (
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[13px] font-medium"><Router size={15} /> LAN / DHCP</div>
            <Button size="sm" variant="secondary" onClick={() => setLanEdit(true)}><Edit3 size={13} /> {t("common.edit")}</Button>
          </div>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <Row k="IP" v={data.lan.ip} /><Row k="Маска" v={data.lan.subnet} />
            <Row k="DHCP" v={data.lan.dhcp_enabled} /><Row k="Режим DHCP" v={data.lan.dhcp_mode} />
            <Row k="Пул" v={`${data.lan.dhcp_start}–${data.lan.dhcp_end}`} /><Row k="Lease" v={data.lan.lease} />
            <Row k="Домен" v={data.lan.domain} /><Row k="Шлюз" v={data.lan.gateway} />
            <Row k="DNS1" v={data.lan.dns1} /><Row k="DNS2" v={data.lan.dns2} />
          </div>
        </Card>
      )}

      {tab === "wan" && (
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-[13px] font-medium"><Globe size={15} /> WAN / GPON</div><Button size="sm" variant="secondary" onClick={() => setWanEdit(true)}><Edit3 size={13} /> DNS</Button></div>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <Row k="WAN mode" v={data.wan.mode} /><Row k="PHY port" v={data.wan.phy_port} />
            <Row k="Downstream" v={data.wan.downstream} /><Row k="DNS1" v={data.wan.dns1} />
            <Row k="DNS2" v={data.wan.dns2} />
          </div>
          <div className="mt-3 text-[10.5px] text-[var(--dim)]">GPON-статус и оптика: следующий шаг после проверки OMCI-запросов.</div>
        </Card>
      )}

      {tab === "firewall" && (
        <Card className="p-4">
          <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-[13px] font-medium"><Shield size={15} /> Firewall / NAT</div><Button size="sm" variant="secondary" onClick={() => setFwEdit(true)}><Edit3 size={13} /> Изменить</Button></div>
          <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
            <Row k="Port forwarding" v={data.firewall.port_forward} /><Row k="DMZ" v={data.firewall.dmz} />
            <Row k="DMZ IP" v={data.firewall.dmz_ip} /><Row k="DMZ WAN" v={data.firewall.dmz_wan} />
            <Row k="UPnP" v={data.firewall.upnp} /><Row k="ACL" v={data.firewall.acl} />
          </div>
          <div className="mt-3 text-[10.5px] text-[var(--dim)]">Полный редактор правил — после проверки MIB-таблиц PORT_FW_TBL/ACL на живом роутере.</div>
        </Card>
      )}

      {tab === "system" && (
        <div className="grid gap-3 md:grid-cols-2">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium"><Activity size={15} /> Система</div>
            <div className="mt-2">
              <Row k="Hostname" v={data.system.hostname} /><Row k="Kernel" v={data.system.kernel} />
              <Row k="Uptime" v={`${Math.floor(data.system.uptime_sec / 3600)} ч`} />
              <Row k="Load1" v={data.system.load1.toFixed(2)} />
              <Row k="RAM" v={`${bytes((data.system.mem_total_kb - data.system.mem_available_kb) * 1024)} / ${bytes(data.system.mem_total_kb * 1024)}`} />
            </div>
          </Card>
          <Card className="p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium"><Lock size={15} /> Доступ и логи</div>
            <div className="mt-2">
              <Row k="Пользователь" v={data.system.user} /><Row k="NTP" v={data.system.ntp} />
              <Row k="NTP server" v={data.system.ntp_server} /><Row k="Syslog mode" v={data.system.syslog_mode} />
              <Row k="Syslog level" v={data.system.syslog_level} />
            </div>
          </Card>
        </div>
      )}

      {wifiEdit && <WifiModal band={wifiEdit} data={data.wifi} allow={data.allow_writes} onClose={() => setWifiEdit(null)} onSaved={refresh} />}
      {lanEdit && <LanModal data={data.lan} allow={data.allow_writes} onClose={() => setLanEdit(false)} onSaved={refresh} />}
      {wanEdit && <WanModal data={data.wan} allow={data.allow_writes} onClose={() => setWanEdit(false)} onSaved={refresh} />}
      {fwEdit && <FwModal data={data.firewall} allow={data.allow_writes} onClose={() => setFwEdit(false)} onSaved={refresh} />}
      {loading && <div className="text-[11px] text-[var(--dim)]"><Spinner /> обновляю…</div>}
    </div>
  );
}
