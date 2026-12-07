let csrf = "";

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (csrf && init.method && init.method !== "GET") headers.set("X-CSRF-Token", csrf);
  const res = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (res.status === 401) {
    location.href = "/login";
    throw new Error("unauthorized");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).error ?? msg; } catch {}
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  setCsrf(v: string) { csrf = v; },
  me: () => req<import("./types").Me>("/api/me"),
  status: () => req<import("./types").Status>("/api/status"),
  servers: (q: string, group: string, offset: number, limit: number) =>
    req<{ items: import("./types").Server[]; total: number }>(
      `/api/servers?q=${encodeURIComponent(q)}&group=${encodeURIComponent(group)}&offset=${offset}&limit=${limit}`
    ),
  groups: () => req<string[]>("/api/groups"),
  selectServer: (id: number) =>
    req<{ ok: boolean; active?: string; saved?: boolean; note?: string; error?: string }>("/api/servers/select", {
      method: "POST", body: JSON.stringify({ id }),
    }),
  latency: (id: number) =>
    req<{ ok: boolean; latency_ms?: number; error?: string }>(`/api/servers/${id}/latency`, { method: "POST" }),
  subscriptions: () => req<import("./types").Subscription[]>("/api/subscriptions"),
  addSubscription: (body: { name: string; url: string; user_agent?: string; hwid?: string; insecure?: boolean }) =>
    req<{ id: number }>("/api/subscriptions", { method: "POST", body: JSON.stringify(body) }),
  refreshSubscription: (id: number) =>
    req<{ ok: boolean; added?: number; error?: string }>(`/api/subscriptions/${id}/refresh`, { method: "POST" }),
  updateSubscription: (id: number, body: { name: string; url: string; user_agent?: string; hwid?: string; insecure?: boolean }) =>
    req<{ ok: boolean }>(`/api/subscriptions/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteSubscription: (id: number) => req<void>(`/api/subscriptions/${id}`, { method: "DELETE" }),
  trafficLive: () => req<import("./types").TrafficLive>("/api/traffic/live"),
  trafficHistory: (hours: number) =>
    req<{ points: import("./types").TrafficPoint[]; clients: { ip: string; rx: number; tx: number }[] }>(
      `/api/traffic/history?hours=${hours}`
    ),
  adguard: () => req<import("./types").AdGuardStatus>("/api/adguard/status"),
  adguardToggle: (enabled: boolean) =>
    req<{ ok: boolean; error?: string }>("/api/adguard/filtering", { method: "POST", body: JSON.stringify({ enabled }) }),
  settings: () => req<import("./types").Settings>("/api/settings"),
  saveSettings: (body: Partial<import("./types").Settings> & { adguard_password?: string }) =>
    req<import("./types").Settings>("/api/settings", { method: "PUT", body: JSON.stringify(body) }),
  server: (id: number) => req<import("./types").Server>(`/api/servers/${id}`),
  updateServer: (id: number, body: import("./types").ServerUpdate) =>
    req<{ ok: boolean }>(`/api/servers/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteServer: (id: number) => req<void>(`/api/servers/${id}`, { method: "DELETE" }),
  addServer: (body: { uri: string; group?: string; tag?: string }) =>
    req<{ ok: boolean; tag: string }>("/api/servers", { method: "POST", body: JSON.stringify(body) }),
  singboxLogs: (lines = 120) =>
    req<import("./types").SingboxLogs>(`/api/singbox/logs?lines=${lines}`),
  singboxConnect: () =>
    req<{ ok: boolean; output: string }>("/api/singbox/connect", { method: "POST" }),
  singboxDisconnect: () =>
    req<{ ok: boolean; output: string }>("/api/singbox/disconnect", { method: "POST" }),
  singboxRestart: () =>
    req<{ ok: boolean; output: string }>("/api/singbox/restart", { method: "POST" }),
  singboxValidate: () =>
    req<{ ok: boolean; message: string }>("/api/singbox/validate", { method: "POST" }),
  singboxRepair: () =>
    req<{ ok: boolean; output: string }>("/api/singbox/repair", { method: "POST" }),
  singboxApply: () =>
    req<{ ok: boolean; output: string }>("/api/singbox/apply", { method: "POST" }),
  rules: () => req<import("./types").Rule[]>("/api/rules"),
  addRule: (r: Omit<import("./types").Rule, "id"> & { id?: string }) =>
    req<import("./types").Rule>("/api/rules", { method: "POST", body: JSON.stringify(r) }),
  deleteRule: (id: string) => req<{ ok: boolean }>(`/api/rules/${id}`, { method: "DELETE" }),
  panel: () => req<import("./types").PanelData>("/api/panel"),
  updateWifi: (body: { band: "2.4" | "5"; ssid?: string; password?: string; channel?: string; hidden?: boolean }) =>
    req<{ ok: boolean; note: string }>("/api/panel/wifi", { method: "POST", body: JSON.stringify(body) }),
  updateLan: (body: { ip?: string; subnet?: string; dhcp_start?: string; dhcp_end?: string; lease?: string; domain?: string }) =>
    req<{ ok: boolean; note: string }>("/api/panel/lan", { method: "POST", body: JSON.stringify(body) }),
  wifiSecret: () => req<import("./types").WifiSecret>("/api/wifi/secret"),
  diagPing: (body: { host: string; count?: number; simple?: boolean }) =>
    req<import("./types").DiagPing>("/api/diag/ping", { method: "POST", body: JSON.stringify(body) }),
  users: () => req<import("./types").UserRow[]>("/api/users"),
  createUser: (body: { username: string; password: string; role?: string; permissions?: string[]; security_question?: string; security_answer?: string }) =>
    req<{ ok: boolean }>("/api/users", { method: "POST", body: JSON.stringify(body) }),
  updateUser: (id: number, body: { password?: string; role?: string; permissions?: string[]; security_question?: string; security_answer?: string }) =>
    req<{ ok: boolean }>(`/api/users/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteUser: (id: number) => req<{ ok: boolean }>(`/api/users/${id}`, { method: "DELETE" }),
  changePassword: (current: string, newPassword: string) =>
    req<{ ok: boolean }>("/api/users/me/password", { method: "POST", body: JSON.stringify({ current, new: newPassword }) }),
  setSecurity: (question: string, answer: string) =>
    req<{ ok: boolean }>("/api/users/me/security", { method: "POST", body: JSON.stringify({ question, answer }) }),
  backups: () => req<import("./types").BackupInfo[]>("/api/backups"),
  createBackup: () => req<{ ok: boolean; id: string }>("/api/backups", { method: "POST" }),
  restoreBackup: (id: string) => req<{ ok: boolean; note: string }>(`/api/backups/${id}/restore`, { method: "POST" }),
  updateWan: (body: { dns1?: string; dns2?: string }) =>
    req<{ ok: boolean; note: string }>("/api/panel/wan", { method: "POST", body: JSON.stringify(body) }),
  updateFirewall: (body: { upnp?: boolean; dmz?: boolean; dmz_ip?: string; dmz_wan?: string }) =>
    req<{ ok: boolean; note: string }>("/api/panel/firewall", { method: "POST", body: JSON.stringify(body) }),
  tls: () => req<import("./types").TlsInfo>("/api/tls"),
  setTls: (enabled: boolean, confirm?: string) =>
    req<{ ok: boolean; enabled: boolean }>("/api/tls", { method: "POST", body: JSON.stringify({ enabled, confirm }) }),
  updateStatus: () => req<import("./types").UpdateStatus>("/api/update"),
  applyUpdate: () => req<{ ok: boolean; version: string; note: string }>("/api/update/apply", { method: "POST" }),
  rollbackUpdate: () => req<{ ok: boolean; note: string }>("/api/update/rollback", { method: "POST" }),
  logout: () => req<void>("/api/logout", { method: "POST" }),
};
