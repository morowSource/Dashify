use anyhow::Result;
use chrono::{DateTime, Duration, Timelike, Utc};
use rusqlite::params;
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, VecDeque};
use std::path::Path;
use std::time::Instant;

#[derive(Clone, Serialize)]
pub struct TrafficPoint {
    pub ts: String,
    pub rx: u64,
    pub tx: u64,
}

#[derive(Clone, Serialize)]
pub struct ClientUsage {
    pub ip: String,
    pub rx: u64,
    pub tx: u64,
}

#[derive(Serialize)]
pub struct TrafficLive {
    pub rx_bps: u64,
    pub tx_bps: u64,
    pub clients: Vec<ClientUsage>,
    pub points: Vec<TrafficPoint>,
}

#[derive(Default)]
pub struct TrafficState {
    last_rx: u64,
    last_tx: u64,
    last: Option<Instant>,
    points: VecDeque<TrafficPoint>,
    last_db: Option<Instant>,
}

fn read_iface() -> (u64, u64) {
    let mut rx = 0u64;
    let mut tx = 0u64;
    if let Ok(s) = std::fs::read_to_string("/proc/net/dev") {
        for line in s.lines().skip(2) {
            let Some((name, rest)) = line.split_once(':') else { continue };
            let name = name.trim();
            if name == "lo" { continue; }
            let f: Vec<&str> = rest.split_whitespace().collect();
            if f.len() >= 9 {
                rx += f[0].parse::<u64>().unwrap_or(0);
                tx += f[8].parse::<u64>().unwrap_or(0);
            }
        }
    }
    (rx, tx)
}

fn read_conntrack() -> Vec<ClientUsage> {
    let mut map: HashMap<String, (u64, u64)> = HashMap::new();
    for path in ["/proc/net/nf_conntrack", "/proc/net/ip_conntrack"] {
        let Ok(s) = std::fs::read_to_string(path) else { continue };
        for line in s.lines() {
            let mut src = None;
            let mut bytes = 0u64;
            for tok in line.split_whitespace() {
                if let Some(v) = tok.strip_prefix("src=") { src = Some(v.to_string()); }
                if let Some(v) = tok.strip_prefix("bytes=") { bytes = v.parse().unwrap_or(0); }
            }
            if let (Some(ip), true) = (src, bytes > 0) {
                let e = map.entry(ip).or_insert((0, 0));
                e.0 += bytes;
            }
        }
        if !map.is_empty() { break; }
    }
    let mut v: Vec<ClientUsage> = map.into_iter().map(|(ip, (rx, tx))| ClientUsage { ip, rx, tx }).collect();
    v.sort_by(|a, b| b.rx.cmp(&a.rx));
    v.truncate(50);
    v
}

pub fn live(state: &mut TrafficState, db_path: &Path) -> TrafficLive {
    let (rx, tx) = read_iface();
    let now = Utc::now();
    let mut rx_bps = 0u64;
    let mut tx_bps = 0u64;
    if let Some(prev) = state.last {
        let secs = prev.elapsed().as_secs_f64().max(0.2);
        rx_bps = (rx.saturating_sub(state.last_rx) as f64 / secs) as u64;
        tx_bps = (tx.saturating_sub(state.last_tx) as f64 / secs) as u64;
    }
    state.last_rx = rx;
    state.last_tx = tx;
    state.last = Some(Instant::now());

    let point = TrafficPoint { ts: now.to_rfc3339(), rx: rx_bps, tx: tx_bps };
    state.points.push_back(point.clone());
    while state.points.len() > 300 { state.points.pop_front(); }

    let write = state.last_db.map(|t| t.elapsed().as_secs() >= 30).unwrap_or(true);
    if write {
        state.last_db = Some(Instant::now());
        if let Ok(conn) = crate::db::open(db_path) {
            let _ = conn.execute(
                "INSERT INTO traffic_samples(ts,client_ip,rx,tx) VALUES(?1,'__total__',?2,?3)",
                params![now.to_rfc3339(), rx_bps, tx_bps],
            );
            for c in read_conntrack() {
                let _ = conn.execute(
                    "INSERT INTO traffic_samples(ts,client_ip,rx,tx) VALUES(?1,?2,?3,?4)",
                    params![now.to_rfc3339(), c.ip, c.rx, c.tx],
                );
            }
            let retention = crate::db::get_setting(&conn, "traffic_retention_days")
                .ok().flatten().and_then(|v| v.parse::<i64>().ok()).unwrap_or(30);
            let cutoff = (now - Duration::days(retention)).to_rfc3339();
            let _ = conn.execute("DELETE FROM traffic_samples WHERE ts < ?1", params![cutoff]);
        }
    }

    TrafficLive {
        rx_bps,
        tx_bps,
        clients: read_conntrack(),
        points: state.points.iter().cloned().collect(),
    }
}

pub fn history(conn: &rusqlite::Connection, hours: i64) -> Result<(Vec<TrafficPoint>, Vec<ClientUsage>)> {
    let since = (Utc::now() - Duration::hours(hours.max(1))).to_rfc3339();
    let mut stmt = conn.prepare("SELECT ts,client_ip,rx,tx FROM traffic_samples WHERE ts >= ?1 ORDER BY ts ASC")?;
    let mut rows = stmt.query(params![since])?;
    let mut buckets: BTreeMap<String, (u64, u64)> = BTreeMap::new();
    let mut clients: HashMap<String, (u64, u64)> = HashMap::new();
    while let Some(r) = rows.next()? {
        let ts: String = r.get(0)?;
        let ip: String = r.get(1)?;
        let rx: i64 = r.get(2)?;
        let tx: i64 = r.get(3)?;
        if ip == "__total__" {
            let key = bucket(&ts);
            let e = buckets.entry(key).or_insert((0, 0));
            e.0 += rx.max(0) as u64;
            e.1 += tx.max(0) as u64;
        } else {
            let e = clients.entry(ip).or_insert((0, 0));
            e.0 += rx.max(0) as u64;
            e.1 += tx.max(0) as u64;
        }
    }
    let mut points: Vec<TrafficPoint> = buckets.into_iter().map(|(ts, (rx, tx))| TrafficPoint { ts, rx, tx }).collect();
    if points.len() > 600 {
        let step = points.len() / 600 + 1;
        points = points.into_iter().step_by(step).collect();
    }
    let mut cl: Vec<ClientUsage> = clients.into_iter().map(|(ip, (rx, tx))| ClientUsage { ip, rx, tx }).collect();
    cl.sort_by(|a, b| b.rx.cmp(&a.rx));
    cl.truncate(50);
    Ok((points, cl))
}

fn bucket(ts: &str) -> String {
    let Ok(dt) = DateTime::parse_from_rfc3339(ts) else { return ts.to_string() };
    let dt = dt.with_timezone(&Utc);
    let min = (dt.minute() / 5) * 5;
    let b = dt.date_naive().and_hms_opt(dt.hour(), min, 0).unwrap_or_else(|| dt.naive_utc());
    b.and_utc().to_rfc3339()
}
