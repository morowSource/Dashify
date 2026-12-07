import * as React from "react";
import { applyDomLang, cleanupDomLang } from "./dom-i18n";

export type Lang = "ru" | "en";
const KEY = "dashify_lang";

const dict: Record<Lang, Record<string, string>> = {
  ru: {
    "nav.dashboard": "Обзор", "nav.vpn": "VPN", "nav.network": "Сеть", "nav.servers": "Серверы",
    "nav.subscriptions": "Подписки", "nav.adguard": "AdGuard", "nav.settings": "Настройки", "nav.analytics": "Аналитика", "nav.diagnostics": "Диагностика",
    "nav.users": "Пользователи", "nav.all": "Все разделы",
    "group.main": "Главное", "group.network": "Сеть", "group.manage": "Управление", "group.system": "Система",
    "network.title": "Сеть", "network.wifi": "Wi-Fi", "network.lan": "LAN / DHCP", "network.wan": "WAN",
    "network.firewall": "Firewall", "network.system": "Система", "common.edit": "Изменить",
    "common.save": "Сохранить", "common.cancel": "Отмена", "common.readonly": "Только чтение",
    "settings.mode": "Режим панели", "settings.mode.simple": "Простой", "settings.mode.advanced": "Расширенный",
    "settings.lang": "Язык", "settings.lang.auto": "Авто", "settings.writes": "Экспериментальная запись",
  },
  en: {
    "nav.dashboard": "Overview", "nav.vpn": "VPN", "nav.network": "Network", "nav.servers": "Servers",
    "nav.subscriptions": "Subscriptions", "nav.adguard": "AdGuard", "nav.settings": "Settings", "nav.analytics": "Analytics", "nav.diagnostics": "Diagnostics",
    "nav.users": "Users", "nav.all": "All sections",
    "group.main": "Main", "group.network": "Network", "group.manage": "Manage", "group.system": "System",
    "network.title": "Network", "network.wifi": "Wi-Fi", "network.lan": "LAN / DHCP", "network.wan": "WAN",
    "network.firewall": "Firewall", "network.system": "System", "common.edit": "Edit",
    "common.save": "Save", "common.cancel": "Cancel", "common.readonly": "Read-only",
    "settings.mode": "Panel mode", "settings.mode.simple": "Simple", "settings.mode.advanced": "Advanced",
    "settings.lang": "Language", "settings.lang.auto": "Auto", "settings.writes": "Experimental writes",
  },
};

const Ctx = React.createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string }>({
  lang: "ru", setLang: () => {}, t: (k) => k,
});

function detect(): Lang {
  const saved = localStorage.getItem(KEY);
  if (saved === "ru" || saved === "en") return saved;
  return (navigator.language || "").toLowerCase().startsWith("ru") ? "ru" : "en";
}

function rememberCookie(l: Lang) {
  document.cookie = `${KEY}=${l}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = React.useState<Lang>(detect);
  const setLang = (l: Lang) => { localStorage.setItem(KEY, l); rememberCookie(l); setLangState(l); };
  const t = (k: string) => dict[lang][k] ?? dict.ru[k] ?? k;
  React.useEffect(() => {
    rememberCookie(lang);
    document.documentElement.lang = lang;
    applyDomLang(lang);
    return () => cleanupDomLang();
  }, [lang]);
  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}
export const useI18n = () => React.useContext(Ctx);
