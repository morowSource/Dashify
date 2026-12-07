const pairs: [string, string][] = [
  ["Обзор", "Overview"], ["Скорость", "Speed"], ["Трафик", "Traffic"], ["Аналитика", "Analytics"],
  ["Диагностика", "Diagnostics"], ["Серверы", "Servers"], ["Сеть", "Network"], ["Настройки", "Settings"],
  ["Пользователи", "Users"], ["Подписки", "Subscriptions"], ["Правила", "Rules"], ["Система", "System"],
  ["Главное", "Main"], ["Управление", "Manage"], ["Все разделы", "All sections"], ["Выйти", "Log out"],
  ["Активный сервер", "Active server"], ["Аптайм", "Uptime"], ["Память", "Memory"], ["Сейчас", "Now"],
  ["Роутер на связи", "Router online"], ["Нет связи", "Offline"], ["не выбран", "not selected"],
  ["сервер не выбран", "server not selected"], ["нет серверов", "no servers"], ["проверьте sing-box", "check sing-box"],
  ["Clash API доступен", "Clash API available"], ["Clash API не включён", "Clash API disabled"],
  ["sing-box запущен", "sing-box running"], ["sing-box выключен", "sing-box stopped"], ["sing-box работает", "sing-box running"],
  ["VPN активен", "VPN active"], ["VPN не отвечает", "VPN down"],
  ["Живой график, последние 60 замеров", "Live chart, last 60 samples"],
  ["Быстрый выбор из подписки", "Quick pick from subscription"], ["Все серверы", "All servers"],
  ["Серверов пока нет", "No servers yet"], ["Добавьте подписку — серверы появятся здесь.", "Add a subscription — servers will appear here."],
  ["Добавить подписку", "Add subscription"], ["Выбрать", "Select"], ["Активен", "Active"],
  ["Проверить задержку", "Check latency"], ["Поиск по имени, хосту, группе…", "Search by name, host, group…"],
  ["Серверов не найдено", "No servers found"], ["Измените запрос или добавьте подписку на странице «Подписки».", "Change the query or add a subscription."],
  ["Поиск сервера…", "Search servers…"], ["Все группы", "All groups"], ["Серверов нет", "No servers"],
  ["Добавьте подписку или URI ниже.", "Add a subscription or a URI below."], ["Добавить", "Add"],
  ["Добавить сервер", "Add server"], ["Группа", "Group"],
  ["После добавления нажмите «Применить», чтобы включить сервер в конфиг.", "Press Apply to include the server in the config."],
  ["Маршрутизация", "Routing"], ["Логи sing-box", "sing-box logs"], ["Обновить", "Refresh"],
  ["Показать", "Show"], ["Скрыть", "Hide"], ["последние строки", "last lines"], ["пусто", "empty"],
  ["Подключено", "Connected"], ["Отключено", "Disconnected"], ["Отключить", "Disconnect"],
  ["Подключить", "Connect"], ["Перезапуск", "Restart"], ["Применить", "Apply"], ["Проверить", "Validate"],
  ["Через VPN", "Via VPN"], ["Напрямую", "Direct"], ["Блокировать", "Block"],
  ["Домен и поддомены", "Domain and subdomains"], ["Точный домен", "Exact domain"], ["IP / подсеть", "IP / subnet"],
  ["Тип", "Type"], ["Значение", "Value"], ["Действие", "Action"], ["Правила маршрутизации", "Routing rules"],
  ["Добавить правило", "Add rule"], ["Новое правило", "New rule"], ["Правил пока нет.", "No rules yet."],
  ["Удалить", "Delete"], ["После изменения правил нажмите «Применить» на странице VPN.", "After changing rules press Apply on the VPN page."],
  ["Отмена", "Cancel"], ["Сохранить", "Save"], ["Сохранено", "Saved"], ["Готово", "Done"],
  ["В простом режиме разделители команд и пробелы запрещены.", "Command separators and spaces are blocked in Simple mode."],
  ["Разделители команд и спецсимволы запрещены. Введите только домен или IP.", "Command separators and special characters are blocked. Enter a domain or IP only."],
  ["Домен или IP", "Domain or IP"], ["Пакетов", "Packets"], ["Запустить", "Run"], ["Результат", "Result"],
  ["ping завершился с ошибкой", "ping failed"], ["ICMP, без shell-инъекций", "ICMP, no shell injection"],
  ["Топ клиентов", "Top clients"], ["Задержки серверов", "Server latency"], ["Объём RX", "RX volume"],
  ["Объём TX", "TX volume"], ["Трафик за период", "Traffic for period"], ["1 час", "1 hour"],
  ["24 ч", "24 h"], ["7 дней", "7 days"], ["30 дней", "30 days"], ["Авто", "Auto"],
  ["нет данных", "no data"], ["мало данных", "not enough data"], ["Модель", "Model"],
  ["Модель, режим и скорость; оптика зависит от прошивки", "Model, mode and speed; optics depends on firmware"],
  ["Оптическая телеметрия (RX/TX power, температура) в стоке недоступна. Показаны только модель, режим, скорость, OLT и SN.", "Optical telemetry (RX/TX power, temperature) is not exposed by stock firmware. Only model, mode, speed, OLT and SN are available."],
  ["Wi-Fi доступ", "Wi-Fi access"], ["Пароль и QR для 2.4 и 5 ГГц.", "Password and QR for 2.4 and 5 GHz."],
  ["Показать пароль и QR", "Show password and QR"], ["2.4 ГГц", "2.4 GHz"], ["5 ГГц", "5 GHz"],
  ["без пароля", "no password"], ["задан", "set"], ["не задан", "not set"], ["2.4 GHz отключён", "2.4 GHz disabled"],
  ["5 GHz отключён", "5 GHz disabled"], ["Скрытый", "Hidden"], ["Ширина", "Width"], ["Канал", "Channel"],
  ["Скрытый SSID", "Hidden SSID"], ["LAN / DHCP", "LAN / DHCP"], ["Маска", "Netmask"], ["DHCP", "DHCP"],
  ["Режим DHCP", "DHCP mode"], ["Пул", "Pool"], ["Домен", "Domain"], ["Шлюз", "Gateway"],
  ["Изменить", "Edit"], ["Только чтение", "Read-only"], ["WAN / GPON", "WAN / GPON"],
  ["WAN mode", "WAN mode"], ["PHY port", "PHY port"], ["Downstream", "Downstream"],
  ["Firewall / NAT", "Firewall / NAT"], ["Проброс портов", "Port forwarding"], ["DMZ", "DMZ"],
  ["UPnP", "UPnP"], ["ACL", "ACL"], ["Пользователь", "User"], ["NTP server", "NTP server"],
  ["Syslog mode", "Syslog mode"], ["Syslog level", "Syslog level"], ["Загружаю настройки MIB…", "Loading MIB settings…"],
  ["обновляю…", "refreshing…"], ["запись включена", "writes enabled"], ["только чтение", "read-only"],
  ["RW-режим", "RW mode"], ["Запись Wi-Fi/LAN; перед каждой записью создаётся снапшот.", "Write Wi-Fi/LAN; a snapshot is created before each write."],
  ["Режим панели", "Panel mode"], ["Simple скрывает расширенные разделы.", "Simple hides advanced sections."],
  ["Язык", "Language"], ["Авто по браузеру; выбор запоминается.", "Auto by browser; the choice is saved."],
  ["Интерфейс", "Interface"], ["Общие", "General"], ["Экспериментальная запись", "Experimental writes"],
  ["Бэкапы конфигурации", "Configuration backups"], ["Авто раз в 24 ч, хранение 36 ч; снапшот перед записью.", "Auto every 24 h, 36 h retention; snapshot before writes."],
  ["Создать", "Create"], ["Бэкапов пока нет.", "No backups yet."], ["Учётные записи", "Accounts"],
  ["Шаблоны: Admin / Operator / Viewer", "Templates: Admin / Operator / Viewer"], ["Нет пользователей", "No users"],
  ["Добавить пользователя", "Add user"], ["Новый пользователь", "New user"], ["Логин", "Username"],
  ["Роль", "Role"], ["Права", "Permissions"], ["Вопрос", "Question"], ["Ответ", "Answer"],
  ["Контрольный вопрос", "Security question"], ["Мой пароль", "My password"], ["Текущий", "Current"],
  ["Новый", "New"], ["Изменить пароль", "Change password"], ["Контрольный вопрос сохранён", "Security question saved"],
  ["Пароль изменён", "Password changed"], ["Сбросить пароль", "Reset password"], ["Сбросить", "Reset"],
  ["Повторите пароль", "Confirm password"], ["Сеть: чтение", "Network: read"], ["Сеть: запись", "Network: write"],
  ["да", "yes"], ["нет", "no"], ["включена", "enabled"], ["выключена", "disabled"],
  ["фильтрация включена", "filtering enabled"], ["фильтрация выключена", "filtering disabled"],
  ["выполняется…", "running…"], ["Простой", "Simple"], ["Расширенный", "Advanced"],
  ["AdGuard Home не настроен", "AdGuard Home is not configured"],
  ["AdGuard не отвечает", "AdGuard is not responding"],
  ["Укажите URL и учётные данные AdGuard Home в настройках. Панель не встраивает AGH — она управляет уже установленным экземпляром по API.", "Set the AdGuard Home URL and credentials in Settings. The panel manages an existing AGH instance via API."],
  ["Фильтрация AdGuard", "AdGuard filtering"], ["Проверьте URL и доступность API.", "Check the URL and API availability."],
  ["Ошибка AdGuard", "AdGuard error"], ["Ошибка обновления", "Update error"],
  ["Проверьте URL и доступность API.", "Check the URL and API availability."],
  ["Пароль", "Password"], ["Новый пароль", "New password"], ["Пароль Wi-Fi", "Wi-Fi password"],
  ["Модель", "Model"], ["MAC с задней крышки", "MAC from the back label"],
  ["Клонирование MAC", "MAC clone"], ["DNS1", "DNS1"], ["DNS2", "DNS2"],
];
const EN = new Map<string, string>(pairs);

const originals = new WeakMap<Text, string>();
const attrOriginals = new WeakMap<Element, Record<string, string>>();
let observer: MutationObserver | null = null;
let applying = false;

function translateText(node: Text, en: boolean) {
  const text = node.nodeValue ?? "";
  const trimmed = text.trim();
  if (!trimmed) return;
  if (en) {
    const tr = EN.get(trimmed);
    if (tr) {
      if (!originals.has(node)) originals.set(node, text);
      const i = text.indexOf(trimmed);
      node.nodeValue = text.slice(0, i) + tr + text.slice(i + trimmed.length);
    }
  } else {
    const orig = originals.get(node);
    if (orig != null) node.nodeValue = orig;
  }
}

function translateAttrs(el: Element, en: boolean) {
  const attrs = ["placeholder", "title", "aria-label"];
  let saved = attrOriginals.get(el);
  for (const a of attrs) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const trimmed = v.trim();
    if (en) {
      const tr = EN.get(trimmed);
      if (tr) {
        if (!saved) { saved = {}; attrOriginals.set(el, saved); }
        if (!(a in saved)) saved[a] = v;
        el.setAttribute(a, tr);
      }
    } else if (saved && a in saved) el.setAttribute(a, saved[a]);
  }
}

const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "PRE", "CODE"]);

function walk(node: Node, en: boolean) {
  if (node.nodeType === Node.TEXT_NODE) { translateText(node as Text, en); return; }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as Element;
  if (SKIP.has(el.tagName)) return;
  translateAttrs(el, en);
  for (const ch of Array.from(el.childNodes)) walk(ch, en);
}

export function applyDomLang(lang: "ru" | "en") {
  observer?.disconnect(); observer = null;
  if (!document.body) return;
  walk(document.body, lang === "en");
  if (lang !== "en") return;
  observer = new MutationObserver((records) => {
    if (applying) return;
    applying = true;
    try {
      for (const r of records) {
        if (r.type === "childList") r.addedNodes.forEach((n) => walk(n, true));
        else if (r.type === "characterData" && r.target.nodeType === Node.TEXT_NODE) translateText(r.target as Text, true);
        else if (r.type === "attributes" && r.target.nodeType === Node.ELEMENT_NODE) translateAttrs(r.target as Element, true);
      }
    } finally { applying = false; }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
}

export function cleanupDomLang() {
  observer?.disconnect(); observer = null;
  if (document.body) walk(document.body, false);
}
