use anyhow::{anyhow, Result};
use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine};
use percent_encoding::percent_decode_str;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::path::Path;
use url::Url;

fn b64decode(s: &str) -> Option<Vec<u8>> {
    STANDARD.decode(s).ok()
        .or_else(|| STANDARD.decode(s.trim_end_matches('=')).ok())
        .or_else(|| URL_SAFE_NO_PAD.decode(s.trim_end_matches('=')).ok())
}

pub struct Parsed {
    pub tag: String,
    pub kind: String,
    pub host: String,
    pub port: i64,
    pub group: Option<String>,
    pub raw_json: String,
    pub fingerprint: String,
}

pub async fn fetch(url: &str, ua: Option<&str>, hwid: Option<&str>, insecure: bool, tmp_dir: &Path) -> Result<String> {
    std::fs::create_dir_all(tmp_dir)?;
    let tmp = tmp_dir.join(format!("sub-{}.tmp", uuid::Uuid::new_v4()));
    let curl = std::env::var("CURL_BIN").unwrap_or_else(|_| "curl".into());
    let mut cmd = tokio::process::Command::new(curl);
    cmd.args(["-sS", "-L", "--max-time", "120", "-o"]).arg(&tmp);
    if insecure { cmd.arg("-k"); }
    if let Some(u) = ua.filter(|s| !s.is_empty()) { cmd.args(["-H", &format!("User-Agent: {u}")]); }
    if let Some(h) = hwid.filter(|s| !s.is_empty()) { cmd.args(["-H", &format!("X-HWID: {h}")]); }
    cmd.arg(url);
    let out = cmd.output().await?;
    if !out.status.success() {
        let e = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let _ = std::fs::remove_file(&tmp);
        return Err(anyhow!("curl: {e}"));
    }
    let meta = std::fs::metadata(&tmp)?;
    if meta.len() > 64 * 1024 * 1024 {
        let _ = std::fs::remove_file(&tmp);
        return Err(anyhow!("подписка слишком большая (>64 MiB)"));
    }
    let s = std::fs::read_to_string(&tmp)?;
    let _ = std::fs::remove_file(&tmp);
    Ok(s)
}

pub fn parse(content: &str, sub_name: &str) -> Result<Vec<Parsed>> {
    let t = content.trim();
    if t.is_empty() { return Err(anyhow!("пустой ответ подписки")); }
    if t.starts_with('{') || t.starts_with('[') {
        if let Ok(v) = serde_json::from_str::<Value>(t) {
            if v.get("outbounds").is_some() {
                let mut all = parse_singbox(&v, sub_name).unwrap_or_default();
                all.extend(parse_xray_config(&v, sub_name));
                if !all.is_empty() { return Ok(all); }
            }
            if v.get("proxies").is_some() { return parse_clash(&v, sub_name); }
            if let Some(arr) = v.as_array() {
                // Array of full per-server configs (Xray/V2Ray) vs array of sing-box outbounds.
                let mut all = Vec::new();
                let mut configs = 0;
                for cfg in arr {
                    if cfg.get("outbounds").is_some() {
                        configs += 1;
                        if let Ok(mut part) = parse_singbox(cfg, sub_name) { all.append(&mut part); }
                        all.extend(parse_xray_config(cfg, sub_name));
                    }
                }
                if configs > 0 && !all.is_empty() { return Ok(all); }
                return parse_singbox(&json!({ "outbounds": arr }), sub_name);
            }
            // Subscription format: {"0": {full sing-box config}, "1": {...}, ...}
            if let Some(obj) = v.as_object() {
                let mut all = Vec::new();
                for cfg in obj.values() {
                    if cfg.get("outbounds").is_some() {
                        if let Ok(mut part) = parse_singbox(cfg, sub_name) { all.append(&mut part); }
                        all.extend(parse_xray_config(cfg, sub_name));
                    }
                }
                if !all.is_empty() { return Ok(all); }
            }
        }
    }
    if let Ok(v) = serde_yaml::from_str::<Value>(t) {
        if v.get("outbounds").is_some() { return parse_singbox(&v, sub_name); }
        if v.get("proxies").is_some() { return parse_clash(&v, sub_name); }
    }
    let cleaned: String = t.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect::<Vec<_>>().join("");
    if let Ok(dec) = STANDARD.decode(cleaned.as_bytes()) {
        if let Ok(s) = String::from_utf8(dec) {
            if s.contains("://") { return parse_links(&s, sub_name); }
        }
    }
    if let Ok(dec) = URL_SAFE_NO_PAD.decode(cleaned.trim_end_matches('=')) {
        if let Ok(s) = String::from_utf8(dec) {
            if s.contains("://") { return parse_links(&s, sub_name); }
        }
    }
    if t.contains("://") { return parse_links(t, sub_name); }
    Err(anyhow!("неизвестный формат подписки"))
}

fn s(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(|x| x.as_str()).map(|x| x.trim().to_string()).filter(|x| !x.is_empty())
}
fn i(v: &Value, k: &str) -> Option<i64> {
    v.get(k).and_then(|x| x.as_i64()).or_else(|| v.get(k).and_then(|x| x.as_str()).and_then(|x| x.parse().ok()))
}
fn b(v: &Value, k: &str) -> bool {
    v.get(k).and_then(|x| x.as_bool()).unwrap_or(false)
}
fn fingerprint(kind: &str, host: &str, port: i64, identity: &str) -> String {
    let mut h = Sha256::new();
    h.update(format!("{kind}|{host}|{port}|{identity}"));
    STANDARD.encode(h.finalize())
}

fn identity(o: &Value) -> String {
    for k in ["uuid", "password", "username", "method"] {
        if let Some(v) = s(o, k) { return format!("{k}={v}"); }
    }
    s(o, "tag").unwrap_or_default()
}

fn parse_singbox(v: &Value, group: &str) -> Result<Vec<Parsed>> {
    let arr = v.get("outbounds").and_then(|x| x.as_array()).ok_or_else(|| anyhow!("нет outbounds"))?;
    let mut out = Vec::new();
    for (idx, o) in arr.iter().enumerate() {
        let kind = s(o, "type").unwrap_or_default();
        if ["direct", "block", "dns", "selector", "urltest"].contains(&kind.as_str()) { continue; }
        let host = s(o, "server").unwrap_or_default();
        let port = i(o, "server_port").unwrap_or(0);
        if host.is_empty() || port == 0 { continue; }
        let tag = s(o, "tag").unwrap_or_else(|| format!("{group}-{idx}"));
        let raw = serde_json::to_string(o)?;
        let fp = fingerprint(&kind, &host, port, &identity(o));
        out.push(Parsed { tag, kind, host, port, group: Some(group.to_string()), raw_json: raw, fingerprint: fp });
    }
    Ok(out)
}

fn clash_tls(p: &Value) -> Option<Value> {
    let enabled = b(p, "tls") || b(p, "reality");
    if !enabled { return None; }
    let mut t = Map::new();
    t.insert("enabled".into(), json!(true));
    if let Some(sni) = s(p, "servername").or_else(|| s(p, "sni")) { t.insert("server_name".into(), json!(sni)); }
    if b(p, "reality") {
        let mut r = Map::new();
        r.insert("enabled".into(), json!(true));
        if let Some(k) = s(p, "public-key").or_else(|| s(p, "public_key")) { r.insert("public_key".into(), json!(k)); }
        if let Some(k) = s(p, "short-id").or_else(|| s(p, "short_id")) { r.insert("short_id".into(), json!(k)); }
        t.insert("reality".into(), Value::Object(r));
    }
    Some(Value::Object(t))
}

fn clash_transport(p: &Value) -> Option<Value> {
    let net = s(p, "network").unwrap_or_else(|| "tcp".into());
    if net == "tcp" { return None; }
    let mut t = Map::new();
    t.insert("type".into(), json!(net));
    if let Some(path) = s(p, "path").or_else(|| p.pointer("/ws-opts/path").and_then(|x| x.as_str()).map(|x| x.to_string())) {
        t.insert("path".into(), json!(path));
    }
    if let Some(h) = s(p, "host").or_else(|| p.pointer("/ws-opts/headers/Host").and_then(|x| x.as_str()).map(|x| x.to_string())) {
        t.insert("headers".into(), json!({ "Host": h }));
    }
    Some(Value::Object(t))
}

fn clash_to_singbox(p: &Value, tag: &str) -> Option<Value> {
    let typ = s(p, "type")?;
    let host = s(p, "server")?;
    let port = i(p, "port").or_else(|| i(p, "server_port"))?;
    let mut o = Map::new();
    o.insert("tag".into(), json!(tag));
    o.insert("server".into(), json!(host));
    o.insert("server_port".into(), json!(port));
    match typ.as_str() {
        "ss" => {
            o.insert("type".into(), json!("shadowsocks"));
            o.insert("method".into(), json!(s(p, "cipher").unwrap_or_else(|| "aes-128-gcm".into())));
            o.insert("password".into(), json!(s(p, "password").unwrap_or_default()));
        }
        "vmess" => {
            o.insert("type".into(), json!("vmess"));
            o.insert("uuid".into(), json!(s(p, "uuid").unwrap_or_default()));
            o.insert("alter_id".into(), json!(i(p, "alterId").unwrap_or(0)));
            if let Some(c) = s(p, "cipher") { o.insert("security".into(), json!(c)); }
            if let Some(t) = clash_tls(p) { o.insert("tls".into(), t); }
            if let Some(t) = clash_transport(p) { o.insert("transport".into(), t); }
        }
        "trojan" => {
            o.insert("type".into(), json!("trojan"));
            o.insert("password".into(), json!(s(p, "password").unwrap_or_default()));
            if let Some(t) = clash_tls(p) { o.insert("tls".into(), t); }
            if let Some(t) = clash_transport(p) { o.insert("transport".into(), t); }
        }
        "vless" => {
            o.insert("type".into(), json!("vless"));
            o.insert("uuid".into(), json!(s(p, "uuid").unwrap_or_default()));
            if let Some(flow) = s(p, "flow") { o.insert("flow".into(), json!(flow)); }
            if let Some(t) = clash_tls(p) { o.insert("tls".into(), t); }
            if let Some(t) = clash_transport(p) { o.insert("transport".into(), t); }
        }
        "hysteria2" | "hy2" => {
            o.insert("type".into(), json!("hysteria2"));
            o.insert("password".into(), json!(s(p, "password").unwrap_or_default()));
            if let Some(t) = clash_tls(p) { o.insert("tls".into(), t); } else { o.insert("tls".into(), json!({ "enabled": true })); }
        }
        _ => return None,
    }
    Some(Value::Object(o))
}

fn parse_clash(v: &Value, group: &str) -> Result<Vec<Parsed>> {
    let arr = v.get("proxies").and_then(|x| x.as_array()).ok_or_else(|| anyhow!("нет proxies"))?;
    let mut out = Vec::new();
    for (idx, p) in arr.iter().enumerate() {
        let tag = s(p, "name").unwrap_or_else(|| format!("{group}-{idx}"));
        let host = s(p, "server").unwrap_or_default();
        let port = i(p, "port").or_else(|| i(p, "server_port")).unwrap_or(0);
        if host.is_empty() || port == 0 { continue; }
        if let Some(o) = clash_to_singbox(p, &tag) {
            let kind = s(&o, "type").unwrap_or_else(|| "unknown".into());
            let raw = serde_json::to_string(&o)?;
            let fp = fingerprint(&kind, &host, port, &identity(&o));
            out.push(Parsed { tag, kind, host, port, group: Some(group.to_string()), raw_json: raw, fingerprint: fp });
        }
    }
    Ok(out)
}

fn tls_from_query(q: &[(String, String)]) -> Option<Value> {
    let get = |k: &str| q.iter().find(|(a, _)| a == k).map(|(_, b)| b.clone()).filter(|x| !x.is_empty());
    let security = get("security").unwrap_or_else(|| "none".into());
    if security == "none" { return None; }
    let mut t = Map::new();
    t.insert("enabled".into(), json!(true));
    if let Some(sni) = get("sni").or_else(|| get("host")) { t.insert("server_name".into(), json!(sni)); }
    if let Some(fp) = get("fp") { t.insert("utls".into(), json!({ "enabled": true, "fingerprint": fp })); }
    if security == "reality" {
        let mut r = Map::new();
        r.insert("enabled".into(), json!(true));
        if let Some(k) = get("pbk") { r.insert("public_key".into(), json!(k)); }
        if let Some(k) = get("sid") { r.insert("short_id".into(), json!(k)); }
        t.insert("reality".into(), Value::Object(r));
    }
    Some(Value::Object(t))
}

fn transport_from_query(q: &[(String, String)]) -> Option<Value> {
    let get = |k: &str| q.iter().find(|(a, _)| a == k).map(|(_, b)| b.clone()).filter(|x| !x.is_empty());
    let net = get("type").unwrap_or_else(|| "tcp".into());
    if net == "tcp" || net == "none" { return None; }
    let mut t = Map::new();
    t.insert("type".into(), json!(net));
    if let Some(path) = get("path") { t.insert("path".into(), json!(path)); }
    if let Some(host) = get("host") { t.insert("headers".into(), json!({ "Host": host })); }
    if let Some(svc) = get("serviceName") { t.insert("service_name".into(), json!(svc)); }
    Some(Value::Object(t))
}

fn parse_link(line: &str, idx: usize, group: &str) -> Option<Parsed> {
    if let Some(rest) = line.strip_prefix("vmess://") {
        let raw = rest.split('#').next().unwrap_or(rest);
        let dec = b64decode(raw)?;
        let v: Value = serde_json::from_slice(&dec).ok()?;
        let host = s(&v, "add")?;
        let port = i(&v, "port")?;
        let tag = s(&v, "ps").unwrap_or_else(|| format!("{group}-{idx}"));
        let mut o = Map::new();
        o.insert("type".into(), json!("vmess"));
        o.insert("tag".into(), json!(tag));
        o.insert("server".into(), json!(host));
        o.insert("server_port".into(), json!(port));
        o.insert("uuid".into(), json!(s(&v, "id").unwrap_or_default()));
        o.insert("alter_id".into(), json!(i(&v, "aid").unwrap_or(0)));
        if let Some(scy) = s(&v, "scy") { o.insert("security".into(), json!(scy)); }
        if s(&v, "tls").as_deref() == Some("tls") {
            let sni = s(&v, "sni").or_else(|| s(&v, "host"));
            let mut t = Map::new(); t.insert("enabled".into(), json!(true));
            if let Some(sni) = sni { t.insert("server_name".into(), json!(sni)); }
            o.insert("tls".into(), Value::Object(t));
        }
        let net = s(&v, "net").unwrap_or_else(|| "tcp".into());
        if net != "tcp" {
            let mut t = Map::new(); t.insert("type".into(), json!(net));
            if let Some(path) = s(&v, "path") { t.insert("path".into(), json!(path)); }
            if let Some(h) = s(&v, "host") { t.insert("headers".into(), json!({ "Host": h })); }
            o.insert("transport".into(), Value::Object(t));
        }
        let o = Value::Object(o);
        let raw = serde_json::to_string(&o).ok()?;
        let fp = fingerprint("vmess", &host, port, &identity(&o));
        return Some(Parsed { tag, kind: "vmess".into(), host, port, group: Some(group.into()), raw_json: raw, fingerprint: fp });
    }

    let uscheme = line.split("://").next()?.to_lowercase();
    if uscheme == "ss" {
        return parse_ss(line, idx, group);
    }
    let url = Url::parse(line).ok()?;
    let scheme = url.scheme().to_lowercase();
    let host = url.host_str()?.to_string();
    let port = url.port()? as i64;
    let tag = url.fragment().map(|f| percent_decode_str(f).decode_utf8_lossy().to_string()).filter(|f| !f.is_empty()).unwrap_or_else(|| format!("{group}-{idx}"));
    let q: Vec<(String, String)> = url.query_pairs().map(|(a, b)| (a.to_string(), b.to_string())).collect();
    let get = |k: &str| q.iter().find(|(a, _)| a == k).map(|(_, b)| b.clone()).filter(|x| !x.is_empty());
    let mut o = Map::new();
    o.insert("tag".into(), json!(tag));
    o.insert("server".into(), json!(host));
    o.insert("server_port".into(), json!(port));
    match scheme.as_str() {
        "vless" => {
            o.insert("type".into(), json!("vless"));
            o.insert("uuid".into(), json!(url.username()));
            if let Some(flow) = get("flow") { o.insert("flow".into(), json!(flow)); }
        }
        "trojan" => {
            o.insert("type".into(), json!("trojan"));
            o.insert("password".into(), json!(url.password().or_else(|| Some(url.username())).unwrap_or_default()));
        }
        "hysteria2" | "hy2" => {
            o.insert("type".into(), json!("hysteria2"));
            o.insert("password".into(), json!(url.password().or_else(|| Some(url.username())).unwrap_or_default()));
        }
        _ => return None,
    }
    if let Some(t) = tls_from_query(&q) {
        o.insert("tls".into(), t);
    } else if scheme == "trojan" || scheme == "hysteria2" || scheme == "hy2" {
        let mut t = Map::new();
        t.insert("enabled".into(), json!(true));
        if let Some(sni) = get("sni").or_else(|| get("host")) { t.insert("server_name".into(), json!(sni)); }
        o.insert("tls".into(), Value::Object(t));
    }
    if let Some(t) = transport_from_query(&q) { o.insert("transport".into(), t); }
    let o = Value::Object(o);
    let kind = scheme;
    let raw = serde_json::to_string(&o).ok()?;
    let fp = fingerprint(&kind, &host, port, &identity(&o));
    Some(Parsed { tag, kind, host, port, group: Some(group.into()), raw_json: raw, fingerprint: fp })
}

fn parse_ss(line: &str, idx: usize, group: &str) -> Option<Parsed> {
    let body = line.strip_prefix("ss://")?;
    let (body, frag) = body.split_once('#').map(|(a, b)| (a, Some(b))).unwrap_or((body, None));
    let tag = frag.map(|f| percent_decode_str(f).decode_utf8_lossy().to_string()).filter(|f| !f.is_empty()).unwrap_or_else(|| format!("{group}-{idx}"));
    let (userinfo, hostport) = if let Some((u, h)) = body.rsplit_once('@') { (u.to_string(), h.to_string()) } else {
        let dec = b64decode(body)?;
        let s = String::from_utf8(dec).ok()?;
        let (u, h) = s.rsplit_once('@')?;
        (u.to_string(), h.to_string())
    };
    let (method, password) = if let Some((m, p)) = userinfo.split_once(':') { (m.to_string(), p.to_string()) } else {
        let dec = b64decode(&userinfo)?;
        let s = String::from_utf8(dec).ok()?;
        let (m, p) = s.split_once(':')?;
        (m.to_string(), p.to_string())
    };
    let (host, port) = hostport.rsplit_once(':')?;
    let port = port.parse::<i64>().ok()?;
    let mut o = Map::new();
    o.insert("type".into(), json!("shadowsocks"));
    o.insert("tag".into(), json!(tag));
    o.insert("server".into(), json!(host));
    o.insert("server_port".into(), json!(port));
    o.insert("method".into(), json!(method));
    o.insert("password".into(), json!(password));
    let o = Value::Object(o);
    let raw = serde_json::to_string(&o).ok()?;
    let fp = fingerprint("shadowsocks", host, port, &identity(&o));
    Some(Parsed { tag, kind: "shadowsocks".into(), host: host.to_string(), port, group: Some(group.into()), raw_json: raw, fingerprint: fp })
}

fn xray_tls(stream: &Value) -> Option<Value> {
    let security = s(stream, "security").unwrap_or_else(|| "none".into());
    if security == "none" { return None; }
    let real = stream.get("realitySettings");
    let tls = stream.get("tlsSettings");
    let mut t = Map::new();
    t.insert("enabled".into(), json!(true));
    let sni = real.and_then(|x| s(x, "serverName")).or_else(|| tls.and_then(|x| s(x, "serverName")));
    if let Some(v) = sni { t.insert("server_name".into(), json!(v)); }
    if security == "reality" {
        let r = real.unwrap_or(&Value::Null);
        let mut rm = Map::new();
        rm.insert("enabled".into(), json!(true));
        if let Some(v) = s(r, "publicKey") { rm.insert("public_key".into(), json!(v)); }
        if let Some(v) = s(r, "shortId") { rm.insert("short_id".into(), json!(v)); }
        t.insert("reality".into(), Value::Object(rm));
        if let Some(fp) = s(r, "fingerprint") {
            t.insert("utls".into(), json!({ "enabled": true, "fingerprint": fp }));
        }
    } else if let Some(fp) = tls.and_then(|x| s(x, "fingerprint")) {
        t.insert("utls".into(), json!({ "enabled": true, "fingerprint": fp }));
    }
    Some(Value::Object(t))
}

fn xray_transport(stream: &Value) -> Option<Value> {
    let net = s(stream, "network").unwrap_or_else(|| "tcp".into());
    if net == "tcp" { return None; }
    let mut t = Map::new();
    match net.as_str() {
        "ws" => {
            t.insert("type".into(), json!("ws"));
            if let Some(w) = stream.get("wsSettings") {
                if let Some(path) = s(w, "path") { t.insert("path".into(), json!(path)); }
                if let Some(host) = w.get("headers").and_then(|h| h.get("Host")).and_then(|x| x.as_str()) {
                    t.insert("headers".into(), json!({ "Host": host }));
                }
            }
        }
        "grpc" => {
            t.insert("type".into(), json!("grpc"));
            if let Some(g) = stream.get("grpcSettings") {
                if let Some(svc) = s(g, "serviceName") { t.insert("service_name".into(), json!(svc)); }
            }
        }
        "http" => {
            t.insert("type".into(), json!("http"));
            if let Some(h) = stream.get("httpSettings") {
                if let Some(path) = s(h, "path") { t.insert("path".into(), json!(path)); }
                if let Some(host) = h.get("host").and_then(|x| x.as_str()) { t.insert("host".into(), json!([host])); }
            }
        }
        "xhttp" => {
            // Xray XHTTP is not a native sing-box transport; map the common path/host to HTTP.
            t.insert("type".into(), json!("http"));
            if let Some(x) = stream.get("xhttpSettings") {
                if let Some(path) = s(x, "path") { t.insert("path".into(), json!(path)); }
                if let Some(host) = s(x, "host") { t.insert("host".into(), json!([host])); }
            }
        }
        _ => { t.insert("type".into(), json!(net)); }
    }
    Some(Value::Object(t))
}

fn parse_xray_config(v: &Value, group: &str) -> Vec<Parsed> {
    let remarks = s(v, "remarks").or_else(|| s(v, "serverDescription")).unwrap_or_default();
    let arr = match v.get("outbounds").and_then(|x| x.as_array()) { Some(a) => a, None => return Vec::new() };
    let mut out = Vec::new();
    for (idx, o) in arr.iter().enumerate() {
        let proto = s(o, "protocol").unwrap_or_default();
        let settings = o.get("settings").unwrap_or(&Value::Null);
        let stream = o.get("streamSettings").unwrap_or(&Value::Null);
        let tls = xray_tls(stream);
        let transport = xray_transport(stream);
        match proto.as_str() {
            "vless" | "vmess" => {
                let Some(vnext) = settings.get("vnext").and_then(|x| x.as_array()) else { continue };
                for (j, vn) in vnext.iter().enumerate() {
                    let Some(host) = s(vn, "address") else { continue };
                    let Some(port) = i(vn, "port") else { continue };
                    let users = vn.get("users").and_then(|x| x.as_array()).cloned().unwrap_or_default();
                    for (k, u) in users.iter().enumerate() {
                        let Some(uuid) = s(u, "id") else { continue };
                        let tag = if !remarks.is_empty() { remarks.clone() } else { s(o, "tag").unwrap_or_else(|| format!("{group}-{idx}-{j}-{k}")) };
                        let mut m = Map::new();
                        m.insert("type".into(), json!(proto.clone()));
                        m.insert("tag".into(), json!(tag.clone()));
                        m.insert("server".into(), json!(host.clone()));
                        m.insert("server_port".into(), json!(port));
                        m.insert("uuid".into(), json!(uuid.clone()));
                        if let Some(flow) = s(u, "flow") { if !flow.is_empty() { m.insert("flow".into(), json!(flow)); } }
                        if proto == "vmess" {
                            m.insert("alter_id".into(), json!(i(u, "alterId").unwrap_or(0)));
                            if let Some(sec) = s(u, "security") { m.insert("security".into(), json!(sec)); }
                        }
                        if let Some(t) = tls.clone() { m.insert("tls".into(), t); }
                        if let Some(t) = transport.clone() { m.insert("transport".into(), t); }
                        let val = Value::Object(m);
                        let raw = match serde_json::to_string(&val) { Ok(x) => x, Err(_) => continue };
                        let fp = fingerprint(&proto, &host, port, &identity(&val));
                        out.push(Parsed { tag, kind: proto.clone(), host: host.clone(), port, group: Some(group.into()), raw_json: raw, fingerprint: fp });
                    }
                }
            }
            "trojan" | "shadowsocks" => {
                let Some(servers) = settings.get("servers").and_then(|x| x.as_array()) else { continue };
                for (j, srv) in servers.iter().enumerate() {
                    let Some(host) = s(srv, "address") else { continue };
                    let Some(port) = i(srv, "port") else { continue };
                    let tag = if !remarks.is_empty() { remarks.clone() } else { s(o, "tag").unwrap_or_else(|| format!("{group}-{idx}-{j}")) };
                    let mut m = Map::new();
                    m.insert("type".into(), json!(proto.clone()));
                    m.insert("tag".into(), json!(tag.clone()));
                    m.insert("server".into(), json!(host.clone()));
                    m.insert("server_port".into(), json!(port));
                    if let Some(pw) = s(srv, "password") { m.insert("password".into(), json!(pw)); }
                    if proto == "shadowsocks" { if let Some(method) = s(srv, "method") { m.insert("method".into(), json!(method)); } }
                    if let Some(t) = tls.clone() { m.insert("tls".into(), t); }
                    if let Some(t) = transport.clone() { m.insert("transport".into(), t); }
                    let val = Value::Object(m);
                    let raw = match serde_json::to_string(&val) { Ok(x) => x, Err(_) => continue };
                    let fp = fingerprint(&proto, &host, port, &identity(&val));
                    out.push(Parsed { tag, kind: proto.clone(), host: host.clone(), port, group: Some(group.into()), raw_json: raw, fingerprint: fp });
                }
            }
            _ => {}
        }
    }
    out
}

fn parse_links(text: &str, group: &str) -> Result<Vec<Parsed>> {
    let mut out = Vec::new();
    for (i, line) in text.lines().enumerate() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') { continue; }
        if let Some(p) = parse_link(line, i, group) { out.push(p); }
    }
    if out.is_empty() { Err(anyhow!("в подписке не найдено поддерживаемых серверов")) } else { Ok(out) }
}

pub fn parse_uri(uri: &str, group: &str) -> Result<Parsed> {
    let line = uri.trim();
    if line.is_empty() { return Err(anyhow!("пустой URI")); }
    parse_link(line, 0, group).ok_or_else(|| anyhow!("не удалось разобрать URI (поддерживаются vless/vmess/trojan/ss/hysteria2)"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b64(s: &str) -> String { STANDARD.encode(s.as_bytes()) }

    #[test]
    fn parses_vless_uri() {
        let p = parse_uri("vless://11111111-1111-1111-1111-111111111111@example.com:443?security=tls&sni=example.com&type=ws&path=%2Fws#Test%20Node", "grp").unwrap();
        assert_eq!(p.kind, "vless");
        assert_eq!(p.host, "example.com");
        assert_eq!(p.port, 443);
        assert_eq!(p.tag, "Test Node");
        assert!(p.raw_json.contains("\"type\":\"vless\""));
        assert!(p.raw_json.contains("\"server_name\":\"example.com\""));
    }

    #[test]
    fn parses_trojan_uri() {
        let p = parse_uri("trojan://secret@1.2.3.4:8443?sni=node.example#T", "grp").unwrap();
        assert_eq!(p.kind, "trojan");
        assert_eq!(p.host, "1.2.3.4");
        assert_eq!(p.port, 8443);
        assert!(p.raw_json.contains("\"password\":\"secret\""));
        assert!(p.raw_json.contains("\"enabled\":true"));
    }

    #[test]
    fn parses_ss_uri_base64_userinfo() {
        let user = b64("aes-128-gcm:pass");
        let uri = format!("ss://{user}@5.6.7.8:8388#SS");
        let p = parse_uri(&uri, "grp").unwrap();
        assert_eq!(p.kind, "shadowsocks");
        assert_eq!(p.host, "5.6.7.8");
        assert_eq!(p.port, 8388);
        assert!(p.raw_json.contains("aes-128-gcm"));
    }

    #[test]
    fn parses_vmess_uri() {
        let json = r#"{"add":"9.9.9.9","port":"443","id":"11111111-1111-1111-1111-111111111111","ps":"VM","net":"ws","tls":"tls","host":"cdn.example","path":"/x"}"#;
        let uri = format!("vmess://{}", b64(json));
        let p = parse_uri(&uri, "grp").unwrap();
        assert_eq!(p.kind, "vmess");
        assert_eq!(p.host, "9.9.9.9");
        assert_eq!(p.port, 443);
        assert_eq!(p.tag, "VM");
    }

    #[test]
    fn parses_base64_link_list() {
        let body = b64("vless://11111111-1111-1111-1111-111111111111@a.example:443?security=tls#A\ntrojan://p@b.example:443#B");
        let list = parse(&body, "sub").unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].kind, "vless");
        assert_eq!(list[1].kind, "trojan");
    }

    #[test]
    fn parses_multi_config_json() {
        let body = r#"{"0":{"outbounds":[{"type":"vless","tag":"a","server":"a.example","server_port":443,"uuid":"11111111-1111-1111-1111-111111111111"}]},"1":{"outbounds":[{"type":"trojan","tag":"b","server":"b.example","server_port":443,"password":"p"}]}}"#;
        let list = parse(body, "sub").unwrap();
        assert_eq!(list.len(), 2);
    }

    #[test]
    fn parses_xray_array_of_configs() {
        let body = r#"[{"outbounds":[{"protocol":"vless","tag":"a","settings":{"vnext":[{"address":"a.example","port":443,"users":[{"id":"11111111-1111-1111-1111-111111111111"}]}]},"streamSettings":{"network":"tcp","security":"reality","realitySettings":{"serverName":"a.example","publicKey":"pk","shortId":"sid"}}}]},{"outbounds":[{"protocol":"vless","tag":"b","settings":{"vnext":[{"address":"b.example","port":443,"users":[{"id":"22222222-2222-2222-2222-222222222222"}]}]},"streamSettings":{"network":"tcp","security":"tls"}}]}]"#;
        let list = parse(body, "sub").unwrap();
        assert_eq!(list.len(), 2);
    }

    #[test]
    fn xray_uses_remarks_as_name() {
        let body = r#"[{"remarks":"NL 📺","outbounds":[{"protocol":"vless","tag":"dec31-tcp","settings":{"vnext":[{"address":"a.example","port":443,"users":[{"id":"11111111-1111-1111-1111-111111111111"}]}]},"streamSettings":{"network":"tcp","security":"reality"}}]}]"#;
        let list = parse(body, "sub").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].tag, "NL 📺");
    }

    #[test]
    fn parses_xray_vless_reality() {
        let body = r#"{"0":{"outbounds":[{"protocol":"vless","tag":"x","settings":{"vnext":[{"address":"x.example","port":443,"users":[{"id":"11111111-1111-1111-1111-111111111111","flow":"xtls-rprx-vision"}]}]},"streamSettings":{"network":"tcp","security":"reality","realitySettings":{"serverName":"x.example","publicKey":"pk","shortId":"sid","fingerprint":"chrome"}}}]}}"#;
        let list = parse(body, "sub").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].host, "x.example");
        assert!(list[0].raw_json.contains("\"reality\""));
    }

    #[test]
    fn parses_clash_yaml() {
        let yaml = "proxies:\n  - name: T\n    type: trojan\n    server: y.example\n    port: 443\n    password: p\n    tls: true\n";
        let list = parse(yaml, "sub").unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].host, "y.example");
        assert_eq!(list[0].kind, "trojan");
    }
}
