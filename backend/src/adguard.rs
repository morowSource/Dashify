use anyhow::{anyhow, Result};
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Serialize, Default)]
pub struct TopClient {
    pub name: String,
    pub count: u64,
}

#[derive(Serialize, Default)]
pub struct AdGuardStatus {
    pub configured: bool,
    pub ok: bool,
    pub version: Option<String>,
    pub filtering_enabled: Option<bool>,
    pub queries: Option<u64>,
    pub blocked: Option<u64>,
    pub blocked_ratio: Option<f64>,
    pub avg_processing_ms: Option<f64>,
    pub top_clients: Vec<TopClient>,
    pub error: Option<String>,
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder().timeout(Duration::from_secs(3)).build()?)
}

fn base(url: &str) -> String {
    url.trim().trim_end_matches('/').to_string()
}

pub async fn status(url: &str, user: &str, pass: &str) -> AdGuardStatus {
    let mut out = AdGuardStatus { configured: !url.trim().is_empty(), ..Default::default() };
    if !out.configured { return out; }
    let base = base(url);
    let c = match client() { Ok(c) => c, Err(e) => { out.error = Some(e.to_string()); return out; } };
    let req = |path: &str| {
        let mut r = c.get(format!("{base}{path}"));
        if !user.is_empty() { r = r.basic_auth(user, Some(pass)); }
        r
    };
    let status = match req("/control/status").send().await {
        Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
        Ok(r) => { out.error = Some(format!("/control/status {}", r.status())); return out; }
        Err(e) => { out.error = Some(e.to_string()); return out; }
    };
    if let Some(v) = status {
        out.ok = true;
        out.version = v.get("version").and_then(|x| x.as_str()).map(|s| s.to_string());
    }
    if let Ok(r) = req("/control/stats").send().await {
        if let Ok(v) = r.json::<Value>().await {
            out.queries = v.get("num_dns_queries").and_then(|x| x.as_u64());
            out.blocked = v.get("num_blocked_filtering").and_then(|x| x.as_u64());
            out.avg_processing_ms = v.get("avg_processing_time").and_then(|x| x.as_f64()).map(|x| x * 1000.0);
            if let (Some(q), Some(b)) = (out.queries, out.blocked) {
                if q > 0 { out.blocked_ratio = Some(b as f64 / q as f64); }
            }
            if let Some(arr) = v.get("top_clients").and_then(|x| x.as_array()) {
                out.top_clients = arr.iter().filter_map(|c| {
                    Some(TopClient {
                        name: c.get("name").and_then(|x| x.as_str())?.to_string(),
                        count: c.get("count").and_then(|x| x.as_u64()).unwrap_or(0),
                    })
                }).collect();
            }
        }
    }
    if let Ok(r) = req("/control/filtering/status").send().await {
        if let Ok(v) = r.json::<Value>().await {
            out.filtering_enabled = v.get("enabled").and_then(|x| x.as_bool());
        }
    }
    out
}

pub async fn set_filtering(url: &str, user: &str, pass: &str, enabled: bool) -> Result<()> {
    let base = base(url);
    if base.is_empty() { return Err(anyhow!("AdGuard URL не задан")); }
    let c = client()?;
    let mut r = c.post(format!("{base}/control/filtering/status")).json(&serde_json::json!({ "enabled": enabled }));
    if !user.is_empty() { r = r.basic_auth(user, Some(pass)); }
    let resp = r.send().await?;
    if !resp.status().is_success() {
        return Err(anyhow!("AdGuard {}", resp.status()));
    }
    Ok(())
}
