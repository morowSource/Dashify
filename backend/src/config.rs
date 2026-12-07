use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: String,
    pub https_bind: String,
    pub singbox_bind: String,
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub static_dir: PathBuf,
    pub install_dir: PathBuf,
    pub singbox_conf_dir: PathBuf,
    pub singbox_bin: PathBuf,
    pub vpn_script: PathBuf,
    pub singbox_log: PathBuf,
    pub admin_password: Option<String>,
    pub singbox_restart: bool,
    pub update_repo: String,
}

impl Config {
    pub fn from_env() -> Self {
        let data_dir = std::env::var("DASHIFY_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("/var/apps/dashify"));
        let db_path = std::env::var("DASHIFY_DB")
            .map(PathBuf::from)
            .unwrap_or_else(|_| data_dir.join("dashify.db"));
        let static_dir = std::env::var("DASHIFY_STATIC")
            .map(PathBuf::from)
            .unwrap_or_else(|_| data_dir.join("static"));
        let singbox_conf_dir = std::env::var("SINGBOX_CONF_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("/var/apps/sing-box/conf"));
        let singbox_bin = std::env::var("SINGBOX_BIN").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/var/apps/sing-box/sing-box"));
        let vpn_script = std::env::var("VPN_SCRIPT").map(PathBuf::from).unwrap_or_else(|_| {
            let candidates = [
                "/var/apps/sing-box/vpn.sh",
                "/var/apps/sing-box/vpn",
                "/usr/sbin/vpn",
                "/usr/bin/vpn",
                "/sbin/vpn",
                "/bin/vpn",
            ];
            candidates.iter().map(PathBuf::from).find(|p| p.exists())
                .unwrap_or_else(|| PathBuf::from("/var/apps/sing-box/vpn.sh"))
        });
        let singbox_log = std::env::var("SINGBOX_LOG").map(PathBuf::from).unwrap_or_else(|_| PathBuf::from("/tmp/sb.log"));
        let bind = std::env::var("DASHIFY_BIND").unwrap_or_else(|_| "0.0.0.0:8080".into());
        let https_bind = std::env::var("DASHIFY_HTTPS_BIND").unwrap_or_else(|_| "0.0.0.0:8443".into());
        let install_dir = std::env::var("DASHIFY_INSTALL_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| {
                std::env::current_exe().ok()
                    .and_then(|p| p.parent().map(|x| x.to_path_buf()))
                    .unwrap_or_else(|| PathBuf::from("/var/apps/dashify"))
            });
        let singbox_bind = std::env::var("DASHIFY_SINGBOX_BIND").unwrap_or_else(|_| "0.0.0.0:1626".into());
        let admin_password = std::env::var("DASHIFY_ADMIN_PASSWORD").ok().filter(|s| !s.is_empty());
        let singbox_restart = std::env::var("DASHIFY_SINGBOX_RESTART")
            .map(|v| v != "0" && v != "false")
            .unwrap_or(true);
        let update_repo = std::env::var("DASHIFY_UPDATE_REPO").unwrap_or_else(|_| "morowSource/Dashify".into());
        Self { bind, https_bind, singbox_bind, data_dir, db_path, static_dir, install_dir, singbox_conf_dir, singbox_bin, vpn_script, singbox_log, admin_password, singbox_restart, update_repo }
    }

    pub fn ensure_dirs(&self) -> anyhow::Result<()> {
        std::fs::create_dir_all(&self.data_dir)?;
        if let Some(parent) = self.db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::create_dir_all(&self.static_dir)?;
        Ok(())
    }
}
