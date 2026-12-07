use anyhow::{anyhow, Result};
use serde_json::{json, Map, Value};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use crate::db::ServerRow;

#[derive(Clone, Default)]
pub struct RouteRule {
    pub kind: String,
    pub value: String,
    pub action: String,
}

pub fn runtime_tag(s: &ServerRow) -> String {
    format!("{}#{}", s.tag, s.id)
}

fn config_files(dir: &Path) -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) == Some("json") {
                v.push(p);
            }
        }
    }
    v.sort();
    v
}

pub fn read_configs(dir: &Path) -> Vec<Value> {
    config_files(dir)
        .into_iter()
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .filter_map(|s| serde_json::from_str::<Value>(&s).ok())
        .collect()
}

pub fn clash_api_base(dir: &Path) -> Option<String> {
    for v in read_configs(dir) {
        if let Some(addr) = v.pointer("/experimental/clash_api/external_controller").and_then(|x| x.as_str()) {
            let base = if addr.starts_with("http") { addr.to_string() } else { format!("http://{addr}") };
            return Some(base.trim_end_matches('/').to_string());
        }
    }
    None
}

pub fn selector_group(dir: &Path) -> Option<String> {
    for v in read_configs(dir) {
        if let Some(arr) = v.get("outbounds").and_then(|x| x.as_array()) {
            for o in arr {
                if o.get("type").and_then(|x| x.as_str()) == Some("selector") {
                    if o.get("tag").and_then(|x| x.as_str()) == Some("proxy") {
                        return Some("proxy".into());
                    }
                }
            }
        }
    }
    None
}

pub fn running() -> bool {
    Command::new("pidof").arg("sing-box").output().map(|o| o.status.success()).unwrap_or(false)
}

pub fn version(bin: &Path) -> Option<String> {
    let out = Command::new(bin).arg("version").output().ok()?;
    let s = String::from_utf8_lossy(&out.stdout);
    s.lines().next().map(|l| l.trim().to_string())
}

pub async fn api_get(base: &str, path: &str) -> Result<Value> {
    let url = format!("{base}{path}");
    let resp = reqwest::Client::builder().timeout(Duration::from_secs(2)).build()?.get(url).send().await?;
    if !resp.status().is_success() { return Err(anyhow!("clash api {}", resp.status())); }
    Ok(resp.json().await?)
}

pub async fn active_server(dir: &Path) -> Option<String> {
    let base = clash_api_base(dir)?;
    let v = api_get(&base, "/proxies").await.ok()?;
    v.pointer("/proxies/proxy")?.get("now")?.as_str().map(|s| s.to_string())
}

pub async fn select(dir: &Path, tag: &str) -> Result<()> {
    let base = clash_api_base(dir).ok_or_else(|| anyhow!("Clash API не включён"))?;
    let resp = reqwest::Client::builder().timeout(Duration::from_secs(3)).build()?.put(format!("{base}/proxies/proxy"))
        .json(&json!({ "name": tag })).send().await?;
    if !resp.status().is_success() { return Err(anyhow!("Clash API select {}", resp.status())); }
    Ok(())
}

fn write_atomic(path: &Path, value: &Value) -> Result<()> {
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, serde_json::to_vec_pretty(value)?)?;
    std::fs::rename(tmp, path)?;
    Ok(())
}

fn outbound_exists(dir: &Path, typ: &str) -> bool {
    read_configs(dir).iter().any(|v| {
        v.get("outbounds").and_then(|x| x.as_array()).map(|a| {
            a.iter().any(|o| o.get("type").and_then(|x| x.as_str()) == Some(typ))
        }).unwrap_or(false)
    })
}

fn ensure_route(dir: &Path, split_ru: bool, rules: &[RouteRule]) -> Result<()> {
    let path = dir.join("02-route.json");
    let mut v = if let Ok(s) = std::fs::read_to_string(&path) {
        serde_json::from_str::<Value>(&s).unwrap_or_else(|_| json!({}))
    } else { json!({}) };
    if !v.is_object() { v = json!({}); }
    let obj = v.as_object_mut().unwrap();

    let dns = obj.remove("dns");
    let mut outbounds = obj.remove("outbounds").and_then(|x| x.as_array().cloned()).unwrap_or_default();
    if !outbound_exists(dir, "direct") {
        outbounds.push(json!({ "type": "direct", "tag": "direct" }));
    }
    if rules.iter().any(|r| r.action == "block") && !outbound_exists(dir, "block") {
        outbounds.push(json!({ "type": "block", "tag": "block" }));
    }

    let old_route = obj.remove("route").unwrap_or_else(|| json!({}));
    let auto = old_route.get("auto_detect_interface").cloned();
    let resolver = old_route.get("default_domain_resolver").cloned();

    let mut r = vec![
        json!({ "action": "sniff" }),
        json!({ "protocol": "dns", "action": "hijack-dns" }),
        json!({ "ip_is_private": true, "outbound": "direct" }),
    ];
    if split_ru {
        r.push(json!({ "domain_suffix": [".ru", ".рф", ".yandex.ru", ".yandex.net", ".ya.ru"], "outbound": "direct" }));
    }
    for rule in rules {
        if rule.value.trim().is_empty() { continue; }
        let key = match rule.kind.as_str() {
            "domain_suffix" => "domain_suffix",
            "domain" => "domain",
            "ip_cidr" => "ip_cidr",
            _ => continue,
        };
        let action = if rule.action == "block" { "block" } else if rule.action == "direct" { "direct" } else { "proxy" };
        r.push(json!({ key: [rule.value.trim()], "outbound": action }));
    }

    let mut route = Map::new();
    route.insert("rules".into(), Value::Array(r));
    route.insert("final".into(), json!("proxy"));
    if let Some(a) = auto { route.insert("auto_detect_interface".into(), a); }
    if let Some(d) = resolver { route.insert("default_domain_resolver".into(), d); }
    obj.insert("route".into(), Value::Object(route));
    obj.insert("outbounds".into(), Value::Array(outbounds));
    if let Some(d) = dns { obj.insert("dns".into(), d); }
    write_atomic(&path, &v)
}

pub fn generate_config(dir: &Path, servers: &[ServerRow], split_ru: bool, clash_api: &str, rules: &[RouteRule], selected_tag: Option<&str>) -> Result<PathBuf> {
    if servers.is_empty() { return Err(anyhow!("нет серверов для конфига")); }
    std::fs::create_dir_all(dir)?;
    let stamp = chrono::Utc::now().format("%Y%m%d-%H%M%S").to_string();
    let backup = dir.join(format!("backup-dashify-{stamp}"));
    std::fs::create_dir_all(&backup)?;
    for name in ["01-sub.json", "02-route.json"] {
        let p = dir.join(name);
        if p.exists() { let _ = std::fs::copy(&p, backup.join(name)); }
    }

    let mut out: Vec<Value> = Vec::new();
    if !outbound_exists(dir, "direct") { out.push(json!({ "type": "direct", "tag": "direct" })); }
    if rules.iter().any(|r| r.action == "block") && !outbound_exists(dir, "block") { out.push(json!({ "type": "block", "tag": "block" })); }
    let mut tags: Vec<String> = Vec::new();
    for s in servers {
        if let Ok(mut v) = serde_json::from_str::<Value>(&s.raw_json) {
            let tag = runtime_tag(s);
            v["tag"] = json!(tag);
            out.push(v);
            tags.push(tag);
        }
    }
    let default = selected_tag
        .filter(|t| tags.iter().any(|x| x == t))
        .map(|t| t.to_string())
        .or_else(|| tags.first().cloned())
        .unwrap_or_else(|| "direct".into());
    out.push(json!({ "type": "selector", "tag": "proxy", "outbounds": tags, "default": default }));
    let mut root = Map::new();
    root.insert("outbounds".into(), Value::Array(out));
    root.insert("experimental".into(), json!({ "clash_api": { "external_controller": clash_api } }));
    write_atomic(&dir.join("01-sub.json"), &Value::Object(root))?;
    ensure_route(dir, split_ru, rules)?;
    Ok(backup)
}

pub fn restore_backup(backup: &Path, dir: &Path) {
    for name in ["01-sub.json", "02-route.json"] {
        let src = backup.join(name);
        let dst = dir.join(name);
        if src.exists() { let _ = std::fs::copy(&src, &dst); }
    }
}

pub fn check_config(bin: &Path, dir: &Path) -> Result<()> {
    let out = Command::new(bin).arg("check").arg("-C").arg(dir).output()?;
    if !out.status.success() {
        return Err(anyhow!("sing-box check failed: {}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)));
    }
    Ok(())
}

pub fn restart(bin: &Path, dir: &Path) -> Result<()> {
    let _ = Command::new("killall").arg("sing-box").output();
    std::thread::sleep(Duration::from_millis(400));
    let cmd = format!("trap '' HUP; '{}' run -C '{}' >> /tmp/sb.log 2>&1 &", bin.display(), dir.display());
    Command::new("sh").arg("-c").arg(&cmd).status()?;
    std::thread::sleep(Duration::from_millis(1800));
    if !running() { return Err(anyhow!("sing-box не поднялся")); }
    Ok(())
}

pub fn delay(host: &str, port: u16) -> Option<u64> {
    let addrs: Vec<_> = (host, port).to_socket_addrs().ok()?.collect();
    for a in addrs {
        let start = Instant::now();
        if TcpStream::connect_timeout(&a, Duration::from_secs(3)).is_ok() {
            return Some(start.elapsed().as_millis() as u64);
        }
    }
    None
}


/// Remove the redirect/firewall state left by vpn.sh. Safe to call when
/// sing-box is stopped; restores direct internet after a failed disconnect.
pub fn repair_network() -> String {
    let mut out = String::new();
    let _ = Command::new("killall").arg("sing-box").output();
    out.push_str("sing-box stopped\n");

    // Remove every PREROUTING jump, not just one.
    for _ in 0..12 {
        let ok = Command::new("iptables")
            .args(["-t", "nat", "-D", "PREROUTING", "-p", "tcp", "-j", "SINGBOX"])
            .status().map(|s| s.success()).unwrap_or(false);
        if !ok { break; }
        out.push_str("removed PREROUTING jump\n");
    }
    for _ in 0..12 {
        let ok = Command::new("iptables")
            .args(["-D", "FORWARD", "-p", "udp", "--dport", "443", "-j", "REJECT"])
            .status().map(|s| s.success()).unwrap_or(false);
        if !ok { break; }
        out.push_str("removed UDP/443 reject\n");
    }
    let _ = Command::new("iptables").args(["-t", "nat", "-F", "SINGBOX"]).output();
    let _ = Command::new("iptables").args(["-t", "nat", "-X", "SINGBOX"]).output();

    let conntrack = Command::new("conntrack").arg("-F").output();
    if conntrack.map(|o| o.status.success()).unwrap_or(false) {
        out.push_str("conntrack flushed\n");
    } else {
        let _ = Command::new("ip").args(["route", "flush", "cache"]).output();
        out.push_str("route cache flushed\n");
    }
    let _ = std::fs::write("/proc/sys/net/ipv6/conf/all/disable_ipv6", b"0\n");
    out.push_str("ipv6 restore attempted\n");
    out
}
