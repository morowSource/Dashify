export type User = { id: number; username: string; role: string };
export type Me = { user: User; csrf: string; mode: "simple" | "advanced" };

export type Server = {
  id: number;
  tag: string;
  kind: string;
  host: string;
  port: number;
  group_name: string | null;
  latency_ms: number | null;
  enabled: number;
  subscription_id: number | null;
};

export type Subscription = {
  id: number;
  name: string;
  url: string;
  user_agent: string | null;
  hwid: string | null;
  insecure: number;
  enabled: number;
  last_refresh: string | null;
  last_error: string | null;
  server_count: number;
};

export type Status = {
  ok: boolean;
  hostname: string;
  kernel: string;
  uptime_sec: number;
  mem_total_kb: number;
  mem_available_kb: number;
  load1: number;
  singbox_running: boolean;
  singbox_version: string | null;
  active_server: string | null;
  clash_api: boolean;
  adguard_configured: boolean;
  adguard_ok: boolean;
  subscription_count: number;
  server_count: number;
  usb_mounted: boolean;
  data_dir: string;
  now: string;
};

export type TrafficPoint = { ts: string; rx: number; tx: number };
export type TrafficLive = {
  rx_bps: number;
  tx_bps: number;
  clients: { ip: string; rx: number; tx: number }[];
  points: TrafficPoint[];
};

export type AdGuardStatus = {
  configured: boolean;
  ok: boolean;
  version?: string;
  filtering_enabled?: boolean;
  queries?: number;
  blocked?: number;
  blocked_ratio?: number;
  avg_processing_ms?: number;
  top_clients?: { name: string; count: number }[];
  error?: string;
};

export type Settings = {
  split_ru_direct: boolean;
  singbox_conf_dir: string;
  adguard_url: string;
  adguard_user: string;
  adguard_password_set: boolean;
  traffic_retention_days: number;
  refresh_hours: number;
  active_limit: number;
  allow_writes: boolean;
  auto_update: boolean;
  tls_exposure: boolean;
  vpn_autostart: boolean;
};

export type SingboxLogs = { path: string; lines: string };
export type ServerUpdate = { tag?: string; group_name?: string | null; enabled?: boolean };

export type Rule = { id: string; kind: string; value: string; action: string };

export type PanelData = {
  allow_writes: boolean;
  wifi: {
    ssid_24: string; ssid_5: string; psk_24_set: boolean; psk_5_set: boolean;
    channel_24: string; channel_5: string; width_24: string; width_5: string;
    band_24: string; band_5: string; hidden_24: boolean; hidden_5: boolean;
    disabled_24: boolean; disabled_5: boolean; wpa_24: string; wpa_5: string;
  };
  lan: { ip: string; subnet: string; dhcp_enabled: string; dhcp_start: string; dhcp_end: string; lease: string; domain: string; gateway: string; dhcp_mode: string; dns1: string; dns2: string };
  wan: { mode: string; phy_port: string; downstream: string; dns1: string; dns2: string };
  firewall: { port_forward: string; dmz: string; dmz_ip: string; dmz_wan: string; upnp: string; acl: string };
  gpon: { mode: string; speed: string; model: string; sn: string; vendor: string; olt_mode: string };
  system: { hostname: string; kernel: string; uptime_sec: number; mem_total_kb: number; mem_available_kb: number; load1: number; user: string; ntp: string; ntp_server: string; syslog_mode: string; syslog_level: string };
};

export type WifiSecret = { ssid_24: string; ssid_5: string; psk_24: string; psk_5: string };
export type DiagPing = { ok: boolean; output: string; simple: boolean };

export type UserRow = { id: number; username: string; role: string; permissions: string[]; security_question_set: boolean; created_at: string };

export type BackupInfo = { id: string; ts: string };

export type TlsInfo = {
  enabled: boolean;
  available: boolean;
  port: string;
  fingerprint: string | null;
  cert_path: string | null;
  self_signed: boolean;
  note: string;
};

export type UpdateStatus = {
  current: string;
  latest: string | null;
  available: boolean;
  release_url: string | null;
  notes: string | null;
  published_at: string | null;
  asset_url: string | null;
  digest: string | null;
  error: string | null;
  rollback_available: boolean;
  install_dir: string;
};
