use std::fs;
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use anyhow::{Context, Result};
use axum::Router;
use rustls::pki_types::CertificateDer;
use sha2::{Digest, Sha256};
use tokio::net::TcpListener;
use tokio_rustls::TlsAcceptor;

pub struct Material {
    pub acceptor: TlsAcceptor,
    pub fingerprint: String,
    pub cert_path: PathBuf,
}

#[allow(deprecated)]
pub fn init() {
    let _ = rustls::crypto::ring::default_provider().install_default();
}

fn write_private(path: &Path, data: &[u8]) -> Result<()> {
    let mut f = fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .mode(0o600)
        .open(path)
        .with_context(|| format!("open {}", path.display()))?;
    f.write_all(data)?;
    f.sync_all().ok();
    Ok(())
}

fn generate(cert_path: &Path, key_path: &Path) -> Result<()> {
    let mut names = vec![
        "dashify.local".to_string(),
        "localhost".to_string(),
        "192.168.0.1".to_string(),
    ];
    if let Ok(extra) = std::env::var("DASHIFY_TLS_NAMES") {
        for n in extra.split(',') {
            let n = n.trim();
            if !n.is_empty() && !names.iter().any(|x| x == n) {
                names.push(n.to_string());
            }
        }
    }
    let mut params = rcgen::CertificateParams::new(names)?;
    params.not_before = rcgen::date_time_ymd(2024, 1, 1);
    params.not_after = rcgen::date_time_ymd(2036, 1, 1);
    params.distinguished_name.push(rcgen::DnType::CommonName, "Dashify router panel");
    let key = rcgen::KeyPair::generate()?;
    let cert = params.self_signed(&key)?;
    write_private(cert_path, cert.pem().as_bytes())?;
    write_private(key_path, key.serialize_pem().as_bytes())?;
    tracing::info!("generated self-signed TLS certificate at {}", cert_path.display());
    Ok(())
}

fn fingerprint(cert: &CertificateDer<'_>) -> String {
    let digest = Sha256::digest(cert.as_ref());
    digest.iter().map(|b| format!("{b:02X}")).collect::<Vec<_>>().join(":")
}

pub fn load_or_create(data_dir: &Path) -> Result<Material> {
    init();
    let dir = data_dir.join("tls");
    fs::create_dir_all(&dir)?;
    let cert_path = dir.join("cert.pem");
    let key_path = dir.join("key.pem");
    if !cert_path.exists() || !key_path.exists() {
        generate(&cert_path, &key_path)?;
    }
    let cert_pem = fs::read(&cert_path).with_context(|| format!("read {}", cert_path.display()))?;
    let key_pem = fs::read(&key_path).with_context(|| format!("read {}", key_path.display()))?;
    let certs = rustls_pemfile::certs(&mut cert_pem.as_slice())
        .collect::<std::result::Result<Vec<_>, _>>()
        .context("parse certificate")?;
    let Some(first) = certs.first() else { anyhow::bail!("no certificate in {}", cert_path.display()) };
    let fingerprint = fingerprint(first);
    let key = rustls_pemfile::private_key(&mut key_pem.as_slice())
        .context("parse private key")?
        .context("no private key")?;
    let mut config = rustls::ServerConfig::builder()
        .with_no_client_auth()
        .with_single_cert(certs, key)
        .context("build TLS server config")?;
    config.alpn_protocols = vec![b"h2".to_vec(), b"http/1.1".to_vec()];
    config.session_storage = rustls::server::ServerSessionMemoryCache::new(256);
    let acceptor = TlsAcceptor::from(Arc::new(config));
    Ok(Material { acceptor, fingerprint, cert_path })
}

pub async fn serve(listener: TcpListener, app: Router, acceptor: TlsAcceptor) {
    loop {
        match listener.accept().await {
            Ok((stream, _peer)) => {
                let acceptor = acceptor.clone();
                let app = app.clone();
                tokio::spawn(async move {
                    let tls = match acceptor.accept(stream).await {
                        Ok(t) => t,
                        Err(e) => {
                            tracing::debug!("tls handshake: {e}");
                            return;
                        }
                    };
                    let io = hyper_util::rt::TokioIo::new(tls);
                    let service = hyper_util::service::TowerToHyperService::new(app);
                    let builder = hyper_util::server::conn::auto::Builder::new(hyper_util::rt::TokioExecutor::new());
                    if let Err(e) = builder.serve_connection(io, service).await {
                        tracing::debug!("https connection: {e}");
                    }
                });
            }
            Err(e) => tracing::warn!("https accept: {e}"),
        }
    }
}
