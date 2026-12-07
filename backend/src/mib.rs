use anyhow::{anyhow, Result};
use std::process::Command;

fn bin() -> &'static str {
    if std::path::Path::new("/bin/mib").exists() { "/bin/mib" } else { "mib" }
}

pub fn get_many(names: &[&str]) -> Vec<(String, String)> {
    fn parse(text: &str) -> Vec<(String, String)> {
        let mut v = Vec::new();
        for line in text.lines() {
            let line = line.trim();
            if let Some((k, val)) = line.split_once('=') {
                let k = k.trim();
                if !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    v.push((k.to_string(), val.trim().to_string()));
                }
            }
        }
        v
    }
    let out = match Command::new(bin()).args(["get"]).args(names).output() {
        Ok(o) => o,
        Err(_) => return Vec::new(),
    };
    let mut v = parse(&String::from_utf8_lossy(&out.stdout));
    if v.is_empty() {
        for n in names {
            if let Ok(o) = Command::new(bin()).args(["get", n]).output() {
                v.extend(parse(&String::from_utf8_lossy(&o.stdout)));
            }
        }
    }
    v
}

pub fn set_many(pairs: &[(&str, &str)]) -> Result<()> {
    for (k, v) in pairs {
        let out = Command::new(bin()).args(["set", k, v]).output()?;
        if !out.status.success() {
            return Err(anyhow!("mib set {}: {}{}", k, String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)));
        }
    }
    let out = Command::new(bin()).args(["commit", "cs"]).output()?;
    if !out.status.success() {
        return Err(anyhow!("mib commit: {}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)));
    }
    Ok(())
}
