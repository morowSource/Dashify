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
  ["? Текущий config.xml будет перезаписан.", "? The current config.xml will be overwritten."],
  [". Панель перезапускается…", ". The panel is restarting…"],
  [".ru — напрямую", ".ru — direct"],
  [".ru напрямую", ".ru direct"],
  ["· управление фильтрацией по API", "· filtering control via API"],
  ["«Проверить» генерирует конфиг и валидирует его без рестарта. «Подключить» и «Применить» перезапускают sing-box (с бэкапом). «Выбрать» использует Clash API без разрыва, если он включён.", "“Validate” builds and checks the config without a restart. “Connect” and “Apply” restart sing-box (with a backup). “Select” uses the Clash API without dropping the tunnel when it is enabled."],
  ["» и её серверы?", "” and its servers?"],
  ["24 часа", "24 hours"],
  ["Автообновление", "Auto-update"],
  ["Автообновление сохранено", "Auto-update saved"],
  ["Адрес", "Address"],
  ["активен", "active"],
  ["Активен:", "Active:"],
  ["активных", "active"],
  ["без Clash API", "without Clash API"],
  ["без USB", "no USB"],
  ["Безопасность", "Security"],
  ["в текущей выборке", "in the current selection"],
  ["Варианты", "Variants"],
  ["Включение не открывает порт само по себе. Чтобы панель была доступна из интернета, нужен проброс TCP-порта на роутере и публичный IP у провайдера. Если IP за CGNAT — проброс не сработает.", "Enabling this does not open the port by itself. Internet access requires a TCP port forward on the router and a public IP from the ISP. Behind CGNAT a forward will not work."],
  ["Включить HTTPS", "Enable HTTPS"],
  ["Войти", "Sign in"],
  ["Восстановить", "Restore"],
  ["Выключить", "Disable"],
  ["Выключить HTTPS-доступ из интернета?", "Disable HTTPS internet access?"],
  ["График", "Chart"],
  ["График трафика", "Traffic chart"],
  ["Данных пока нет", "No data yet"],
  ["Добавлен:", "Added:"],
  ["Добавьте ссылку с серверами. Панель скачает её и разложит по SQLite.", "Add a link with servers. The panel will download it and store it in SQLite."],
  ["Доля блокировок", "Blocked ratio"],
  ["Домены и подсети: напрямую, через VPN или блок.", "Domains and subnets: direct, via VPN, or blocked."],
  ["Доступ и логи", "Access and logs"],
  ["Доступ из интернета", "Internet access"],
  ["доступно", "available"],
  ["Другие инструменты (traceroute/DNS/интерфейсы) — в следующем обновлении.", "Other tools (traceroute/DNS/interfaces) are coming in a later update."],
  ["живая нагрузка, последние 60 замеров", "live load, last 60 samples"],
  ["Заблокировано", "Blocked"],
  ["Загружаю настройки…", "Loading settings…"],
  ["загрузка…", "loading…"],
  ["задан — оставьте пустым", "set — leave empty"],
  ["Задержки", "Latency"],
  ["Запись в MIB выключена.", "MIB writes are disabled."],
  ["Запись в MIB выключена. Включите «Экспериментальную запись» в настройках после проверки.", "MIB writes are disabled. Enable Experimental writes in Settings after checking them."],
  ["Запись выключена.", "Writes are disabled."],
  ["Запись Wi‑Fi/LAN; перед каждой записью создаётся снапшот.", "Wi-Fi/LAN writes; a snapshot is created before each write."],
  ["Запросы", "Queries"],
  ["из", "of"],
  ["Интерфейс, сеть, AdGuard, правила и бэкапы.", "Interface, network, AdGuard, rules, and backups."],
  ["использовано", "used"],
  ["Использовать", "Use"],
  ["Использовать сервер", "Use server"],
  ["История из SQLite на USB и текущая нагрузка по клиентам.", "History from SQLite on USB plus current per-client load."],
  ["История появится после нескольких замеров.", "History will appear after a few samples."],
  ["История, дней", "History, days"],
  ["Каталог конфигурации", "Configuration directory"],
  ["Каталог установки", "Install directory"],
  ["Лимит серверов", "Server limit"],
  ["Маршрутизация сохранена. Нажмите «Применить».", "Routing saved. Press Apply."],
  ["Можно продолжать", "You can continue"],
  ["Назад", "Back"],
  ["Название", "Name"],
  ["Например: кличка питомца", "For example: pet name"],
  ["Настройка сервера", "Server settings"],
  ["Не проверять TLS", "Skip TLS verification"],
  ["Не удалось выбрать", "Could not select"],
  ["Не удалось выбрать сервер", "Could not select the server"],
  ["необязательно", "optional"],
  ["Нет данных", "No data"],
  ["Нет данных по клиентам", "No client data"],
  ["Нет доступа.", "Access denied."],
  ["обновление каждые 5 сек", "updates every 5 s"],
  ["Обновления панели", "Panel updates"],
  ["Опубликовано", "Published"],
  ["Основная", "Main"],
  ["Отдельный HTTPS-порт с самоподписанным сертификатом. Проброс порта настраивается вручную на роутере.", "A separate HTTPS port with a self-signed certificate. The port forward is configured manually on the router."],
  ["Откатить", "Roll back"],
  ["Откатить последнее обновление", "Roll back the last update"],
  ["Откатить последнее обновление?", "Roll back the last update?"],
  ["Отключённые не попадут в новый конфиг", "Disabled servers will not be included in the new config"],
  ["Открыть релиз", "Open release"],
  ["Отпечаток", "Fingerprint"],
  ["Отпечаток сертификата", "Certificate fingerprint"],
  ["Панель скачает архив с GitHub, проверит SHA-256, заменит бинарник и статику и перезапустится. Старая версия сохранится для отката.", "The panel will download the archive from GitHub, verify SHA-256, replace the binary and static files, and restart. The previous version is kept for rollback."],
  ["Пароль администратора должен быть сильным. Панель получает доступ к VPN, Wi-Fi и конфигурации роутера.", "The administrator password must be strong. The panel can control VPN, Wi-Fi, and router configuration."],
  ["Пинг доменов и IP. Команды не передаются в shell; разделители отклоняются.", "Ping domains and IPs. Commands are not passed to a shell; separators are rejected."],
  ["Повторить", "Retry"],
  ["Подключение, серверы и конфигурация sing-box.", "Connection, servers, and sing-box configuration."],
  ["подписок", "subscriptions"],
  ["Подписок нет", "No subscriptions"],
  ["Поиск, проверка задержки и переключение активного узла.", "Search, latency checks, and active node switching."],
  ["Показано", "Showing"],
  ["Показать ещё", "Show more"],
  ["Полный редактор правил — после проверки MIB-таблиц PORT_FW_TBL/ACL на живом роутере.", "The full rules editor will come after verifying the PORT_FW_TBL/ACL MIB tables on the live router."],
  ["ПОНЯЛ", "I UNDERSTAND"],
  ["Порт", "Port"],
  ["Последнее подтверждение. После включения любой, кто знает адрес и пароль, сможет управлять роутером. Убедитесь, что проброс порта ограничен и пароль надёжен.", "Final confirmation. After enabling, anyone with the address and password can manage the router. Make sure the port forward is limited and the password is strong."],
  ["Применяю…", "Applying…"],
  ["Проверка раз в 6 часов и установка новой версии без участия пользователя.", "Check every 6 hours and install a new version without prompting."],
  ["Проверяю AdGuard…", "Checking AdGuard…"],
  ["Проверяю GitHub…", "Checking GitHub…"],
  ["Продолжить", "Continue"],
  ["Публикация панели в интернет", "Expose the panel to the internet"],
  ["Разрешить `curl -k` для этой подписки", "Allow `curl -k` for this subscription"],
  ["Релизов пока нет. Опубликуйте тег vX.Y.Z — workflow соберёт архив.", "No releases yet. Push a vX.Y.Z tag and the workflow will build the archive."],
  ["Роли, права и шаблоны. Доступно администратору.", "Roles, permissions, and templates. Visible to the administrator."],
  ["роль:", "role:"],
  ["Российские домены мимо VPN, остальное — через выбранный сервер.", "Russian domains bypass VPN; everything else goes through the selected server."],
  ["Российские домены мимо VPN.", "Russian domains bypass VPN."],
  ["Сбросить пароль:", "Reset password:"],
  ["Сейчас вверх", "Now up"],
  ["Сейчас вниз", "Now down"],
  ["серверов", "servers"],
  ["Серверов", "Servers"],
  ["серверов в базе", "servers in the database"],
  ["Сертификат самоподписанный: браузер предупредит. Проверьте отпечаток перед вводом пароля.", "The certificate is self-signed: the browser will warn. Verify the fingerprint before entering the password."],
  ["создан", "created"],
  ["Состояние туннеля, трафик и быстрый доступ к серверам.", "Tunnel state, traffic, and quick access to servers."],
  ["Сохранить вопрос", "Save question"],
  ["Среднее время", "Average time"],
  ["Ссылка, заголовки и обновление. Ссылки и HWID хранятся только в базе на роутере.", "Link, headers, and refresh. Links and HWID are stored only in the router database."],
  ["Стоковые настройки через configd/MIB. Чтение проверено на живом роутере.", "Stock settings via configd/MIB. Reading has been verified on the live router."],
  ["точек", "points"],
  ["Трафик, клиенты, задержки, система и GPON.", "Traffic, clients, latency, system, and GPON."],
  ["Удалить подписку «", "Delete subscription «"],
  ["Удалить пользователя", "Delete user"],
  ["Удалить сервер «", "Delete server «"],
  ["Управление: включение/выключение фильтрации, статистика, топ клиентов. Фильтры и upstreams меняются на стороне AdGuard Home.", "Control: enable/disable filtering, statistics, top clients. Filters and upstreams are managed inside AdGuard Home."],
  ["Установить", "Install"],
  ["Установить обновление?", "Install the update?"],
  ["Установлено", "Installed"],
  ["Часы автообновления", "Auto-refresh hours"],
  ["читаю MIB…", "reading MIB…"],
  ["Я понимаю риски и хочу включить HTTPS-доступ.", "I understand the risks and want to enable HTTPS access."],
  ["Admin — всё", "Admin — everything"],
  ["Dashify загружается…", "Dashify is loading…"],
  ["DNS-фильтрация, статистика и управление по API.", "DNS filtering, statistics, and API control."],
  ["GitHub Releases, SHA-256 из API и ручной откат.", "GitHub Releases, SHA-256 from the API, and manual rollback."],
  ["GPON-статус и оптика: следующий шаг после проверки OMCI-запросов.", "GPON status and optics: the next step after verifying OMCI requests."],
  ["HTTPS на этом роутере использует самоподписанный сертификат: браузер покажет предупреждение один раз.", "HTTPS on this router uses a self-signed certificate: the browser will warn you once."],
  ["HWID задан", "HWID set"],
  ["Operator — сеть/VPN", "Operator — network/VPN"],
  ["sing-box не отвечает", "sing-box is not responding"],
  ["URL подписки", "Subscription URL"],
  ["UUID устройства (необязательно)", "Device UUID (optional)"],
  ["Viewer — только чтение", "Viewer — read-only"],
  ["Починить сеть", "Repair network"],
  ["Не удалось выбрать", "Could not select"],
  ["«Проверить» генерирует конфиг и валидирует его без рестарта. «Подключить» и «Применить» перезапускают sing-box (с бэкапом). «Выбрать» использует Clash API без разрыва, если он включён. «Починить сеть» останавливает sing-box и снимает redirect/NAT, если после выключения пропал интернет.", "“Validate” builds and checks the config without a restart. “Connect” and “Apply” restart sing-box (with a backup). “Select” uses the Clash API without dropping the tunnel when it is enabled. “Repair network” stops sing-box and removes redirect/NAT rules if internet is lost after disconnecting."],
  ["Включать VPN при запуске", "Start VPN on boot"],
  ["Автоматически поднимать туннель после старта панели.", "Automatically bring the tunnel up after the panel starts."],
  ["VPN autostart", "VPN autostart"],
  ["Автозапуск VPN", "Start VPN on boot"],
  ["Автозапуск VPN сохранён", "VPN autostart saved"],
  ["Поднимать туннель через 15 секунд после старта панели.", "Bring the tunnel up 15 seconds after the panel starts."],
  ["Ссылка, User-Agent, HWID и обновление", "Link, User-Agent, HWID and refresh"],
  ["Изменить подписку", "Edit subscription"],
  ["Добавить подписку", "Add subscription"],
  ["Свой…", "Custom…"],
  ["Свой User-Agent", "Custom User-Agent"],
  ["Разрешить curl -k для этой подписки", "Allow curl -k for this subscription"],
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
