use anyhow::Result;
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};

#[derive(serde::Serialize, Clone)]
pub struct ServerRow {
    pub id: i64,
    pub tag: String,
    pub kind: String,
    pub host: String,
    pub port: i64,
    pub group_name: Option<String>,
    pub raw_json: String,
    pub latency_ms: Option<i64>,
    pub enabled: i64,
    pub subscription_id: Option<i64>,
}

#[derive(serde::Serialize)]
pub struct SubRow {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub user_agent: Option<String>,
    pub hwid: Option<String>,
    pub insecure: i64,
    pub enabled: i64,
    pub last_refresh: Option<String>,
    pub last_error: Option<String>,
    pub server_count: i64,
}

pub fn open(path: &std::path::Path) -> Result<Connection> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(std::time::Duration::from_millis(4000))?;
    let _ = conn.pragma_update(None, "journal_mode", "WAL");
    let _ = conn.pragma_update(None, "synchronous", "NORMAL");
    conn.execute_batch(include_str!("../migrations/001_init.sql"))?;
    for sql in [
        "ALTER TABLE users ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]'",
        "ALTER TABLE users ADD COLUMN security_question TEXT",
        "ALTER TABLE users ADD COLUMN security_answer_hash TEXT",
        "ALTER TABLE users ADD COLUMN updated_at TEXT",
    ] { let _ = conn.execute(sql, []); }
    Ok(conn)
}

pub fn now() -> String {
    Utc::now().to_rfc3339()
}

pub fn seed_settings(conn: &Connection) -> Result<()> {
    let defaults = [
        ("split_ru_direct", "true"),
        ("singbox_conf_dir", "/var/apps/sing-box/conf"),
        ("adguard_url", ""),
        ("adguard_user", ""),
        ("adguard_password", ""),
        ("traffic_retention_days", "30"),
        ("refresh_hours", "6"),
        ("active_limit", "200"),
        ("allow_writes", "false"),
        ("vpn_autostart", "false"),
    ];
    for (k, v) in defaults {
        conn.execute("INSERT OR IGNORE INTO settings(key,value) VALUES(?1,?2)", params![k, v])?;
    }
    Ok(())
}

pub fn get_setting(conn: &Connection, key: &str) -> Result<Option<String>> {
    Ok(conn.query_row("SELECT value FROM settings WHERE key=?1", params![key], |r| r.get(0)).optional()?)
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<()> {
    conn.execute("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![key, value])?;
    Ok(())
}

pub fn list_servers(conn: &Connection, q: &str, group: &str, offset: i64, limit: i64) -> Result<(Vec<ServerRow>, i64)> {
    let like = format!("%{}%", q);
    let mut sql = String::from("SELECT id,tag,kind,host,port,group_name,raw_json,latency_ms,enabled,subscription_id FROM servers WHERE enabled=1");
    let mut count_sql = String::from("SELECT COUNT(*) FROM servers WHERE enabled=1");
    let mut args: Vec<String> = Vec::new();
    if !q.is_empty() {
        sql.push_str(" AND (tag LIKE ?1 OR host LIKE ?1 OR kind LIKE ?1)");
        count_sql.push_str(" AND (tag LIKE ?1 OR host LIKE ?1 OR kind LIKE ?1)");
        args.push(like.clone());
    }
    if !group.is_empty() {
        let n = args.len() + 1;
        sql.push_str(&format!(" AND group_name = ?{n}"));
        count_sql.push_str(&format!(" AND group_name = ?{n}"));
        args.push(group.to_string());
    }
    sql.push_str(&format!(" ORDER BY (latency_ms IS NULL), latency_ms ASC, tag ASC LIMIT {limit} OFFSET {offset}"));
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(rusqlite::params_from_iter(args.iter()), |r| {
        Ok(ServerRow {
            id: r.get(0)?, tag: r.get(1)?, kind: r.get(2)?, host: r.get(3)?, port: r.get(4)?,
            group_name: r.get(5)?, raw_json: r.get(6)?, latency_ms: r.get(7)?, enabled: r.get(8)?,
            subscription_id: r.get(9)?,
        })
    })?.collect::<rusqlite::Result<Vec<_>>>()?;
    let total: i64 = conn.query_row(&count_sql, rusqlite::params_from_iter(args.iter()), |r| r.get(0))?;
    Ok((rows, total))
}

pub fn list_groups(conn: &Connection) -> Result<Vec<String>> {
    let mut stmt = conn.prepare("SELECT DISTINCT group_name FROM servers WHERE group_name IS NOT NULL AND group_name <> '' ORDER BY group_name")?;
    let rows = stmt.query_map([], |r| r.get::<_, String>(0))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn get_server(conn: &Connection, id: i64) -> Result<Option<ServerRow>> {
    Ok(conn.query_row("SELECT id,tag,kind,host,port,group_name,raw_json,latency_ms,enabled,subscription_id FROM servers WHERE id=?1", params![id], |r| {
        Ok(ServerRow { id: r.get(0)?, tag: r.get(1)?, kind: r.get(2)?, host: r.get(3)?, port: r.get(4)?, group_name: r.get(5)?, raw_json: r.get(6)?, latency_ms: r.get(7)?, enabled: r.get(8)?, subscription_id: r.get(9)? })
    }).optional()?)
}

pub fn all_enabled_servers(conn: &Connection) -> Result<Vec<ServerRow>> {
    let mut stmt = conn.prepare("SELECT id,tag,kind,host,port,group_name,raw_json,latency_ms,enabled,subscription_id FROM servers WHERE enabled=1 ORDER BY tag")?;
    let rows = stmt.query_map([], |r| {
        Ok(ServerRow { id: r.get(0)?, tag: r.get(1)?, kind: r.get(2)?, host: r.get(3)?, port: r.get(4)?, group_name: r.get(5)?, raw_json: r.get(6)?, latency_ms: r.get(7)?, enabled: r.get(8)?, subscription_id: r.get(9)? })
    })?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn update_latency(conn: &Connection, id: i64, ms: Option<i64>) -> Result<()> {
    conn.execute("UPDATE servers SET latency_ms=?1 WHERE id=?2", params![ms, id])?;
    Ok(())
}

pub fn list_subs(conn: &Connection) -> Result<Vec<SubRow>> {
    let mut stmt = conn.prepare("SELECT s.id,s.name,s.url,s.user_agent,s.hwid,s.insecure,s.enabled,s.last_refresh,s.last_error,(SELECT COUNT(*) FROM servers x WHERE x.subscription_id=s.id) FROM subscriptions s ORDER BY s.id DESC")?;
    let rows = stmt.query_map([], |r| Ok(SubRow {
        id: r.get(0)?, name: r.get(1)?, url: r.get(2)?, user_agent: r.get(3)?, hwid: r.get(4)?,
        insecure: r.get(5)?, enabled: r.get(6)?, last_refresh: r.get(7)?, last_error: r.get(8)?, server_count: r.get(9)?,
    }))?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn get_sub(conn: &Connection, id: i64) -> Result<Option<(String, String, Option<String>, Option<String>, i64)>> {
    Ok(conn.query_row("SELECT name,url,user_agent,hwid,insecure FROM subscriptions WHERE id=?1", params![id], |r| {
        Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
    }).optional()?)
}

pub fn insert_sub(conn: &Connection, name: &str, url: &str, ua: Option<&str>, hwid: Option<&str>, insecure: bool) -> Result<i64> {
    conn.execute("INSERT INTO subscriptions(name,url,user_agent,hwid,insecure,enabled,created_at) VALUES(?1,?2,?3,?4,?5,1,?6)",
        params![name, url, ua, hwid, insecure as i64, now()])?;
    Ok(conn.last_insert_rowid())
}

pub fn update_sub(conn: &Connection, id: i64, name: &str, url: &str, ua: Option<&str>, hwid: Option<&str>, insecure: bool) -> Result<()> {
    conn.execute(
        "UPDATE subscriptions SET name=?1,url=?2,user_agent=?3,hwid=?4,insecure=?5 WHERE id=?6",
        params![name, url, ua, hwid, insecure as i64, id],
    )?;
    Ok(())
}

pub fn delete_sub(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM servers WHERE subscription_id=?1", params![id])?;
    conn.execute("DELETE FROM subscriptions WHERE id=?1", params![id])?;
    Ok(())
}

pub fn set_sub_result(conn: &Connection, id: i64, error: Option<&str>) -> Result<()> {
    conn.execute("UPDATE subscriptions SET last_refresh=?1,last_error=?2 WHERE id=?3", params![now(), error, id])?;
    Ok(())
}

pub fn insert_server_row(conn: &Connection, sub_id: Option<i64>, p: &crate::subscription::Parsed) -> Result<()> {
    conn.execute(
        "INSERT INTO servers(subscription_id,tag,kind,host,port,group_name,raw_json,enabled,fingerprint,updated_at)
         VALUES(?1,?2,?3,?4,?5,?6,?7,1,?8,?9)
         ON CONFLICT(fingerprint) DO UPDATE SET subscription_id=excluded.subscription_id, tag=excluded.tag,
           kind=excluded.kind, host=excluded.host, port=excluded.port, group_name=excluded.group_name,
           raw_json=excluded.raw_json, enabled=1, updated_at=excluded.updated_at",
        params![sub_id, p.tag, p.kind, p.host, p.port, p.group, p.raw_json, p.fingerprint, now()],
    )?;
    Ok(())
}

pub fn update_server(conn: &Connection, id: i64, tag: &str, group: Option<&str>, enabled: bool) -> Result<()> {
    conn.execute(
        "UPDATE servers SET tag=?1, group_name=?2, enabled=?3, updated_at=?4 WHERE id=?5",
        params![tag, group, enabled as i64, now(), id],
    )?;
    Ok(())
}

pub fn delete_server(conn: &Connection, id: i64) -> Result<()> {
    conn.execute("DELETE FROM servers WHERE id=?1", params![id])?;
    Ok(())
}
