use std::sync::Arc;
use std::time::Duration;

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::{Form, Json};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::Mutex;

use crate::adguard;
use crate::auth::{self, LoginForm};
use crate::config::Config;
use crate::db::{self, ServerRow};
use crate::error::{internal, ApiError};
use crate::singbox;
use crate::subscription;
use crate::traffic::{self, TrafficState};
use std::sync::atomic::Ordering;

pub struct AppState {
    pub cfg: Config,
    pub traffic: Mutex<TrafficState>,
    pub tls_enabled: std::sync::atomic::AtomicBool,
    pub tls_listening: std::sync::atomic::AtomicBool,
    pub tls_fingerprint: Option<String>,
    pub tls_cert_path: Option<String>,
    pub tls_port: String,
}
pub type Shared = Arc<AppState>;

fn conn(state: &AppState) -> Result<rusqlite::Connection, ApiError> {
    db::open(&state.cfg.db_path).map_err(internal)
}

fn get_bool(c: &rusqlite::Connection, k: &str, def: bool) -> bool {
    db::get_setting(c, k).ok().flatten().map(|v| v == "true" || v == "1").unwrap_or(def)
}
fn get_i64(c: &rusqlite::Connection, k: &str, def: i64) -> i64 {
    db::get_setting(c, k).ok().flatten().and_then(|v| v.parse().ok()).unwrap_or(def)
}
fn get_str(c: &rusqlite::Connection, k: &str) -> String {
    db::get_setting(c, k).ok().flatten().unwrap_or_default()
}

pub async fn login_page(State(state): State<Shared>, headers: HeaderMap) -> Response {
    let en = auth::wants_en(&headers);
    if let Ok(c) = conn(&state) {
        let count: i64 = c.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).unwrap_or(0);
        if count == 0 { return (StatusCode::SEE_OTHER, [(header::LOCATION, "/setup".to_string())]).into_response(); }
        if auth::current_session(&c, &headers).is_some() { return auth::redirect_app(); }
    }
    Html(auth::login_html(None, en)).into_response()
}

pub async fn login_post(State(state): State<Shared>, headers: HeaderMap, Form(form): Form<LoginForm>) -> Response {
    let en = auth::wants_en(&headers);
    let internal_err = if en { "Internal error" } else { "Внутренняя ошибка" };
    let bad_login = if en { "Wrong username or password" } else { "Неверный логин или пароль" };
    let session_err = if en { "Could not create session" } else { "Не удалось создать сессию" };
    let Ok(c) = conn(&state) else { return Html(auth::login_html(Some(internal_err), en)).into_response() };
    let row: Option<(i64, String)> = c.query_row(
        "SELECT id,password_hash FROM users WHERE username=?1",
        params![form.username], |r| Ok((r.get(0)?, r.get(1)?)),
    ).optional().ok().flatten();
    let Some((id, hash)) = row else { return Html(auth::login_html(Some(bad_login), en)).into_response() };
    if !auth::verify_password(&form.password, &hash) {
        return Html(auth::login_html(Some(bad_login), en)).into_response();
    }
    let Ok((sid, _csrf)) = auth::create_session(&c, id) else {
        return Html(auth::login_html(Some(session_err), en)).into_response();
    };
    (
        StatusCode::SEE_OTHER,
        [(header::SET_COOKIE, auth::session_cookie(&sid)), (header::LOCATION, "/app/".into())],
    ).into_response()
}

pub async fn app_index(State(state): State<Shared>, headers: HeaderMap) -> Response {
    let Ok(c) = conn(&state) else { return StatusCode::INTERNAL_SERVER_ERROR.into_response() };
    if auth::current_session(&c, &headers).is_none() { return auth::redirect_login(); }
    match tokio::fs::read_to_string(state.cfg.static_dir.join("index.html")).await {
        Ok(s) => Html(s).into_response(),
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "static/index.html not found").into_response(),
    }
}

pub async fn me(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    let mode = get_str(&c, "panel_mode");
    Ok(Json(json!({ "user": { "id": s.user_id, "username": s.username, "role": s.role }, "csrf": s.csrf, "mode": if mode == "simple" { "simple" } else { "advanced" } })))
}

pub async fn logout(State(state): State<Shared>, headers: HeaderMap) -> Result<Response, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    let _ = c.execute("DELETE FROM sessions WHERE user_id=?1", params![s.user_id]);
    Ok((
        [(header::SET_COOKIE, auth::clear_cookie())],
        Json(json!({ "ok": true })),
    ).into_response())
}

#[derive(Deserialize)]
pub struct ServersQuery { q: Option<String>, group: Option<String>, offset: Option<i64>, limit: Option<i64> }

pub async fn servers(State(state): State<Shared>, headers: HeaderMap, Query(q): Query<ServersQuery>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    let off = q.offset.unwrap_or(0).max(0);
    let lim = q.limit.unwrap_or(50).clamp(1, 200);
    let (rows, total) = db::list_servers(&c, q.q.unwrap_or_default().as_str(), q.group.unwrap_or_default().as_str(), off, lim).map_err(internal)?;
    Ok(Json(json!({ "items": rows, "total": total })))
}

pub async fn groups(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    Ok(Json(json!(db::list_groups(&c).map_err(internal)?)))
}

#[derive(Deserialize)]
pub struct SelectReq { id: i64 }

pub async fn select_server(State(state): State<Shared>, headers: HeaderMap, Json(req): Json<SelectReq>) -> Result<Json<Value>, ApiError> {
    let (server, split, limit) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        let s = db::get_server(&c, req.id).map_err(internal)?.ok_or_else(|| ApiError::not_found("Сервер не найден"))?;
        (s, get_bool(&c, "split_ru_direct", true), get_i64(&c, "active_limit", 200))
    };
    let tag = singbox::runtime_tag(&server);
    {
        let c = conn(&state)?;
        let _ = db::set_setting(&c, "active_server_id", &server.id.to_string());
    }
    match singbox::select(&state.cfg.singbox_conf_dir, &tag).await {
        Ok(_) => Ok(Json(json!({ "ok": true, "active": tag }))),
        Err(first) => {
            let c = conn(&state)?;
            let mut list = config_servers(&c, limit).map_err(internal)?;
            if !list.iter().any(|s| s.id == server.id) { list.push(server.clone()); }
            let rules = get_route_rules(&c);
            let backup = singbox::generate_config(&state.cfg.singbox_conf_dir, &list, split, "127.0.0.1:9090", &rules, Some(&tag)).map_err(internal)?;
            if let Err(e) = singbox::check_config(&state.cfg.singbox_bin, &state.cfg.singbox_conf_dir) {
                singbox::restore_backup(&backup, &state.cfg.singbox_conf_dir);
                return Err(ApiError::bad(format!("конфиг не прошёл проверку: {e}")));
            }
            if !singbox::running() {
                return Ok(Json(json!({ "ok": true, "active": tag, "saved": true, "note": "сервер сохранён; подключите VPN для применения" })));
            }
            if state.cfg.singbox_restart { singbox::restart(&state.cfg.singbox_bin, &state.cfg.singbox_conf_dir).map_err(internal)?; }
            tokio::time::sleep(Duration::from_millis(1800)).await;
            let retry = singbox::select(&state.cfg.singbox_conf_dir, &tag).await;
            if let Err(e) = retry { return Err(ApiError::bad(format!("Clash API: {first}; retry: {e}"))); }
            Ok(Json(json!({ "ok": true, "active": tag })))
        }
    }
}

pub async fn latency(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let host_port = {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        let s = db::get_server(&c, id).map_err(internal)?.ok_or_else(|| ApiError::not_found("Сервер не найден"))?;
        (s.host, s.port as u16)
    };
    let ms = tokio::task::spawn_blocking(move || singbox::delay(&host_port.0, host_port.1)).await.map_err(internal)?;
    let c = conn(&state)?;
    db::update_latency(&c, id, ms.map(|m| m as i64)).map_err(internal)?;
    Ok(Json(json!({ "ok": ms.is_some(), "latency_ms": ms })))
}

pub async fn subscriptions(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    Ok(Json(json!(db::list_subs(&c).map_err(internal)?)))
}

#[derive(Deserialize)]
pub struct AddSub { name: String, url: String, user_agent: Option<String>, hwid: Option<String>, insecure: Option<bool> }

pub async fn add_sub(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<AddSub>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if b.name.trim().is_empty() || b.url.trim().is_empty() { return Err(ApiError::bad("name и url обязательны")); }
    let id = db::insert_sub(&c, b.name.trim(), b.url.trim(), b.user_agent.as_deref(), b.hwid.as_deref(), b.insecure.unwrap_or(false)).map_err(internal)?;
    Ok(Json(json!({ "id": id })))
}

pub async fn update_sub(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>, Json(b): Json<AddSub>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if b.name.trim().is_empty() || b.url.trim().is_empty() { return Err(ApiError::bad("name и url обязательны")); }
    db::update_sub(&c, id, b.name.trim(), b.url.trim(), b.user_agent.as_deref().filter(|s| !s.trim().is_empty()), b.hwid.as_deref().filter(|s| !s.trim().is_empty()), b.insecure.unwrap_or(false)).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_sub(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    db::delete_sub(&c, id).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

fn apply_config(state: &AppState, c: &rusqlite::Connection, extra: Option<&ServerRow>) -> anyhow::Result<()> {
    let limit = get_i64(c, "active_limit", 200).clamp(1, 2000);
    let mut list = config_servers(c, limit)?;
    if let Some(e) = extra {
        if !list.iter().any(|s| s.id == e.id) { list.push(e.clone()); }
    }
    let split = get_bool(c, "split_ru_direct", true);
    let rules = get_route_rules(c);
    let selected = selected_tag(c, &list);
    let backup = singbox::generate_config(&state.cfg.singbox_conf_dir, &list, split, "127.0.0.1:9090", &rules, selected.as_deref())?;
    if let Err(e) = singbox::check_config(&state.cfg.singbox_bin, &state.cfg.singbox_conf_dir) {
        singbox::restore_backup(&backup, &state.cfg.singbox_conf_dir);
        return Err(e);
    }
    Ok(())
}

pub async fn refresh_sub(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let (name, url, ua, hwid, insecure) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        db::get_sub(&c, id).map_err(internal)?.ok_or_else(|| ApiError::not_found("Подписка не найдена"))?
    };
    let body = match subscription::fetch(&url, ua.as_deref(), hwid.as_deref(), insecure != 0, &state.cfg.data_dir).await {
        Ok(b) => b,
        Err(e) => {
            if let Ok(c) = conn(&state) { let _ = db::set_sub_result(&c, id, Some(&e.to_string())); }
            return Err(ApiError::bad(format!("Не удалось скачать: {e}")));
        }
    };
    let parsed = match subscription::parse(&body, &name) {
        Ok(p) => p,
        Err(e) => {
            if let Ok(c) = conn(&state) { let _ = db::set_sub_result(&c, id, Some(&e.to_string())); }
            return Err(ApiError::bad(format!("Не удалось разобрать: {e}")));
        }
    };
    let added = parsed.len();
    let c = conn(&state)?;
    let tx = c.unchecked_transaction().map_err(internal)?;
    let keep: std::collections::HashSet<String> = parsed.iter().map(|p| p.fingerprint.clone()).collect();
    {
        // Upsert first: ON CONFLICT(fingerprint) keeps existing row ids, so the
        // saved active_server_id stays valid across subscription refreshes.
        let mut stmt = tx.prepare(
            "INSERT INTO servers(subscription_id,tag,kind,host,port,group_name,raw_json,enabled,fingerprint,updated_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,1,?8,?9)
             ON CONFLICT(fingerprint) DO UPDATE SET subscription_id=excluded.subscription_id, tag=excluded.tag,
               kind=excluded.kind, host=excluded.host, port=excluded.port, group_name=excluded.group_name,
               raw_json=excluded.raw_json, enabled=1, updated_at=excluded.updated_at"
        ).map_err(internal)?;
        for p in &parsed {
            stmt.execute(params![id, p.tag, p.kind, p.host, p.port, p.group, p.raw_json, p.fingerprint, db::now()]).map_err(internal)?;
        }
    }
    let mut stale: Vec<String> = Vec::new();
    {
        let mut stmt = tx.prepare("SELECT fingerprint FROM servers WHERE subscription_id=?1").map_err(internal)?;
        let mut rows = stmt.query_map(params![id], |r| r.get::<_, String>(0)).map_err(internal)?;
        while let Some(Ok(fp)) = rows.next() {
            if !keep.contains(&fp) { stale.push(fp); }
        }
    }
    for fp in stale {
        tx.execute("DELETE FROM servers WHERE subscription_id=?1 AND fingerprint=?2", params![id, fp]).map_err(internal)?;
    }
    tx.commit().map_err(internal)?;
    db::set_sub_result(&c, id, None).map_err(internal)?;
    let apply = apply_config(&state, &c, None);
    if let Err(e) = apply {
        let _ = db::set_sub_result(&c, id, Some(&format!("конфиг: {e}")));
        return Err(ApiError::bad(format!("Серверы сохранены, но конфиг не применён: {e}")));
    }
    Ok(Json(json!({ "ok": true, "added": added, "applied": false })))
}

#[derive(Deserialize)]
pub struct HistoryQuery { hours: Option<i64> }

pub async fn traffic_live(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, false)?;
    }
    let mut guard = state.traffic.lock().await;
    let live = traffic::live(&mut guard, &state.cfg.db_path);
    Ok(Json(json!(live)))
}

pub async fn traffic_history(State(state): State<Shared>, headers: HeaderMap, Query(q): Query<HistoryQuery>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    let (points, clients) = traffic::history(&c, q.hours.unwrap_or(24)).map_err(internal)?;
    Ok(Json(json!({ "points": points, "clients": clients })))
}

pub async fn adguard_status(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let (url, user, pass) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, false)?;
        (get_str(&c, "adguard_url"), get_str(&c, "adguard_user"), get_str(&c, "adguard_password"))
    };
    let st = adguard::status(&url, &user, &pass).await;
    Ok(Json(json!(st)))
}

#[derive(Deserialize)]
pub struct FilterReq { enabled: bool }

pub async fn adguard_filtering(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<FilterReq>) -> Result<Json<Value>, ApiError> {
    let (url, user, pass) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        (get_str(&c, "adguard_url"), get_str(&c, "adguard_user"), get_str(&c, "adguard_password"))
    };
    adguard::set_filtering(&url, &user, &pass, b.enabled).await.map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Serialize)]
pub struct SettingsOut {
    split_ru_direct: bool,
    singbox_conf_dir: String,
    adguard_url: String,
    adguard_user: String,
    adguard_password_set: bool,
    traffic_retention_days: i64,
    refresh_hours: i64,
    active_limit: i64,
    allow_writes: bool,
    auto_update: bool,
    tls_exposure: bool,
    vpn_autostart: bool,
}

fn settings_out(c: &rusqlite::Connection) -> SettingsOut {
    SettingsOut {
        split_ru_direct: get_bool(c, "split_ru_direct", true),
        singbox_conf_dir: get_str(c, "singbox_conf_dir"),
        adguard_url: get_str(c, "adguard_url"),
        adguard_user: get_str(c, "adguard_user"),
        adguard_password_set: !get_str(c, "adguard_password").is_empty(),
        traffic_retention_days: get_i64(c, "traffic_retention_days", 30),
        refresh_hours: get_i64(c, "refresh_hours", 6),
        active_limit: get_i64(c, "active_limit", 200),
        allow_writes: get_bool(c, "allow_writes", false),
        auto_update: get_bool(c, "auto_update", false),
        tls_exposure: get_bool(c, "tls_exposure", false),
        vpn_autostart: get_bool(c, "vpn_autostart", false),
    }
}

pub async fn settings_get(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    Ok(Json(json!(settings_out(&c))))
}

#[derive(Deserialize)]
pub struct SettingsIn {
    split_ru_direct: Option<bool>,
    singbox_conf_dir: Option<String>,
    adguard_url: Option<String>,
    adguard_user: Option<String>,
    adguard_password: Option<String>,
    traffic_retention_days: Option<i64>,
    refresh_hours: Option<i64>,
    active_limit: Option<i64>,
    allow_writes: Option<bool>,
    auto_update: Option<bool>,
    vpn_autostart: Option<bool>,
}

pub async fn settings_put(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<SettingsIn>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if let Some(v) = b.split_ru_direct { db::set_setting(&c, "split_ru_direct", if v { "true" } else { "false" }).map_err(internal)?; }
    if let Some(v) = b.singbox_conf_dir { db::set_setting(&c, "singbox_conf_dir", &v).map_err(internal)?; }
    if let Some(v) = b.adguard_url { db::set_setting(&c, "adguard_url", &v).map_err(internal)?; }
    if let Some(v) = b.adguard_user { db::set_setting(&c, "adguard_user", &v).map_err(internal)?; }
    if let Some(v) = b.adguard_password { if !v.is_empty() { db::set_setting(&c, "adguard_password", &v).map_err(internal)?; } }
    if let Some(v) = b.traffic_retention_days { db::set_setting(&c, "traffic_retention_days", &v.to_string()).map_err(internal)?; }
    if let Some(v) = b.refresh_hours { db::set_setting(&c, "refresh_hours", &v.to_string()).map_err(internal)?; }
    if let Some(v) = b.active_limit { db::set_setting(&c, "active_limit", &v.to_string()).map_err(internal)?; }
    if let Some(v) = b.allow_writes { db::set_setting(&c, "allow_writes", if v { "true" } else { "false" }).map_err(internal)?; }
    if let Some(v) = b.auto_update { db::set_setting(&c, "auto_update", if v { "true" } else { "false" }).map_err(internal)?; }
    if let Some(v) = b.vpn_autostart { db::set_setting(&c, "vpn_autostart", if v { "true" } else { "false" }).map_err(internal)?; }
    Ok(Json(json!(settings_out(&c))))
}

fn file(p: &str) -> String { std::fs::read_to_string(p).unwrap_or_default() }

fn meminfo() -> (i64, i64) {
    let mut total = 0i64;
    let mut avail = 0i64;
    for line in file("/proc/meminfo").lines() {
        if let Some(v) = line.strip_prefix("MemTotal:") {
            total = v.split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0);
        }
        if let Some(v) = line.strip_prefix("MemAvailable:") {
            avail = v.split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0);
        }
        if let Some(v) = line.strip_prefix("MemFree:") {
            if avail == 0 { avail = v.split_whitespace().next().and_then(|x| x.parse().ok()).unwrap_or(0); }
        }
    }
    (total, avail)
}

pub async fn status(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let (hostname, kernel, uptime, mem_total, mem_avail, load1, sub_count, server_count, adguard_url, usb) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, false)?;
        let hostname = file("/proc/sys/kernel/hostname").trim().to_string();
        let kernel = file("/proc/version").lines().next().unwrap_or("").trim().to_string();
        let uptime = file("/proc/uptime").split_whitespace().next().and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0) as u64;
        let (mt, ma) = meminfo();
        let load1 = file("/proc/loadavg").split_whitespace().next().and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0);
        let subs: i64 = c.query_row("SELECT COUNT(*) FROM subscriptions WHERE enabled=1", [], |r| r.get(0)).unwrap_or(0);
        let servers: i64 = c.query_row("SELECT COUNT(*) FROM servers WHERE enabled=1", [], |r| r.get(0)).unwrap_or(0);
        let adguard_url = get_str(&c, "adguard_url");
        let mounts = file("/proc/mounts");
        let usb = mounts.contains("/var/mnt/") || state.cfg.data_dir.starts_with("/var/mnt");
        (hostname, kernel, uptime, mt, ma, load1, subs, servers, adguard_url, usb)
    };
    let running = singbox::running();
    let version = singbox::version(&state.cfg.singbox_bin);
    let active = singbox::active_server(&state.cfg.singbox_conf_dir).await;
    let clash = singbox::clash_api_base(&state.cfg.singbox_conf_dir).is_some();
    Ok(Json(json!({
        "ok": true,
        "hostname": hostname,
        "kernel": kernel,
        "uptime_sec": uptime,
        "mem_total_kb": mem_total,
        "mem_available_kb": mem_avail,
        "load1": load1,
        "singbox_running": running,
        "singbox_version": version,
        "active_server": active,
        "clash_api": clash,
        "adguard_configured": !adguard_url.is_empty(),
        "adguard_ok": false,
        "subscription_count": sub_count,
        "server_count": server_count,
        "usb_mounted": usb,
        "data_dir": state.cfg.data_dir.to_string_lossy(),
        "vpn_script": state.cfg.vpn_script.to_string_lossy(),
        "singbox_log": state.cfg.singbox_log.to_string_lossy(),
        "singbox_bind": state.cfg.singbox_bind,
        "now": chrono::Utc::now().to_rfc3339(),
    })))
}

fn selected_tag(c: &rusqlite::Connection, list: &[ServerRow]) -> Option<String> {
    let id = get_i64(c, "active_server_id", 0);
    if id <= 0 { return None; }
    list.iter().find(|s| s.id == id).map(singbox::runtime_tag)
}

fn config_servers(c: &rusqlite::Connection, limit: i64) -> anyhow::Result<Vec<ServerRow>> {
    let all = db::all_enabled_servers(c)?;
    let mut stock: Vec<ServerRow> = Vec::new();
    let mut rest: Vec<ServerRow> = Vec::new();
    for s in all {
        if s.subscription_id.is_none() { stock.push(s); } else { rest.push(s); }
    }
    rest.sort_by_key(|s| (s.latency_ms.unwrap_or(i64::MAX), s.tag.clone()));
    rest.truncate(limit.clamp(1, 2000) as usize);
    stock.extend(rest);
    let active_id = get_i64(c, "active_server_id", 0);
    if active_id > 0 && !stock.iter().any(|s| s.id == active_id) {
        if let Ok(Some(s)) = db::get_server(c, active_id) { stock.push(s); }
    }
    Ok(stock)
}

pub async fn restore_selection(state: &AppState) {
    reselect_active(state).await;
}

/// Used by the boot task: if the user enabled vpn_autostart, generate the
/// config from the saved selection and call vpn.sh on.
pub async fn autostart_vpn(state: &AppState) -> Result<String, ApiError> {
    {
        let c = conn(state)?;
        ensure_config(state, &c)?;
    }
    run_vpn(state, "on").await
}

async fn reselect_active(state: &AppState) {
    let tag = {
        let Ok(c) = conn(state) else { return };
        let id = get_i64(&c, "active_server_id", 0);
        if id <= 0 { return; }
        db::get_server(&c, id).ok().flatten().map(|s| singbox::runtime_tag(&s))
    };
    let Some(tag) = tag else { return };
    for _ in 0..6 {
        if singbox::select(&state.cfg.singbox_conf_dir, &tag).await.is_ok() { return; }
        tokio::time::sleep(Duration::from_millis(1000)).await;
    }
}

async fn run_vpn(state: &AppState, action: &str) -> Result<String, ApiError> {
    if !state.cfg.vpn_script.exists() {
        return Err(ApiError::bad(format!("VPN-скрипт не найден: {}", state.cfg.vpn_script.display())));
    }
    let fut = tokio::process::Command::new("sh").arg(&state.cfg.vpn_script).arg(action).output();
    let out = tokio::time::timeout(Duration::from_secs(120), fut).await
        .map_err(|_| ApiError::internal("VPN-скрипт не ответил за 120 секунд"))?
        .map_err(internal)?;
    let text = format!("{}\n{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    if !out.status.success() {
        return Err(ApiError::bad(text));
    }
    if action == "on" { reselect_active(state).await; }
    Ok(text)
}

fn ensure_config(state: &AppState, c: &rusqlite::Connection) -> Result<(), ApiError> {
    let limit = get_i64(c, "active_limit", 200).clamp(1, 2000);
    let list = config_servers(c, limit).map_err(internal)?;
    if list.is_empty() { return Err(ApiError::bad("Нет серверов: добавьте подписку или URI")); }
    let split = get_bool(c, "split_ru_direct", true);
    let rules = get_route_rules(c);
    let selected = selected_tag(c, &list);
    singbox::generate_config(&state.cfg.singbox_conf_dir, &list, split, "127.0.0.1:9090", &rules, selected.as_deref()).map_err(internal)?;
    singbox::check_config(&state.cfg.singbox_bin, &state.cfg.singbox_conf_dir).map_err(internal)?;
    Ok(())
}

pub async fn singbox_validate(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        ensure_config(&state, &c)?;
    }
    Ok(Json(json!({ "ok": true, "message": "config valid; sing-box not restarted" })))
}

pub async fn singbox_connect(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        ensure_config(&state, &c)?;
    }
    let out = run_vpn(&state, "on").await?;
    Ok(Json(json!({ "ok": true, "output": out })))
}

pub async fn singbox_disconnect(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
    }
    let script = run_vpn(&state, "off").await;
    let repair = tokio::task::spawn_blocking(singbox::repair_network).await.map_err(internal)?;
    let output = match script {
        Ok(out) => format!("{out}\n{repair}"),
        Err(e) => format!("VPN-скрипт: {}\n{repair}", e.msg),
    };
    Ok(Json(json!({ "ok": true, "output": output })))
}

pub async fn singbox_repair(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
    }
    let out = tokio::task::spawn_blocking(singbox::repair_network).await.map_err(internal)?;
    Ok(Json(json!({ "ok": true, "output": out })))
}

pub async fn singbox_restart(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        ensure_config(&state, &c)?;
    }
    let out = run_vpn(&state, "on").await?;
    Ok(Json(json!({ "ok": true, "output": out })))
}

pub async fn singbox_apply(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
        ensure_config(&state, &c)?;
    }
    let out = if state.cfg.vpn_script.exists() {
        run_vpn(&state, "on").await?
    } else {
        singbox::restart(&state.cfg.singbox_bin, &state.cfg.singbox_conf_dir).map_err(internal)?;
        "restarted sing-box".to_string()
    };
    Ok(Json(json!({ "ok": true, "output": out })))
}

#[derive(Deserialize)]
pub struct LogsQuery { lines: Option<usize> }

pub async fn singbox_logs(State(state): State<Shared>, headers: HeaderMap, Query(q): Query<LogsQuery>) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, false)?;
    }
    let n = q.lines.unwrap_or(120).clamp(10, 500);
    let text = tokio::fs::read_to_string(&state.cfg.singbox_log).await.unwrap_or_default();
    let lines: Vec<&str> = text.lines().collect();
    let start = lines.len().saturating_sub(n);
    Ok(Json(json!({ "path": state.cfg.singbox_log.to_string_lossy(), "lines": lines[start..].join("\n") })))
}

pub async fn server_get(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    let s = db::get_server(&c, id).map_err(internal)?.ok_or_else(|| ApiError::not_found("Сервер не найден"))?;
    Ok(Json(json!(s)))
}

#[derive(Deserialize)]
pub struct ServerUpdate {
    tag: Option<String>,
    group_name: Option<String>,
    enabled: Option<bool>,
}

pub async fn server_update(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>, Json(b): Json<ServerUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    let cur = db::get_server(&c, id).map_err(internal)?.ok_or_else(|| ApiError::not_found("Сервер не найден"))?;
    let tag = b.tag.filter(|s| !s.trim().is_empty()).unwrap_or(cur.tag);
    let group = b.group_name.or(cur.group_name);
    let enabled = b.enabled.unwrap_or(cur.enabled != 0);
    db::update_server(&c, id, tag.trim(), group.as_deref(), enabled).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn server_delete(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    db::delete_server(&c, id).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct ServerAdd { uri: String, group: Option<String>, tag: Option<String> }

pub async fn server_add(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<ServerAdd>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    let mut p = subscription::parse_uri(&b.uri, b.group.as_deref().unwrap_or("manual")).map_err(|e| ApiError::bad(e.to_string()))?;
    if let Some(t) = b.tag.filter(|s| !s.trim().is_empty()) { p.tag = t; }
    db::insert_server_row(&c, None, &p).map_err(internal)?;
    Ok(Json(json!({ "ok": true, "tag": p.tag })))
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Rule {
    pub id: String,
    pub kind: String,
    pub value: String,
    pub action: String,
}

pub fn get_rules(c: &rusqlite::Connection) -> Vec<Rule> {
    get_str(c, "rules_json")
        .parse::<serde_json::Value>().ok()
        .and_then(|v| serde_json::from_value::<Vec<Rule>>(v).ok())
        .unwrap_or_default()
}

fn save_rules(c: &rusqlite::Connection, rules: &[Rule]) -> Result<(), ApiError> {
    let v = serde_json::to_string(rules).map_err(internal)?;
    db::set_setting(c, "rules_json", &v).map_err(internal)
}

fn get_route_rules(c: &rusqlite::Connection) -> Vec<singbox::RouteRule> {
    get_rules(c).into_iter().map(|r| singbox::RouteRule { kind: r.kind, value: r.value, action: r.action }).collect()
}

pub async fn rules_get(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, false)?;
    Ok(Json(json!(get_rules(&c))))
}

pub async fn rule_add(State(state): State<Shared>, headers: HeaderMap, Json(mut r): Json<Rule>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if r.value.trim().is_empty() { return Err(ApiError::bad("значение правила пустое")); }
    if !["domain_suffix", "domain", "ip_cidr"].contains(&r.kind.as_str()) { return Err(ApiError::bad("тип правила")); }
    if !["proxy", "direct", "block"].contains(&r.action.as_str()) { return Err(ApiError::bad("действие правила")); }
    if r.id.trim().is_empty() { r.id = uuid::Uuid::new_v4().to_string(); }
    r.value = r.value.trim().to_string();
    let mut all = get_rules(&c);
    all.retain(|x| x.id != r.id);
    all.push(r.clone());
    save_rules(&c, &all)?;
    Ok(Json(json!(r)))
}

pub async fn rule_delete(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    let mut all = get_rules(&c);
    all.retain(|x| x.id != id);
    save_rules(&c, &all)?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn panel(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let (allow_writes, hostname, kernel, uptime, mem_total, mem_avail, load1) = {
        let c = conn(&state)?;
        auth::require(&c, &headers, false)?;
        let hostname = file("/proc/sys/kernel/hostname").trim().to_string();
        let kernel = file("/proc/version").lines().next().unwrap_or("").trim().to_string();
        let uptime = file("/proc/uptime").split_whitespace().next().and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0) as u64;
        let (mt, ma) = meminfo();
        let load1 = file("/proc/loadavg").split_whitespace().next().and_then(|x| x.parse::<f64>().ok()).unwrap_or(0.0);
        (get_bool(&c, "allow_writes", false), hostname, kernel, uptime, mt, ma, load1)
    };
    let names: Vec<&str> = vec![
        "SSID", "WLAN1_SSID", "WLAN_WPA_PSK", "WLAN1_WPA_PSK", "WLAN_CHANNEL", "WLAN1_CHANNEL",
        "WLAN_CHANNELWIDTH", "WLAN1_CHANNELWIDTH", "WLAN_BAND", "WLAN1_BAND", "HIDDEN_SSID",
        "WLAN1_HIDDEN_SSID", "WLAN_DISABLED", "WLAN1_DISABLED", "WLAN_WPA_AUTH", "WLAN1_WPA_AUTH",
        "LAN_IP_ADDR", "LAN_SUBNET", "LAN_DHCP", "LAN_DHCP_START", "LAN_DHCP_END", "LAN_DHCP_LEASE",
        "LAN_DHCP_DOMAIN", "LAN_DHCP_GATEWAY", "DHCP_MODE", "DHCPS_DNS1", "DHCPS_DNS2", "DNS1", "DNS2",
        "WAN_MODE", "WAN_PHY_PORT", "TOTAL_DOWNSTREAM_BANDWIDTH", "PORT_FW_ENABLE", "DMZ_ENABLE",
        "DMZ_IP", "DMZ_WAN", "UPNP", "ACL_CAPABILITY", "USER_NAME", "NTP_ENABLED", "NTP_SERVER_HOST1",
        "SYSLOG_MODE", "SYSLOG_LOG_LEVEL",
        "PON_MODE", "PON_SPEED", "GPON_ONU_MODEL", "GPON_SN", "PON_VENDOR_ID", "OMCI_OLT_MODE",
    ];
    let vals = tokio::task::spawn_blocking(move || crate::mib::get_many(&names)).await.map_err(internal)?;
    let map: std::collections::HashMap<String, String> = vals.into_iter().collect();
    let v = |k: &str| map.get(k).cloned().unwrap_or_default();
    let wifi = json!({
        "ssid_24": v("SSID"), "ssid_5": v("WLAN1_SSID"),
        "psk_24_set": !v("WLAN_WPA_PSK").is_empty(), "psk_5_set": !v("WLAN1_WPA_PSK").is_empty(),
        "channel_24": v("WLAN_CHANNEL"), "channel_5": v("WLAN1_CHANNEL"),
        "width_24": v("WLAN_CHANNELWIDTH"), "width_5": v("WLAN1_CHANNELWIDTH"),
        "band_24": v("WLAN_BAND"), "band_5": v("WLAN1_BAND"),
        "hidden_24": v("HIDDEN_SSID") == "1", "hidden_5": v("WLAN1_HIDDEN_SSID") == "1",
        "disabled_24": v("WLAN_DISABLED") == "1", "disabled_5": v("WLAN1_DISABLED") == "1",
        "wpa_24": v("WLAN_WPA_AUTH"), "wpa_5": v("WLAN1_WPA_AUTH"),
    });
    let lan = json!({
        "ip": v("LAN_IP_ADDR"), "subnet": v("LAN_SUBNET"), "dhcp_enabled": v("LAN_DHCP"),
        "dhcp_start": v("LAN_DHCP_START"), "dhcp_end": v("LAN_DHCP_END"), "lease": v("LAN_DHCP_LEASE"),
        "domain": v("LAN_DHCP_DOMAIN"), "gateway": v("LAN_DHCP_GATEWAY"), "dhcp_mode": v("DHCP_MODE"),
        "dns1": if !v("DHCPS_DNS1").is_empty() { v("DHCPS_DNS1") } else { v("DNS1") },
        "dns2": if !v("DHCPS_DNS2").is_empty() { v("DHCPS_DNS2") } else { v("DNS2") },
    });
    let wan = json!({
        "mode": v("WAN_MODE"), "phy_port": v("WAN_PHY_PORT"),
        "downstream": v("TOTAL_DOWNSTREAM_BANDWIDTH"), "dns1": v("DNS1"), "dns2": v("DNS2"),
    });
    let firewall = json!({
        "port_forward": v("PORT_FW_ENABLE"), "dmz": v("DMZ_ENABLE"), "dmz_ip": v("DMZ_IP"),
        "dmz_wan": v("DMZ_WAN"), "upnp": v("UPNP"), "acl": v("ACL_CAPABILITY"),
    });
    let gpon = json!({
        "mode": v("PON_MODE"), "speed": v("PON_SPEED"), "model": v("GPON_ONU_MODEL"),
        "sn": v("GPON_SN"), "vendor": v("PON_VENDOR_ID"), "olt_mode": v("OMCI_OLT_MODE"),
    });
    let system = json!({
        "hostname": hostname, "kernel": kernel, "uptime_sec": uptime,
        "mem_total_kb": mem_total, "mem_available_kb": mem_avail, "load1": load1,
        "user": v("USER_NAME"), "ntp": v("NTP_ENABLED"), "ntp_server": v("NTP_SERVER_HOST1"),
        "syslog_mode": v("SYSLOG_MODE"), "syslog_level": v("SYSLOG_LOG_LEVEL"),
    });
    Ok(Json(json!({
        "allow_writes": allow_writes,
        "wifi": wifi, "lan": lan, "wan": wan, "firewall": firewall, "system": system, "gpon": gpon,
    })))
}

#[derive(Deserialize)]
pub struct WifiUpdate {
    band: String,
    ssid: Option<String>,
    password: Option<String>,
    channel: Option<String>,
    hidden: Option<bool>,
}

pub async fn panel_wifi_update(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<WifiUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if !get_bool(&c, "allow_writes", false) {
        return Err(ApiError::bad("Запись в MIB выключена: включите «Экспериментальную запись» в настройках"));
    }
    let five = b.band == "5";
    let mut pairs: Vec<(&'static str, String)> = Vec::new();
    if let Some(s) = b.ssid.filter(|s| !s.trim().is_empty()) { pairs.push((if five { "WLAN1_SSID" } else { "SSID" }, s)); }
    if let Some(p) = b.password.filter(|p| !p.is_empty()) { pairs.push((if five { "WLAN1_WPA_PSK" } else { "WLAN_WPA_PSK" }, p)); }
    if let Some(ch) = b.channel.filter(|s| !s.trim().is_empty()) { pairs.push((if five { "WLAN1_CHANNEL" } else { "WLAN_CHANNEL" }, ch)); }
    if let Some(h) = b.hidden { pairs.push((if five { "WLAN1_HIDDEN_SSID" } else { "HIDDEN_SSID" }, if h { "1" } else { "0" }.to_string())); }
    if pairs.is_empty() { return Err(ApiError::bad("нет изменений")); }
    crate::backup::snapshot(&state.cfg.data_dir, "prewrite").map_err(|e| ApiError::internal(format!("backup: {e}")))?;
    tokio::task::spawn_blocking(move || {
        let refs: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (*k, v.as_str())).collect();
        crate::mib::set_many(&refs)
    }).await.map_err(internal)?.map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "note": "MIB сохранён; для применения Wi-Fi может потребоваться перезагрузка" })))
}

#[derive(Deserialize)]
pub struct LanUpdate {
    ip: Option<String>,
    subnet: Option<String>,
    dhcp_start: Option<String>,
    dhcp_end: Option<String>,
    lease: Option<String>,
    domain: Option<String>,
}

pub async fn panel_lan_update(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<LanUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if !get_bool(&c, "allow_writes", false) {
        return Err(ApiError::bad("Запись в MIB выключена: включите «Экспериментальную запись» в настройках"));
    }
    let mut pairs: Vec<(&'static str, String)> = Vec::new();
    if let Some(v) = b.ip.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_IP_ADDR", v)); }
    if let Some(v) = b.subnet.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_SUBNET", v)); }
    if let Some(v) = b.dhcp_start.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_DHCP_START", v)); }
    if let Some(v) = b.dhcp_end.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_DHCP_END", v)); }
    if let Some(v) = b.lease.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_DHCP_LEASE", v)); }
    if let Some(v) = b.domain.filter(|s| !s.trim().is_empty()) { pairs.push(("LAN_DHCP_DOMAIN", v)); }
    if pairs.is_empty() { return Err(ApiError::bad("нет изменений")); }
    crate::backup::snapshot(&state.cfg.data_dir, "prewrite").map_err(|e| ApiError::internal(format!("backup: {e}")))?;
    tokio::task::spawn_blocking(move || {
        let refs: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (*k, v.as_str())).collect();
        crate::mib::set_many(&refs)
    }).await.map_err(internal)?.map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "note": "MIB сохранён; для применения LAN может потребоваться перезагрузка" })))
}

pub async fn wifi_secret(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    if s.role != "admin" { return Err(ApiError::new(StatusCode::FORBIDDEN, "только администратор")); }
    let names = ["SSID", "WLAN1_SSID", "WLAN_WPA_PSK", "WLAN1_WPA_PSK"];
    let vals = tokio::task::spawn_blocking(move || crate::mib::get_many(&names)).await.map_err(internal)?;
    let map: std::collections::HashMap<String, String> = vals.into_iter().collect();
    let v = |k: &str| map.get(k).cloned().unwrap_or_default();
    Ok(Json(json!({
        "ssid_24": v("SSID"), "ssid_5": v("WLAN1_SSID"),
        "psk_24": v("WLAN_WPA_PSK"), "psk_5": v("WLAN1_WPA_PSK"),
    })))
}

#[derive(Deserialize)]
pub struct PingReq { host: String, count: Option<u8>, simple: Option<bool> }

pub async fn diag_ping(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<PingReq>) -> Result<Json<Value>, ApiError> {
    {
        let c = conn(&state)?;
        auth::require(&c, &headers, true)?;
    }
    let host = b.host.trim().to_string();
    if host.is_empty() || host.len() > 253 {
        return Err(ApiError::bad("некорректный хост"));
    }
    let bad = host.chars().any(|c| !(c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':'));
    if bad {
        let sep = host.chars().any(|c| ";|&`$><()\\\n\r\t ".contains(c));
        let msg = if sep {
            "Запрещены разделители команд и спецсимволы (; | & ` $ > < и пробелы)."
        } else {
            "Разрешены только буквы, цифры, точка, дефис и двоеточие."
        };
        return Err(ApiError::bad(msg));
    }
    let count = b.count.unwrap_or(4).clamp(1, 10);
    let out = tokio::task::spawn_blocking(move || {
        std::process::Command::new("ping").args(["-c", &count.to_string(), "-W", "2", &host]).output()
    }).await.map_err(internal)?.map_err(internal)?;
    let text = format!("{}\n{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    Ok(Json(json!({ "ok": out.status.success(), "output": text, "simple": b.simple.unwrap_or(true) })))
}

#[derive(Serialize, Deserialize, Clone)]
pub struct UserRow {
    pub id: i64,
    pub username: String,
    pub role: String,
    pub permissions: Vec<String>,
    pub security_question_set: bool,
    pub created_at: String,
}

fn permissions_for(role: &str) -> Vec<String> {
    match role {
        "admin" => vec!["all".into()],
        "operator" => vec!["network.read".into(), "network.write".into(), "vpn.manage".into(), "diagnostics.run".into()],
        _ => vec!["network.read".into(), "diagnostics.run".into()],
    }
}

fn require_admin(s: &auth::Session) -> Result<(), ApiError> {
    if s.role == "admin" { Ok(()) } else { Err(ApiError::new(StatusCode::FORBIDDEN, "только администратор")) }
}

fn list_users(c: &rusqlite::Connection) -> Result<Vec<UserRow>, ApiError> {
    let mut stmt = c.prepare("SELECT id,username,role,permissions,security_question,created_at FROM users ORDER BY id").map_err(internal)?;
    let rows = stmt.query_map([], |r| {
        let role: String = r.get(2)?;
        let perms: String = r.get(3).unwrap_or_else(|_| "[]".into());
        let question: Option<String> = r.get(4).unwrap_or(None);
        let permissions: Vec<String> = serde_json::from_str(&perms).unwrap_or_else(|_| permissions_for(&role));
        Ok(UserRow { id: r.get(0)?, username: r.get(1)?, role, permissions, security_question_set: question.map(|q| !q.is_empty()).unwrap_or(false), created_at: r.get(5)? })
    }).map_err(internal)?.collect::<rusqlite::Result<Vec<_>>>().map_err(internal)?;
    Ok(rows)
}

pub async fn users_list(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    require_admin(&s)?;
    Ok(Json(json!(list_users(&c)?)))
}

#[derive(Deserialize)]
pub struct UserCreate {
    username: String,
    password: String,
    role: Option<String>,
    permissions: Option<Vec<String>>,
    security_question: Option<String>,
    security_answer: Option<String>,
}

pub async fn user_create(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<UserCreate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    let username = b.username.trim();
    if username.len() < 3 || b.password.len() < 6 { return Err(ApiError::bad("username >= 3, password >= 6")); }
    if !["admin", "operator", "viewer"].contains(&b.role.as_deref().unwrap_or("viewer")) { return Err(ApiError::bad("роль")); }
    let role = b.role.unwrap_or_else(|| "viewer".into());
    let permissions = b.permissions.unwrap_or_else(|| permissions_for(&role));
    let hash = auth::hash_password(&b.password).map_err(internal)?;
    let answer_hash = match b.security_answer.filter(|x| !x.is_empty()) {
        Some(a) => Some(auth::hash_password(&a).map_err(internal)?),
        None => None,
    };
    c.execute("INSERT INTO users(username,password_hash,role,permissions,security_question,security_answer_hash,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7)",
        rusqlite::params![username, hash, role, serde_json::to_string(&permissions).unwrap_or_else(|_| "[]".into()), b.security_question, answer_hash, db::now()])
        .map_err(|e| ApiError::bad(format!("не удалось создать: {e}")))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct UserUpdate {
    password: Option<String>,
    role: Option<String>,
    permissions: Option<Vec<String>>,
    security_question: Option<String>,
    security_answer: Option<String>,
}

pub async fn user_update(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>, Json(b): Json<UserUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if let Some(p) = b.password.filter(|p| !p.is_empty()) {
        if p.len() < 6 { return Err(ApiError::bad("password >= 6")); }
        let h = auth::hash_password(&p).map_err(internal)?;
        c.execute("UPDATE users SET password_hash=?1, updated_at=?2 WHERE id=?3", rusqlite::params![h, db::now(), id]).map_err(internal)?;
        let _ = c.execute("DELETE FROM sessions WHERE user_id=?1", rusqlite::params![id]);
    }
    if let Some(r) = b.role {
        if !["admin", "operator", "viewer"].contains(&r.as_str()) { return Err(ApiError::bad("роль")); }
        c.execute("UPDATE users SET role=?1, updated_at=?2 WHERE id=?3", rusqlite::params![r, db::now(), id]).map_err(internal)?;
    }
    if let Some(p) = b.permissions {
        c.execute("UPDATE users SET permissions=?1, updated_at=?2 WHERE id=?3", rusqlite::params![serde_json::to_string(&p).unwrap_or_else(|_| "[]".into()), db::now(), id]).map_err(internal)?;
    }
    if let Some(q) = b.security_question {
        c.execute("UPDATE users SET security_question=?1, updated_at=?2 WHERE id=?3", rusqlite::params![q, db::now(), id]).map_err(internal)?;
    }
    if let Some(a) = b.security_answer.filter(|a| !a.is_empty()) {
        let h = auth::hash_password(&a).map_err(internal)?;
        c.execute("UPDATE users SET security_answer_hash=?1, updated_at=?2 WHERE id=?3", rusqlite::params![h, db::now(), id]).map_err(internal)?;
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn user_delete(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if s.user_id == id { return Err(ApiError::bad("нельзя удалить себя")); }
    let admins: i64 = c.query_row("SELECT COUNT(*) FROM users WHERE role='admin'", [], |r| r.get(0)).unwrap_or(0);
    let target_admin: i64 = c.query_row("SELECT COUNT(*) FROM users WHERE id=?1 AND role='admin'", rusqlite::params![id], |r| r.get(0)).unwrap_or(0);
    if admins <= 1 && target_admin > 0 { return Err(ApiError::bad("нельзя удалить последнего администратора")); }
    c.execute("DELETE FROM users WHERE id=?1", rusqlite::params![id]).map_err(internal)?;
    c.execute("DELETE FROM sessions WHERE user_id=?1", rusqlite::params![id]).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct PasswordChange { current: String, new: String }

pub async fn me_password(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<PasswordChange>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    let hash: String = c.query_row("SELECT password_hash FROM users WHERE id=?1", rusqlite::params![s.user_id], |r| r.get(0)).map_err(internal)?;
    if !auth::verify_password(&b.current, &hash) { return Err(ApiError::bad("текущий пароль неверен")); }
    if b.new.len() < 6 { return Err(ApiError::bad("новый пароль >= 6")); }
    let h = auth::hash_password(&b.new).map_err(internal)?;
    c.execute("UPDATE users SET password_hash=?1, updated_at=?2 WHERE id=?3", rusqlite::params![h, db::now(), s.user_id]).map_err(internal)?;

    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct SecuritySet { question: String, answer: String }

pub async fn me_security(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<SecuritySet>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    if b.question.trim().is_empty() || b.answer.trim().len() < 2 { return Err(ApiError::bad("вопрос и ответ обязательны")); }
    let h = auth::hash_password(b.answer.trim()).map_err(internal)?;
    c.execute("UPDATE users SET security_question=?1, security_answer_hash=?2, updated_at=?3 WHERE id=?4", rusqlite::params![b.question.trim(), h, db::now(), s.user_id]).map_err(internal)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct ForgotReq {
    username: String,
    new_password: String,
    answer: Option<String>,
    model: Option<String>,
    mac: Option<String>,
    wifi_password: Option<String>,
}

fn try_reset(c: &rusqlite::Connection, b: &ForgotReq) -> Result<(), String> {
    let row: Option<(i64, Option<String>, Option<String>)> = c.query_row(
        "SELECT id,security_question,security_answer_hash FROM users WHERE username=?1",
        rusqlite::params![b.username.trim()], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).optional().map_err(|e| e.to_string())?;
    let (id, _, answer_hash) = row.ok_or_else(|| "пользователь не найден".to_string())?;
    if b.new_password.len() < 6 { return Err("новый пароль >= 6".into()); }
    let mut ok = false;
    if let (Some(_), Some(h)) = (answer_hash.as_ref(), b.answer.as_ref()) {
        ok = auth::verify_password(b.answer.as_deref().unwrap_or(""), h);
    }
    if !ok {
        let names = ["GPON_ONU_MODEL", "ELAN_MAC_ADDR", "WLAN_MAC_ADDR", "WLAN_WPA_PSK", "WLAN1_WPA_PSK"];
        let vals = crate::mib::get_many(&names);
        let m: std::collections::HashMap<String, String> = vals.into_iter().collect();
        let norm = |x: &str| x.chars().filter(|c| c.is_ascii_hexdigit()).collect::<String>().to_ascii_lowercase();
        let model_ok = b.model.as_deref().map(|x| x.trim() == m.get("GPON_ONU_MODEL").map(|s| s.as_str()).unwrap_or("")).unwrap_or(false);
        let mac = b.mac.as_deref().map(norm).unwrap_or_default();
        let mac_ok = !mac.is_empty() && (norm(m.get("ELAN_MAC_ADDR").map(|s| s.as_str()).unwrap_or("")) == mac || norm(m.get("WLAN_MAC_ADDR").map(|s| s.as_str()).unwrap_or("")) == mac);
        let wifi = b.wifi_password.as_deref().unwrap_or("");
        let wifi_ok = !wifi.is_empty() && (wifi == m.get("WLAN_WPA_PSK").map(|s| s.as_str()).unwrap_or("") || wifi == m.get("WLAN1_WPA_PSK").map(|s| s.as_str()).unwrap_or(""));
        ok = model_ok && mac_ok && wifi_ok;
    }
    if !ok { return Err("неверные данные восстановления".into()); }
    let h = auth::hash_password(&b.new_password).map_err(|e| e.to_string())?;
    c.execute("UPDATE users SET password_hash=?1, updated_at=?2 WHERE id=?3", rusqlite::params![h, db::now(), id]).map_err(|e| e.to_string())?;
    c.execute("DELETE FROM sessions WHERE user_id=?1", rusqlite::params![id]).map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn forgot(State(state): State<Shared>, Json(b): Json<ForgotReq>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    try_reset(&c, &b).map_err(ApiError::bad)?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct ForgotForm {
    username: String,
    new_password: String,
    answer: Option<String>,
    model: Option<String>,
    mac: Option<String>,
    wifi_password: Option<String>,
}

pub async fn forgot_page(State(state): State<Shared>, headers: HeaderMap) -> Response {
    let en = auth::wants_en(&headers);
    if let Ok(c) = conn(&state) {
        if auth::current_session(&c, &headers).is_some() { return auth::redirect_app(); }
    }
    Html(auth::forgot_html(None, false, en)).into_response()
}

fn reset_error(en: bool, e: &str) -> String {
    if !en { return e.to_string(); }
    match e {
        "пользователь не найден" => "user not found".into(),
        "новый пароль >= 6" => "new password must be at least 6 characters".into(),
        "неверные данные восстановления" => "invalid recovery details".into(),
        "внутренняя ошибка" => "internal error".into(),
        _ => "password reset failed".into(),
    }
}

pub async fn forgot_form(State(state): State<Shared>, headers: HeaderMap, Form(f): Form<ForgotForm>) -> Response {
    let en = auth::wants_en(&headers);
    let internal_err = if en { "internal error" } else { "внутренняя ошибка" };
    let Ok(c) = conn(&state) else { return Html(auth::forgot_html(Some(internal_err), false, en)).into_response() };
    let req = ForgotReq {
        username: f.username, new_password: f.new_password, answer: f.answer,
        model: f.model, mac: f.mac, wifi_password: f.wifi_password,
    };
    match try_reset(&c, &req) {
        Ok(()) => Html(auth::forgot_html(None, true, en)).into_response(),
        Err(e) => Html(auth::forgot_html(Some(&reset_error(en, &e)), false, en)).into_response(),
    }
}

pub async fn backups_list(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    require_admin(&s)?;
    Ok(Json(json!(crate::backup::list(&state.cfg.data_dir))))
}

pub async fn backup_create(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    let p = crate::backup::snapshot(&state.cfg.data_dir, "manual").map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "id": p.file_name().map(|x| x.to_string_lossy().to_string()).unwrap_or_default() })))
}

pub async fn backup_restore(State(state): State<Shared>, headers: HeaderMap, Path(id): Path<String>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if !get_bool(&c, "allow_writes", false) { return Err(ApiError::bad("запись выключена")); }
    crate::backup::restore(&state.cfg.data_dir, &id).map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "note": "config.xml восстановлен; для применения может потребоваться перезагрузка" })))
}

#[derive(Deserialize)]
pub struct SetupForm { username: String, password: String, confirm: String, mode: Option<String> }

pub async fn setup_page(State(state): State<Shared>, headers: HeaderMap) -> Response {
    let en = auth::wants_en(&headers);
    let internal_err = if en { "internal error" } else { "внутренняя ошибка" };
    let Ok(c) = conn(&state) else { return Html(auth::setup_html(Some(internal_err), en)).into_response() };
    let count: i64 = c.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).unwrap_or(0);
    if count > 0 { return auth::redirect_login(); }
    Html(auth::setup_html(None, en)).into_response()
}

pub async fn setup_post(State(state): State<Shared>, headers: HeaderMap, Form(f): Form<SetupForm>) -> Response {
    let en = auth::wants_en(&headers);
    let msg = |ru: &'static str, eng: &'static str| if en { eng } else { ru };
    let Ok(c) = conn(&state) else { return Html(auth::setup_html(Some(msg("внутренняя ошибка", "internal error")), en)).into_response() };
    let count: i64 = c.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0)).unwrap_or(0);
    if count > 0 { return auth::redirect_login(); }
    if f.username.trim().len() < 3 { return Html(auth::setup_html(Some(msg("логин минимум 3 символа", "username must be at least 3 characters")), en)).into_response(); }
    if f.password.len() < 6 { return Html(auth::setup_html(Some(msg("пароль минимум 6 символов", "password must be at least 6 characters")), en)).into_response(); }
    if f.password != f.confirm { return Html(auth::setup_html(Some(msg("пароли не совпадают", "passwords do not match")), en)).into_response(); }
    let hash = match auth::hash_password(&f.password) { Ok(h) => h, Err(_) => return Html(auth::setup_html(Some(msg("не удалось создать пароль", "could not create password")), en)).into_response() };
    if c.execute("INSERT INTO users(username,password_hash,role,permissions,created_at) VALUES(?1,?2,'admin','[\"all\"]',?3)", rusqlite::params![f.username.trim(), hash, db::now()]).is_err() {
        return Html(auth::setup_html(Some(msg("не удалось создать пользователя", "could not create user")), en)).into_response();
    }
    let _ = db::set_setting(&c, "panel_mode", if f.mode.as_deref() == Some("simple") { "simple" } else { "advanced" });
    let id: i64 = c.query_row("SELECT id FROM users WHERE username=?1", rusqlite::params![f.username.trim()], |r| r.get(0)).unwrap_or(0);
    let Ok((sid, _)) = auth::create_session(&c, id) else { return auth::redirect_login(); };
    (StatusCode::SEE_OTHER, [(header::SET_COOKIE, auth::session_cookie(&sid)), (header::LOCATION, "/app/".into())]).into_response()
}

#[derive(Deserialize)]
pub struct WanUpdate { dns1: Option<String>, dns2: Option<String> }

pub async fn panel_wan_update(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<WanUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if !get_bool(&c, "allow_writes", false) { return Err(ApiError::bad("запись выключена")); }
    let mut pairs: Vec<(&'static str, String)> = Vec::new();
    if let Some(v) = b.dns1.filter(|s| !s.trim().is_empty()) { pairs.push(("DNS1", v)); }
    if let Some(v) = b.dns2.filter(|s| !s.trim().is_empty()) { pairs.push(("DNS2", v)); }
    if pairs.is_empty() { return Err(ApiError::bad("нет изменений")); }
    crate::backup::snapshot(&state.cfg.data_dir, "prewrite").map_err(|e| ApiError::internal(format!("backup: {e}")))?;
    tokio::task::spawn_blocking(move || {
        let refs: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (*k, v.as_str())).collect();
        crate::mib::set_many(&refs)
    }).await.map_err(internal)?.map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "note": "WAN DNS сохранён; применение может потребовать перезагрузки" })))
}

#[derive(Deserialize)]
pub struct FirewallUpdate { upnp: Option<bool>, dmz: Option<bool>, dmz_ip: Option<String>, dmz_wan: Option<String> }

pub async fn panel_firewall_update(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<FirewallUpdate>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    auth::require(&c, &headers, true)?;
    if !get_bool(&c, "allow_writes", false) { return Err(ApiError::bad("запись выключена")); }
    let mut pairs: Vec<(&'static str, String)> = Vec::new();
    if let Some(v) = b.upnp { pairs.push(("UPNP", if v { "1" } else { "0" }.to_string())); }
    if let Some(v) = b.dmz { pairs.push(("DMZ_ENABLE", if v { "1" } else { "0" }.to_string())); }
    if let Some(v) = b.dmz_ip.filter(|s| !s.trim().is_empty()) {
        let ip: std::net::Ipv4Addr = v.trim().parse().map_err(|_| ApiError::bad("DMZ IP должен быть IPv4"))?;
        pairs.push(("DMZ_IP", ip.to_string()));
    }
    if let Some(v) = b.dmz_wan.filter(|s| !s.trim().is_empty()) { pairs.push(("DMZ_WAN", v)); }
    if pairs.is_empty() { return Err(ApiError::bad("нет изменений")); }
    crate::backup::snapshot(&state.cfg.data_dir, "prewrite").map_err(|e| ApiError::internal(format!("backup: {e}")))?;
    tokio::task::spawn_blocking(move || {
        let refs: Vec<(&str, &str)> = pairs.iter().map(|(k, v)| (*k, v.as_str())).collect();
        crate::mib::set_many(&refs)
    }).await.map_err(internal)?.map_err(|e| ApiError::bad(e.to_string()))?;
    Ok(Json(json!({ "ok": true, "note": "Firewall/NAT сохранён; применение может потребовать перезагрузки" })))
}

// ---- HTTPS / internet exposure -------------------------------------------

pub async fn tls_gate(State(state): State<Shared>, req: axum::extract::Request, next: axum::middleware::Next) -> Response {
    if !state.tls_enabled.load(Ordering::Relaxed) {
        return StatusCode::NOT_FOUND.into_response();
    }
    next.run(req).await
}

pub async fn tls_info(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    require_admin(&s)?;
    Ok(Json(json!({
        "enabled": state.tls_enabled.load(Ordering::Relaxed),
        "available": state.tls_listening.load(Ordering::Relaxed),
        "port": state.tls_port,
        "fingerprint": state.tls_fingerprint,
        "cert_path": state.tls_cert_path,
        "self_signed": true,
        "note": "Self-signed certificate. Browsers will warn once; compare the fingerprint."
    })))
}

#[derive(Deserialize)]
pub struct TlsToggle { enabled: bool, confirm: Option<String> }

pub async fn tls_toggle(State(state): State<Shared>, headers: HeaderMap, Json(b): Json<TlsToggle>) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if b.enabled && !state.tls_listening.load(Ordering::Relaxed) {
        return Err(ApiError::bad("HTTPS listener is not available (port busy?)"));
    }
    if b.enabled && b.confirm.as_deref() != Some("I_UNDERSTAND") {
        return Err(ApiError::bad("confirmation required"));
    }
    db::set_setting(&c, "tls_exposure", if b.enabled { "true" } else { "false" }).map_err(internal)?;
    state.tls_enabled.store(b.enabled, Ordering::Relaxed);
    tracing::info!("tls exposure set to {enabled}", enabled = b.enabled);
    Ok(Json(json!({ "ok": true, "enabled": b.enabled })))
}

// ---- Self-update ---------------------------------------------------------

pub async fn update_status(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, false)?;
    require_admin(&s)?;
    Ok(Json(json!(crate::update::status(&state.cfg).await)))
}

pub async fn update_apply(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if !get_bool(&c, "allow_writes", false) { return Err(ApiError::bad("запись выключена")); }
    let v = crate::update::apply(&state.cfg).await.map_err(|e| ApiError::bad(format!("{e:#}")))?;
    Ok(Json(json!({ "ok": true, "version": v, "note": "обновление установлено; панель перезапускается" })))
}

pub async fn update_rollback(State(state): State<Shared>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let c = conn(&state)?;
    let s = auth::require(&c, &headers, true)?;
    require_admin(&s)?;
    if !get_bool(&c, "allow_writes", false) { return Err(ApiError::bad("запись выключена")); }
    crate::update::rollback(&state.cfg).map_err(|e| ApiError::bad(format!("{e:#}")))?;
    Ok(Json(json!({ "ok": true, "note": "откат выполнен; панель перезапускается" })))
}
