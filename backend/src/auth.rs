use argon2::password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::http::{header, HeaderMap, StatusCode};
use rusqlite::{params, OptionalExtension};
use serde::Deserialize;

use crate::config::Config;
use crate::db;
use crate::error::ApiError;

pub const COOKIE: &str = "dashify_session";

#[derive(Debug, Clone)]
pub struct Session {
    pub user_id: i64,
    pub username: String,
    pub role: String,
    pub csrf: String,
}

#[derive(Deserialize)]
pub struct LoginForm {
    pub username: String,
    pub password: String,
}

pub fn hash_password(password: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| anyhow::anyhow!("hash: {e}"))?
        .to_string();
    Ok(hash)
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(hash) else { return false };
    Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok()
}

pub fn ensure_admin(cfg: &Config, conn: &rusqlite::Connection) -> anyhow::Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))?;
    if count > 0 { return Ok(()); }
    let Some(password) = cfg.admin_password.clone() else {
        // First run: no users; the setup wizard creates the admin.
        return Ok(());
    };
    let hash = hash_password(&password)?;
    conn.execute(
        "INSERT INTO users(username,password_hash,role,permissions,created_at) VALUES('admin',?1,'admin','[\"all\"]',?2)",
        params![hash, db::now()],
    )?;
    tracing::warn!("admin created from DASHIFY_ADMIN_PASSWORD");
    Ok(())
}

pub fn create_session(conn: &rusqlite::Connection, user_id: i64) -> anyhow::Result<(String, String)> {
    let id = uuid::Uuid::new_v4().to_string();
    let mut csrf = String::new();
    for _ in 0..32 {
        csrf.push_str(&format!("{:02x}", rand::random::<u8>()));
    }
    let expires = (chrono::Utc::now() + chrono::Duration::days(7)).to_rfc3339();
    conn.execute(
        "INSERT INTO sessions(id,user_id,csrf,expires_at,created_at) VALUES(?1,?2,?3,?4,?5)",
        params![id, user_id, csrf, expires, db::now()],
    )?;
    Ok((id, csrf))
}

pub fn session_cookie(id: &str) -> String {
    format!("{COOKIE}={id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800")
}

pub fn clear_cookie() -> String {
    format!("{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0")
}

fn cookie_named(headers: &HeaderMap, name: &str) -> Option<String> {
    for h in headers.get_all(header::COOKIE) {
        let Ok(s) = h.to_str() else { continue };
        for part in s.split(';') {
            let part = part.trim();
            if let Some(v) = part.strip_prefix(&format!("{name}=")) {
                return Some(v.to_string());
            }
        }
    }
    None
}

fn cookie_value(headers: &HeaderMap) -> Option<String> {
    cookie_named(headers, COOKIE)
}

/// Pick the interface language for server-rendered pages. An explicit
/// `dashify_lang` cookie wins; otherwise the first Accept-Language tag decides.
pub fn wants_en(headers: &HeaderMap) -> bool {
    if let Some(v) = cookie_named(headers, "dashify_lang") {
        return v.eq_ignore_ascii_case("en");
    }
    let Some(raw) = headers.get(header::ACCEPT_LANGUAGE).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let first = raw.split(',').next().unwrap_or("").trim().to_ascii_lowercase();
    first.starts_with("en")
}

fn tr<'a>(en: bool, ru: &'a str, eng: &'a str) -> &'a str {
    if en { eng } else { ru }
}

pub fn current_session(conn: &rusqlite::Connection, headers: &HeaderMap) -> Option<Session> {
    let sid = cookie_value(headers)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.query_row(
        "SELECT u.id,u.username,u.role,s.csrf FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?1 AND s.expires_at>?2",
        params![sid, now],
        |r| Ok(Session { user_id: r.get(0)?, username: r.get(1)?, role: r.get(2)?, csrf: r.get(3)? }),
    ).optional().ok().flatten()
}

pub fn require(conn: &rusqlite::Connection, headers: &HeaderMap, need_csrf: bool) -> Result<Session, ApiError> {
    let s = current_session(conn, headers).ok_or_else(|| ApiError::unauthorized("Требуется авторизация"))?;
    if need_csrf {
        let token = headers.get("x-csrf-token").and_then(|v| v.to_str().ok()).unwrap_or("");
        if token != s.csrf {
            return Err(ApiError::new(StatusCode::FORBIDDEN, "CSRF"));
        }
    }
    Ok(s)
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

pub fn login_html(error: Option<&str>, en: bool) -> String {
    let err = error.map(|e| format!("<div class=\"err\">{}</div>", esc(e))).unwrap_or_default();
    let lang = tr(en, "ru", "en");
    let title = tr(en, "Dashify — вход", "Dashify — sign in");
    let subtitle = tr(en, "панель роутера", "router panel");
    let login = tr(en, "Логин", "Username");
    let password = tr(en, "Пароль", "Password");
    let submit = tr(en, "Войти", "Sign in");
    let forgot = tr(en, "Забыли пароль?", "Forgot password?");
    let local = tr(en, "HTTP · только локальная сеть", "HTTP · local network only");
    format!(r#"<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
:root{{color-scheme:dark}}
*{{box-sizing:border-box}}
body{{margin:0;min-height:100dvh;display:grid;place-items:center;background:#08090b;color:#e7e9ed;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}}
.wrap{{width:min(380px,92vw);padding:28px;border:1px solid rgba(255,255,255,.08);border-radius:20px;background:linear-gradient(180deg,rgba(255,255,255,.03),transparent 45%),#0f1114}}
.brand{{display:flex;align-items:center;gap:12px;margin-bottom:22px}}
.mark{{width:38px;height:38px;border-radius:12px;border:1px solid rgba(255,255,255,.12);display:grid;place-items:center;color:#c8f751;font-weight:700}}
h1{{font-size:18px;margin:0;letter-spacing:-.03em}} p{{margin:4px 0 0;color:#9aa1ad;font-size:12px}}
label{{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:#6b7280;margin:14px 0 6px}}
input{{width:100%;height:42px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:#121418;color:#e7e9ed;padding:0 12px;outline:none;font-size:14px}}
input:focus{{border-color:rgba(255,255,255,.2)}}
button{{margin-top:18px;width:100%;height:44px;border-radius:12px;border:0;background:#c8f751;color:#0a0b0d;font-weight:600;font-size:14px;cursor:pointer}}
button:hover{{background:#d4ff62}}
.err{{margin-top:14px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,107,107,.25);background:rgba(255,107,107,.07);color:#ff8b8b;font-size:12px}}
.foot{{margin-top:18px;font-size:10.5px;color:#6b7280;text-align:center}}
</style></head><body>
<form class="wrap" method="post" action="/login">
  <div class="brand"><div class="mark">D</div><div><h1>Dashify</h1><p>{subtitle}</p></div></div>
  <label>{login}</label><input name="username" autocomplete="username" autofocus>
  <label>{password}</label><input name="password" type="password" autocomplete="current-password">
  {err}
  <button type="submit">{submit}</button>
  <div class="foot"><a href="/forgot" style="color:#c8f751;text-decoration:none">{forgot}</a> · {local}</div>
</form></body></html>"#)
}

pub fn setup_html(error: Option<&str>, en: bool) -> String {
    let err = error.map(|e| format!("<div class=\"err\">{}</div>", esc(e))).unwrap_or_default();
    let lang = tr(en, "ru", "en");
    let title = tr(en, "Dashify — первый запуск", "Dashify — first run");
    let heading = tr(en, "Первый запуск", "First run");
    let intro = tr(en, "Создайте администратора и выберите режим панели.", "Create the administrator and choose how much of the panel to show.");
    let login = tr(en, "Логин", "Username");
    let password = tr(en, "Пароль", "Password");
    let confirm = tr(en, "Повторите пароль", "Repeat password");
    let mode = tr(en, "Режим", "Mode");
    let adv = tr(en, "Advanced — все разделы", "Advanced — every section");
    let simple = tr(en, "Simple — Wi-Fi, WAN, VPN", "Simple — Wi-Fi, WAN, VPN");
    let submit = tr(en, "Создать панель", "Create panel");
    let foot = tr(en, "После создания войдите с этим логином и паролем.", "After creating it, sign in with this username and password.");
    format!(r#"<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
:root{{color-scheme:dark}}*{{box-sizing:border-box}}
body{{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0a0c10;color:#eef0f4;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}}
.wrap{{width:min(420px,94vw);padding:26px;border:1px solid rgba(255,255,255,.08);border-radius:18px;background:#101318}}
h1{{font-size:18px;margin:0 0 4px;letter-spacing:-.03em}}p{{margin:0 0 14px;color:#9aa3ae;font-size:12px}}
label{{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.12em;color:#6b7480;margin:12px 0 5px}}
input,select{{width:100%;height:40px;border-radius:11px;border:1px solid rgba(255,255,255,.1);background:#14181e;color:#eef0f4;padding:0 11px;outline:none;font-size:13px}}
button{{margin-top:16px;width:100%;height:42px;border-radius:11px;border:0;background:#c8f751;color:#0a0c10;font-weight:600;cursor:pointer}}
.err{{margin-top:12px;padding:9px 11px;border-radius:9px;border:1px solid rgba(255,107,107,.25);background:rgba(255,107,107,.07);color:#ff8b8b;font-size:11.5px}}
.foot{{margin-top:12px;font-size:10.5px;color:#6b7480;text-align:center}}
</style></head><body><form class="wrap" method="post" action="/setup">
<h1>{heading}</h1><p>{intro}</p>
<label>{login}</label><input name="username" autocomplete="username" autofocus>
<label>{password}</label><input name="password" type="password">
<label>{confirm}</label><input name="confirm" type="password">
<label>{mode}</label><select name="mode"><option value="advanced">{adv}</option><option value="simple">{simple}</option></select>
{err}
<button type="submit">{submit}</button>
<div class="foot">{foot}</div>
</form></body></html>"#)
}

pub fn forgot_html(error: Option<&str>, success: bool, en: bool) -> String {
    let msg = if success {
        if en {
            "<div class=\"ok\">Password changed. <a href=\"/login\" style=\"color:#c8f751\">Sign in</a></div>".to_string()
        } else {
            "<div class=\"ok\">Пароль изменён. <a href=\"/login\" style=\"color:#c8f751\">Войти</a></div>".to_string()
        }
    } else if let Some(e) = error {
        format!("<div class=\"err\">{}</div>", esc(e))
    } else { String::new() };
    let lang = tr(en, "ru", "en");
    let title = tr(en, "Dashify — сброс пароля", "Dashify — reset password");
    let heading = tr(en, "Сброс пароля", "Reset password");
    let intro = tr(en, "Контрольный вопрос или данные с наклейки роутера.", "Use the security answer or the details on the router label.");
    let login = tr(en, "Логин", "Username");
    let new_password = tr(en, "Новый пароль", "New password");
    let answer = tr(en, "Ответ на контрольный вопрос", "Security answer");
    let sep = tr(en, "или данные роутера", "or router details");
    let model = tr(en, "Модель", "Model");
    let mac = tr(en, "MAC с задней крышки", "MAC from the back label");
    let wifi = tr(en, "Пароль Wi-Fi", "Wi-Fi password");
    let submit = tr(en, "Сбросить пароль", "Reset password");
    let back = tr(en, "Назад ко входу", "Back to sign in");
    format!(r#"<!doctype html>
<html lang="{lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
:root{{color-scheme:dark}}*{{box-sizing:border-box}}
body{{margin:0;min-height:100dvh;display:grid;place-items:center;background:#0a0c10;color:#eef0f4;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}}
.wrap{{width:min(440px,94vw);padding:26px;border:1px solid rgba(255,255,255,.08);border-radius:18px;background:#101318}}
h1{{font-size:18px;margin:0 0 4px;letter-spacing:-.03em}}p{{margin:0 0 14px;color:#9aa3ae;font-size:12px}}
label{{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.12em;color:#6b7480;margin:12px 0 5px}}
input{{width:100%;height:40px;border-radius:11px;border:1px solid rgba(255,255,255,.1);background:#14181e;color:#eef0f4;padding:0 11px;outline:none;font-size:13px}}
button{{margin-top:16px;width:100%;height:42px;border-radius:11px;border:0;background:#c8f751;color:#0a0c10;font-weight:600;cursor:pointer}}
.sep{{margin:14px 0 4px;font-size:10.5px;color:#6b7480;border-top:1px solid rgba(255,255,255,.08);padding-top:10px}}
.err{{margin-top:12px;padding:9px 11px;border-radius:9px;border:1px solid rgba(255,107,107,.25);background:rgba(255,107,107,.07);color:#ff8b8b;font-size:11.5px}}
.ok{{margin-top:12px;padding:9px 11px;border-radius:9px;border:1px solid rgba(126,231,135,.25);background:rgba(126,231,135,.07);color:#7ee787;font-size:11.5px}}
.foot{{margin-top:12px;font-size:10.5px;color:#6b7480;text-align:center}} .foot a{{color:#c8f751;text-decoration:none}}
</style></head><body><form class="wrap" method="post" action="/forgot">
<h1>{heading}</h1><p>{intro}</p>
<label>{login}</label><input name="username" autocomplete="username" autofocus>
<label>{new_password}</label><input name="new_password" type="password">
<label>{answer}</label><input name="answer">
<div class="sep">{sep}</div>
<label>{model}</label><input name="model" placeholder="804GW-DG">
<label>{mac}</label><input name="mac" placeholder="AA:BB:CC:DD:EE:FF">
<label>{wifi}</label><input name="wifi_password" type="password">
{msg}
<button type="submit">{submit}</button>
<div class="foot"><a href="/login">{back}</a></div>
</form></body></html>"#)
}

pub fn redirect_login() -> axum::response::Response {
    use axum::response::IntoResponse;
    (StatusCode::SEE_OTHER, [(header::LOCATION, "/login".to_string())]).into_response()
}

pub fn redirect_app() -> axum::response::Response {
    use axum::response::IntoResponse;
    (StatusCode::SEE_OTHER, [(header::LOCATION, "/app/".to_string())]).into_response()
}
