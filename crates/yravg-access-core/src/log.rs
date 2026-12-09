//! The access log: one JSON line per request from outside the server machine and per admin action.
//! `{t, who, method, path, status, client}`; `access.log` rotates to `access.log.1` past 5 MB. The time stamp comes
//! from the app (this crate has no clock dependency): local `YYYY-MM-DD HH:MM:SS`, or UTC with a trailing `Z` when the
//! time zone cannot be read. A passcode never goes into a line: only ids, e-mails of failed logins, methods, paths.

use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;

pub const LOG_MAX: u64 = 5 * 1024 * 1024;
pub const LOG_DEFAULT_LIMIT: usize = 300;
pub const LOG_MAX_LIMIT: usize = 2000;

pub fn log_line(t: &str, who: &str, method: &str, path: &str, status: u16, client: &str) -> Value {
    json!({"t": t, "who": who, "method": method, "path": path, "status": status, "client": client})
}

/// Append one line (best effort: a full disk never blocks a request). Rotates first when over [`LOG_MAX`].
pub fn append(file: &Path, line: &Value) {
    if std::fs::metadata(file).map(|m| m.len() > LOG_MAX).unwrap_or(false) {
        let _ = std::fs::rename(file, file.with_extension("log.1"));
    }
    if let Ok(mut h) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
        let _ = writeln!(h, "{line}");
    }
}

/// `?limit=` as the panel sends it: default 300, clamped to 1..=2000 (also in JS `logLimit`, checked by cases).
pub fn log_limit(raw: Option<&str>) -> usize {
    raw.and_then(|l| l.trim().parse::<usize>().ok())
        .unwrap_or(LOG_DEFAULT_LIMIT)
        .clamp(1, LOG_MAX_LIMIT)
}

/// Newest first, at most `limit`, only `who` when given; lines that are not JSON are skipped.
pub fn read_lines(text: &str, limit: usize, who: Option<&str>) -> Vec<Value> {
    let who = who.map(str::trim).filter(|s| !s.is_empty());
    text.lines()
        .rev()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|v| who.is_none_or(|f| v.get("who").and_then(Value::as_str) == Some(f)))
        .take(limit)
        .collect()
}

pub fn read_file(file: &Path, limit: usize, who: Option<&str>) -> Vec<Value> {
    read_lines(&std::fs::read_to_string(file).unwrap_or_default(), limit, who)
}
