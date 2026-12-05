//! App-neutral extension contract shared by yravg apps (Solvarium, Clausarium).
//!
//! Rust twin of `js/runtime/core.js` (validateCore, error codes) and the app-neutral parts of
//! `js/package/manifest.js` (isKey, isSemver, semverCmp, pathError, size limits). Every rule here is
//! checked against the JS outputs in `cases/core-cases.json` (`cargo test`). Pure data and checks:
//! no files, no network, no clock; builds for wasm.
#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use serde_json::Value;
use std::cmp::Ordering;

/// Error codes an extension call can return (same order as `CORE_ERRORS`).
pub const CORE_ERRORS: [&str; 11] = [
    "SCOPE_DENIED",
    "ROLE_DENIED",
    "NOT_FOUND",
    "VALIDATION",
    "CONFLICT",
    "VIEWER",
    "READ_ONLY_PROJECT",
    "RATE_LIMITED",
    "TIMEOUT",
    "QUOTA_EXCEEDED",
    "INTERNAL",
];

pub const MAX_MANIFEST_BYTES: usize = 64 * 1024;
pub const MAX_COMPONENT_BYTES: usize = 2 * 1024 * 1024;
pub const MAX_FILE_BYTES: usize = 8 * 1024 * 1024;
pub const MAX_PACKAGE_BYTES: usize = 32 * 1024 * 1024;
pub const MAX_ENTRIES: usize = 2000;

const BAD_KEYS: [&str; 3] = ["__proto__", "constructor", "prototype"];

fn lower_alnum(c: char) -> bool {
    c.is_ascii_lowercase() || c.is_ascii_digit()
}

/// One segment of a key: `[a-z0-9][a-z0-9-]{0,39}`.
fn key_segment(s: &str) -> bool {
    let mut it = s.chars();
    match it.next() {
        Some(c) if lower_alnum(c) => {}
        _ => return false,
    }
    s.len() <= 40 && it.all(|c| lower_alnum(c) || c == '-')
}

/// Reverse-domain extension key, 2 to 4 segments, like `acme.lookahead`.
pub fn is_key(k: &str) -> bool {
    let parts: Vec<&str> = k.split('.').collect();
    (2..=4).contains(&parts.len()) && parts.iter().all(|p| key_segment(p))
}

/// App id: `[a-z][a-z0-9-]{0,39}`.
pub fn is_app_id(a: &str) -> bool {
    let mut it = a.chars();
    match it.next() {
        Some(c) if c.is_ascii_lowercase() => {}
        _ => return false,
    }
    a.len() <= 40 && it.all(|c| lower_alnum(c) || c == '-')
}

/// `0|[1-9]\d{0,4}`
fn semver_num(s: &str) -> bool {
    !s.is_empty() && s.len() <= 5 && s.bytes().all(|b| b.is_ascii_digit()) && (s == "0" || !s.starts_with('0'))
}

/// `MAJOR.MINOR.PATCH` with an optional `-pre` of 1 to 20 characters `[0-9A-Za-z.-]`.
pub fn is_semver(v: &str) -> bool {
    let (core, pre) = match v.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (v, None),
    };
    let nums: Vec<&str> = core.split('.').collect();
    if nums.len() != 3 || !nums.iter().all(|n| semver_num(n)) {
        return false;
    }
    match pre {
        None => true,
        Some(p) => {
            !p.is_empty() && p.len() <= 20 && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        }
    }
}

type SemverKey = (u64, u64, u64, u8, String);
fn semver_key(v: &str) -> SemverKey {
    let (core, pre) = match v.split_once('-') {
        Some((c, p)) => (c, Some(p)),
        None => (v, None),
    };
    let n: Vec<&str> = core.split('.').collect();
    let num = |s: &str| {
        if !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit()) {
            s.parse::<u64>().ok()
        } else {
            None
        }
    };
    let ok_pre = pre.is_none_or(|p| !p.is_empty());
    if let ([a, b, c], true) = (n.as_slice(), ok_pre) {
        if let (Some(a), Some(b), Some(c)) = (num(a), num(b), num(c)) {
            return (a, b, c, u8::from(pre.is_none()), pre.unwrap_or("").to_string());
        }
    }
    // JS falls back to [0, 0, 0, 0]: m[4] is undefined there, so the fallback counts as a release
    (0, 0, 0, 1, String::new())
}

/// a < b: Less. A pre-release sorts before its release; two pre-releases compare as text.
pub fn semver_cmp(a: &str, b: &str) -> Ordering {
    semver_key(a).cmp(&semver_key(b))
}

/// Package-relative path check. `None` = fine, else the same sentence as the JS `pathError`.
pub fn path_error(p: &str) -> Option<&'static str> {
    if p.is_empty() {
        return Some("path must be a non-empty string");
    }
    if p.encode_utf16().count() > 200 {
        return Some("path is over 200 characters");
    }
    if p.contains('\\') {
        return Some("path uses a backslash");
    }
    if has_scheme(p) {
        return Some("path has a drive or a scheme");
    }
    if p.starts_with('/') {
        return Some("path is absolute");
    }
    if p.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
        return Some("path has an empty, \".\" or \"..\" segment");
    }
    if p.chars().any(|c| (c as u32) < 0x20 || "<>|\"?*".contains(c)) {
        return Some("path has a character that is not allowed");
    }
    if p.split('/').any(|s| BAD_KEYS.contains(&s)) {
        return Some("path has a segment named __proto__, constructor or prototype");
    }
    None
}

/// `^[a-zA-Z][a-zA-Z0-9+.-]*:`
fn has_scheme(p: &str) -> bool {
    let mut it = p.chars();
    if !it.next().is_some_and(|c| c.is_ascii_alphabetic()) {
        return false;
    }
    for c in it {
        if c == ':' {
            return true;
        }
        if !(c.is_ascii_alphanumeric() || "+.-".contains(c)) {
            return false;
        }
    }
    false
}

/// The scopes a manifest asks for in one app: `appScopes[app]` when present, else `scopes`.
pub fn scopes_of<'a>(m: &'a Value, app: &str) -> Option<&'a Value> {
    m.get("appScopes").and_then(|a| a.get(app)).or_else(|| m.get("scopes"))
}

/// Result of the app-neutral manifest check.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checked {
    pub ok: bool,
    pub errors: Vec<String>,
}

/// Twin of JS `validateCore(manifest, { app, scopes })`: the checks every app runs before a host starts.
pub fn validate_core(m: &Value, app: &str, granted: &[&str]) -> Checked {
    // JS `typeof [] === 'object'`: an array passes the object test and simply has no fields.
    let empty = serde_json::Map::new();
    let obj = match m {
        Value::Object(o) => o,
        Value::Array(_) => &empty,
        _ => {
            return Checked {
                ok: false,
                errors: vec!["the manifest must be an object".into()],
            }
        }
    };
    let mut e: Vec<String> = Vec::new();
    let s = |k: &str| obj.get(k).and_then(Value::as_str);
    if !s("key").is_some_and(is_key) {
        e.push("key must be reverse-domain lower case, like acme.lookahead".into());
    }
    if !s("name").is_some_and(|n| !n.trim().is_empty()) {
        e.push("name is required".into());
    }
    if !s("version").is_some_and(is_semver) {
        e.push("version must be semver, like 1.2.0".into());
    }
    match obj.get("apps").and_then(Value::as_array) {
        Some(apps) if !apps.is_empty() && apps.iter().all(|a| a.as_str().is_some_and(is_app_id)) => {
            if !apps.iter().any(|a| a.as_str() == Some(app)) {
                e.push(format!("apps does not include \"{app}\""));
            }
        }
        _ => e.push("apps must list the apps it runs in".into()),
    }
    let as_obj = Value::Object(obj.clone());
    match scopes_of(&as_obj, app) {
        None | Some(Value::Null) => {}
        Some(Value::Array(asked)) => {
            for sc in asked {
                let text = match sc {
                    Value::String(t) => t.clone(),
                    other => other.to_string(),
                };
                if !granted.contains(&text.as_str()) {
                    e.push(format!("scope \"{text}\" is not one {app} grants"));
                }
            }
        }
        Some(_) => e.push("scopes must be a list".into()),
    }
    Checked {
        ok: e.is_empty(),
        errors: e,
    }
}
