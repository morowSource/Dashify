use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Component, Path};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use flate2::read::GzDecoder;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::config::Config;
use crate::db;

const ASSET: &str = "dashify-mips.tar.gz";
const MAX_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Clone, Default, serde::Serialize)]
pub struct UpdateStatus {
    pub current: String,
    pub latest: Option<String>,
    pub available: bool,
    pub release_url: Option<String>,
    pub notes: Option<String>,
    pub published_at: Option<String>,
    pub asset_url: Option<String>,
    pub digest: Option<String>,
    pub sha256_url: Option<String>,
    pub error: Option<String>,
    pub rollback_available: bool,
    pub install_dir: String,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Clone, Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

fn client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(format!("Dashify/{}", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .build()?)
}

fn api_url(cfg: &Config) -> String {
    std::env::var("DASHIFY_UPDATE_API").unwrap_or_else(|_| {
        format!("https://api.github.com/repos/{}/releases/latest", cfg.update_repo)
    })
}

fn normalize_tag(v: &str) -> String {
    v.trim().trim_start_matches(['v', 'V']).to_string()
}

fn is_newer(latest: &str, current: &str) -> bool {
    match (semver::Version::parse(latest), semver::Version::parse(current)) {
        (Ok(l), Ok(c)) => l > c,
        _ => false,
    }
}

async fn latest_release(cfg: &Config) -> Result<Release> {
    let r = client()?.get(api_url(cfg))
        .header("Accept", "application/vnd.github+json")
        .send().await
        .context("GitHub request failed")?;
    if r.status() == reqwest::StatusCode::NOT_FOUND {
        bail!("no published releases");
    }
    let r = r.error_for_status().context("GitHub API error")?;
    Ok(r.json::<Release>().await.context("parse GitHub release")?)
}

pub async fn status(cfg: &Config) -> UpdateStatus {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let install_dir = cfg.install_dir.clone();
    let rollback_available = cfg.install_dir.join("dashify.prev").exists();
    let mut out = UpdateStatus {
        current: current.clone(),
        rollback_available,
        install_dir: install_dir.display().to_string(),
        ..Default::default()
    };
    let rel = match latest_release(cfg).await {
        Ok(r) => r,
        Err(e) => { out.error = Some(format!("{e:#}")); return out; }
    };
    let latest = normalize_tag(&rel.tag_name);
    out.available = is_newer(&latest, &current);
    out.latest = Some(latest);
    out.release_url = rel.html_url;
    out.notes = rel.body;
    out.published_at = rel.published_at;
    let sha_asset = rel.assets.iter().find(|a| a.name == "dashify-mips.tar.gz.sha256").map(|a| a.browser_download_url.clone());
    out.sha256_url = sha_asset;
    if let Some(a) = rel.assets.into_iter().find(|a| a.name == ASSET) {
        out.asset_url = Some(a.browser_download_url);
        out.digest = a.digest;
    } else if out.available {
        out.error = Some(format!("release has no {ASSET} asset"));
    }
    out
}

fn hex(data: &[u8]) -> String {
    data.iter().map(|b| format!("{b:02x}")).collect()
}

fn extract(archive: &[u8], dest: &Path) -> Result<()> {
    fs::create_dir_all(dest)?;
    let mut tar = tar::Archive::new(GzDecoder::new(archive));
    let mut total: u64 = 0;
    let mut count = 0usize;
    for entry in tar.entries().context("read archive")? {
        let mut entry = entry.context("archive entry")?;
        count += 1;
        if count > 5000 { bail!("archive has too many entries"); }
        let path = entry.path().context("archive path")?.to_path_buf();
        if path.is_absolute() || path.components().any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_))) {
            bail!("unsafe path in archive: {}", path.display());
        }
        let out = dest.join(&path);
        if !out.starts_with(dest) { bail!("unsafe path in archive"); }
        if entry.header().entry_type().is_dir() {
            fs::create_dir_all(&out)?;
            continue;
        }
        total = total.saturating_add(entry.size());
        if total > MAX_BYTES { bail!("archive expands beyond limit"); }
        if let Some(parent) = out.parent() { fs::create_dir_all(parent)?; }
        let mut f = fs::File::create(&out).with_context(|| format!("create {}", out.display()))?;
        std::io::copy(&mut entry, &mut f)?;
        if let Ok(mode) = entry.header().mode() {
            let _ = fs::set_permissions(&out, fs::Permissions::from_mode(mode & 0o777));
        }
    }
    Ok(())
}

fn validate_elf(path: &Path) -> Result<()> {
    let b = fs::read(path).with_context(|| format!("read {}", path.display()))?;
    if b.len() < 20 || &b[0..4] != b"\x7fELF" { bail!("update binary is not ELF"); }
    if b[4] != 1 { bail!("update binary is not ELF32"); }
    if b[5] != 2 { bail!("update binary is not big-endian"); }
    let machine = u16::from_be_bytes([b[18], b[19]]);
    if machine != 8 { bail!("update binary is not MIPS (machine {machine})"); }
    Ok(())
}

fn copy_dir(src: &Path, dst: &Path) -> Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        let to = dst.join(entry.file_name());
        if ty.is_dir() {
            copy_dir(&entry.path(), &to)?;
        } else if ty.is_file() {
            fs::copy(entry.path(), &to)?;
        }
    }
    Ok(())
}

fn replace_dir(install: &Path, staged: &Path) -> Result<()> {
    let target = install.join("static");
    let prev = install.join("static.prev");
    let new = install.join("static.new");
    if new.exists() { fs::remove_dir_all(&new).ok(); }
    copy_dir(staged, &new)?;
    if prev.exists() { fs::remove_dir_all(&prev).ok(); }
    if target.exists() { fs::rename(&target, &prev)?; }
    fs::rename(&new, &target)?;
    Ok(())
}

fn install_tree(cfg: &Config, staged: &Path) -> Result<()> {
    let install = &cfg.install_dir;
    fs::create_dir_all(install)?;
    validate_elf(&staged.join("dashify"))?;
    if !staged.join("static/index.html").is_file() { bail!("update has no static/index.html"); }
    if !install.join("start.sh").is_file() { bail!("{} has no start.sh; refusing self-update", install.display()); }

    let new_bin = install.join("dashify.new");
    let prev_bin = install.join("dashify.prev");
    fs::copy(staged.join("dashify"), &new_bin)?;
    fs::set_permissions(&new_bin, fs::Permissions::from_mode(0o755))?;

    replace_dir(install, &staged.join("static"))?;

    if staged.join("start.sh").is_file() {
        let new_start = install.join("start.sh.new");
        let prev_start = install.join("start.sh.prev");
        fs::copy(staged.join("start.sh"), &new_start)?;
        fs::set_permissions(&new_start, fs::Permissions::from_mode(0o755))?;
        if prev_start.exists() { fs::remove_file(&prev_start).ok(); }
        fs::rename(install.join("start.sh"), &prev_start)?;
        fs::rename(&new_start, install.join("start.sh"))?;
    }

    let current = install.join("dashify");
    if current.exists() {
        if prev_bin.exists() { fs::remove_file(&prev_bin).ok(); }
        fs::rename(&current, &prev_bin)?;
    }
    fs::rename(&new_bin, &current)?;
    Ok(())
}

pub async fn apply(cfg: &Config) -> Result<String> {
    let st = status(cfg).await;
    if !st.available { bail!(st.error.unwrap_or_else(|| "no newer release".into())); }
    let url = st.asset_url.context("release has no asset URL")?;
    let expected = if let Some(d) = st.digest {
        d
    } else if let Some(su) = st.sha256_url {
        let txt = client()?.get(su).send().await.context("download checksum")?.error_for_status().context("download checksum")?.text().await.context("read checksum")?;
        txt.split_whitespace().next().unwrap_or("").to_string()
    } else {
        bail!("release has no checksum");
    };
    let expected = expected.trim_start_matches("sha256:").to_ascii_lowercase();
    if expected.len() != 64 { bail!("invalid checksum in release"); }
    let bytes = client()?.get(&url).send().await
        .context("download update")?.error_for_status()
        .context("download update")?.bytes().await.context("read update")?;
    if bytes.len() as u64 > MAX_BYTES { bail!("update archive is too large"); }
    let actual = hex(&Sha256::digest(&bytes));
    if actual != expected { bail!("update checksum mismatch"); }
    let staged = cfg.data_dir.join("updates").join(format!("{}-{}", st.latest.as_deref().unwrap_or("update"), chrono::Utc::now().timestamp()));
    if staged.exists() { fs::remove_dir_all(&staged).ok(); }
    extract(&bytes, &staged)?;
    install_tree(cfg, &staged)?;
    let _ = fs::remove_dir_all(&staged);
    schedule_restart(cfg);
    Ok(st.latest.unwrap_or_default())
}

pub fn rollback(cfg: &Config) -> Result<()> {
    let install = &cfg.install_dir;
    let prev = install.join("dashify.prev");
    if !prev.is_file() { bail!("no previous binary to restore"); }
    let failed = install.join("dashify.failed");
    if failed.exists() { fs::remove_file(&failed).ok(); }
    fs::rename(install.join("dashify"), &failed)?;
    fs::rename(&prev, install.join("dashify"))?;
    let prev_static = install.join("static.prev");
    let current_static = install.join("static");
    if prev_static.is_dir() {
        let failed_static = install.join("static.failed");
        if failed_static.exists() { fs::remove_dir_all(&failed_static).ok(); }
        fs::rename(&current_static, &failed_static)?;
        fs::rename(&prev_static, &current_static)?;
    }
    let prev_start = install.join("start.sh.prev");
    if prev_start.is_file() {
        let failed_start = install.join("start.sh.failed");
        if failed_start.exists() { fs::remove_file(&failed_start).ok(); }
        fs::rename(install.join("start.sh"), &failed_start)?;
        fs::rename(&prev_start, install.join("start.sh"))?;
    }
    schedule_restart(cfg);
    Ok(())
}

fn schedule_restart(cfg: &Config) {
    let dir = cfg.install_dir.display().to_string();
    let script = format!("trap '' HUP; sleep 2; pid=$(cat '{dir}/dashify.pid' 2>/dev/null); [ -n \"$pid\" ] && kill \"$pid\" 2>/dev/null; i=0; while pidof dashify >/dev/null 2>&1 && [ $i -lt 15 ]; do sleep 1; i=$((i+1)); done; '{dir}/start.sh' >> '{dir}/dashify.log' 2>&1 &");
    let _ = std::process::Command::new("/bin/sh")
        .arg("-c")
        .arg(script)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn();
}

/// Check every six hours. Applying is opt-in through the `auto_update` setting.
pub async fn periodic(cfg: Config) {
    tokio::time::sleep(Duration::from_secs(300)).await;
    loop {
        let auto = db::open(&cfg.db_path).ok()
            .and_then(|c| db::get_setting(&c, "auto_update").ok().flatten())
            .map(|v| v == "true" || v == "1")
            .unwrap_or(false);
        let st = status(&cfg).await;
        if st.available {
            tracing::info!("update available: {} -> {:?}", st.current, st.latest);
            if auto {
                match apply(&cfg).await {
                    Ok(v) => { tracing::warn!("auto-update installed {v}; restarting"); return; }
                    Err(e) => tracing::warn!("auto-update failed: {e:#}"),
                }
            }
        } else if let Some(e) = &st.error {
            tracing::debug!("update check: {e}");
        }
        tokio::time::sleep(Duration::from_secs(6 * 3600)).await;
    }
}
