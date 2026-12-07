mod adguard;
mod api;
mod auth;
mod backup;
mod config;
mod db;
mod error;
mod mib;
mod singbox;
mod subscription;
mod traffic;
mod timefix;

use std::sync::Arc;

use axum::routing::{get, post};
use axum::Router;
use axum::response::Redirect;
use tokio::sync::Mutex;
use tower_http::services::{ServeDir, ServeFile};
use tower_http::trace::TraceLayer;

use crate::config::Config;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(std::env::var("RUST_LOG").unwrap_or_else(|_| "dashify=info,tower_http=warn".into()))
        .init();

    let cfg = Config::from_env();
    cfg.ensure_dirs()?;
    {
        let c = db::open(&cfg.db_path)?;
        db::seed_settings(&c)?;
        auth::ensure_admin(&cfg, &c)?;
        let count: i64 = c.query_row("SELECT COUNT(*) FROM servers", [], |r| r.get(0)).unwrap_or(0);
        if count == 0 {
            let p = cfg.singbox_conf_dir.join("01-sub.json");
            if let Ok(s) = std::fs::read_to_string(&p) {
                match subscription::parse(&s, "stock") {
                    Ok(list) => { for x in &list { let _ = db::insert_server_row(&c, None, x); } }
                    Err(e) => tracing::warn!("stock sing-box parse: {e}"),
                }
            }
        }
    }

    let state = Arc::new(api::AppState {
        cfg: cfg.clone(),
        traffic: Mutex::new(traffic::TrafficState::default()),
    });
    {
        let data = cfg.data_dir.clone();
        tokio::spawn(async move {
            loop {
                if let Err(e) = backup::periodic(&data) { tracing::warn!("backup: {e}"); }
                tokio::time::sleep(std::time::Duration::from_secs(3600)).await;
            }
        });
    }

    let api = Router::new()
        .route("/me", get(api::me))
        .route("/logout", post(api::logout))
        .route("/status", get(api::status))
        .route("/servers", get(api::servers).post(api::server_add))
        .route("/groups", get(api::groups))
        .route("/servers/select", post(api::select_server))
        .route("/servers/{id}/latency", post(api::latency))
        .route("/servers/{id}", get(api::server_get).put(api::server_update).delete(api::server_delete))
        .route("/subscriptions", get(api::subscriptions).post(api::add_sub))
        .route("/subscriptions/{id}", axum::routing::delete(api::delete_sub))
        .route("/subscriptions/{id}/refresh", post(api::refresh_sub))
        .route("/traffic/live", get(api::traffic_live))
        .route("/traffic/history", get(api::traffic_history))
        .route("/adguard/status", get(api::adguard_status))
        .route("/adguard/filtering", post(api::adguard_filtering))
        .route("/settings", get(api::settings_get).put(api::settings_put))
        .route("/singbox/logs", get(api::singbox_logs))
        .route("/singbox/connect", post(api::singbox_connect))
        .route("/singbox/disconnect", post(api::singbox_disconnect))
        .route("/singbox/restart", post(api::singbox_restart))
        .route("/singbox/apply", post(api::singbox_apply))
        .route("/singbox/validate", post(api::singbox_validate))
        .route("/panel", get(api::panel))
        .route("/panel/wifi", post(api::panel_wifi_update))
        .route("/panel/lan", post(api::panel_lan_update))
        .route("/panel/wan", post(api::panel_wan_update))
        .route("/panel/firewall", post(api::panel_firewall_update))
        .route("/wifi/secret", get(api::wifi_secret))
        .route("/diag/ping", post(api::diag_ping))
        .route("/users", get(api::users_list).post(api::user_create))
        .route("/users/{id}", axum::routing::put(api::user_update).delete(api::user_delete))
        .route("/users/me/password", post(api::me_password))
        .route("/users/me/security", post(api::me_security))
        .route("/auth/forgot", post(api::forgot))
        .route("/backups", get(api::backups_list).post(api::backup_create))
        .route("/backups/{id}/restore", post(api::backup_restore))
        .route("/rules", get(api::rules_get).post(api::rule_add))
        .route("/rules/{id}", axum::routing::delete(api::rule_delete));


    let static_dir = cfg.static_dir.clone();
    let app = Router::new()
        .route("/", get(|| async { Redirect::permanent("/app/") }))
        .route("/login", get(api::login_page).post(api::login_post))
        .route("/forgot", get(api::forgot_page).post(api::forgot_form))
        .route("/setup", get(api::setup_page).post(api::setup_post))
        .route("/app", get(api::app_index))
        .route("/app/{*path}", get(api::app_index))
        .nest("/api", api)
        .nest_service("/assets", ServeDir::new(static_dir.join("assets")))
        .route_service("/manifest.webmanifest", ServeFile::new(static_dir.join("manifest.webmanifest")))
        .route_service("/icon.svg", ServeFile::new(static_dir.join("icon.svg")))
        .fallback_service(ServeDir::new(static_dir.clone()).fallback(ServeFile::new(static_dir.join("index.html"))))
        .with_state(state.clone())
        .layer(TraceLayer::new_for_http());

    let listener_main = tokio::net::TcpListener::bind(&cfg.bind).await?;
    tracing::info!("Dashify listening on {}", cfg.bind);
    axum::serve(listener_main, app).await?;
    Ok(())
}
