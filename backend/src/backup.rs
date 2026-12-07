use anyhow::{anyhow, Result};
use chrono::{DateTime, Duration, Utc};
use std::path::{Path, PathBuf};
use std::process::Command;

fn backups_dir(data: &Path) -> PathBuf { data.join("backups") }

pub fn snapshot(data: &Path, label: &str) -> Result<PathBuf> {
    let stamp = Utc::now().format("%Y%m%d-%H%M%S");
    let dir = backups_dir(data).join(format!("{label}-{stamp}"));
    std::fs::create_dir_all(&dir)?;
    let cfg = Path::new("/var/config/config.xml");
    if cfg.exists() { std::fs::copy(cfg, dir.join("config.xml"))?; }
    if let Ok(out) = Command::new("/bin/mib").args(["all", "cs"]).output() {
        if out.status.success() {
            std::fs::write(dir.join("mib.txt"), &out.stdout)?;
        }
    }
    std::fs::write(dir.join("meta.txt"), format!("label={label}\nts={}\n", Utc::now().to_rfc3339()))?;
    Ok(dir)
}

pub fn prune(data: &Path, keep_hours: i64) {
    let dir = backups_dir(data);
    let Ok(rd) = std::fs::read_dir(&dir) else { return };
    let cutoff = Utc::now() - Duration::hours(keep_hours);
    for e in rd.flatten() {
        let p = e.path();
        if !p.is_dir() { continue; }
        let Ok(md) = e.metadata() else { continue };
        let Ok(modified) = md.modified() else { continue };
        let dt: DateTime<Utc> = modified.into();
        if dt < cutoff { let _ = std::fs::remove_dir_all(p); }
    }
}

pub fn periodic(data: &Path) -> Result<()> {
    let dir = backups_dir(data);
    let mut last: Option<DateTime<Utc>> = None;
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            if let Ok(md) = e.metadata() { if let Ok(m) = md.modified() { let dt: DateTime<Utc> = m.into(); if last.map(|x| dt > x).unwrap_or(true) { last = Some(dt); } } }
        }
    }
    let due = last.map(|x| Utc::now() - x > Duration::hours(24)).unwrap_or(true);
    if due { snapshot(data, "auto")?; }
    prune(data, 36);
    Ok(())
}

#[derive(serde::Serialize)]
pub struct BackupInfo { pub id: String, pub ts: String }

pub fn list(data: &Path) -> Vec<BackupInfo> {
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(backups_dir(data)) {
        for e in rd.flatten() {
            if !e.path().is_dir() { continue; }
            let id = e.file_name().to_string_lossy().to_string();
            let ts = e.metadata().ok().and_then(|m| m.modified().ok())
                .map(|t| { let dt: DateTime<Utc> = t.into(); dt.to_rfc3339() }).unwrap_or_default();
            out.push(BackupInfo { id, ts });
        }
    }
    out.sort_by(|a, b| b.ts.cmp(&a.ts));
    out
}

pub fn restore(data: &Path, id: &str) -> Result<()> {
    if id.contains('/') || id.contains("..") || id.is_empty() {
        return Err(anyhow!("некорректный id бэкапа"));
    }
    let src = backups_dir(data).join(id).join("config.xml");
    if !src.exists() { return Err(anyhow!("в бэкапе нет config.xml")); }
    std::fs::copy(src, "/var/config/config.xml")?;
    Ok(())
}
