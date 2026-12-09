//! Request gate rules: is the request local, what a guest may do, which routes are admin-only, project scope.
//! Headers come in as lowercase `(name, value)` pairs so any HTTP framework can call these.

use crate::model::Who;
use serde_json::{json, Value};
use std::net::IpAddr;

/// Headers that mean the request came through a tunnel (Funnel, Cloudflare, a proxy): never local.
pub const TUNNEL_HEADERS: [&str; 4] = ["tailscale-funnel-request", "cf-connecting-ip", "cf-ray", "x-real-ip"];
/// Proxy-hop headers: never local.
pub const HOP_HEADERS: [&str; 6] = [
    "x-forwarded-for",
    "x-forwarded-host",
    "x-forwarded-proto",
    "x-forwarded-port",
    "forwarded",
    "via",
];

fn header<'a>(headers: &'a [(String, String)], name: &str) -> impl Iterator<Item = &'a str> {
    let name = name.to_ascii_lowercase();
    headers
        .iter()
        .filter(move |(k, _)| k.eq_ignore_ascii_case(&name))
        .map(|(_, v)| v.as_str())
}

fn loopback(s: &str) -> bool {
    let s = s.trim().trim_start_matches("::ffff:");
    s.parse::<IpAddr>().map(|ip| ip.is_loopback()).unwrap_or(false)
}

/// `localhost`, `127.0.0.1`, `[::1]`, with or without a port.
pub fn loopback_host(host: &str) -> bool {
    let h = host.trim().to_ascii_lowercase();
    let name = if let Some(rest) = h.strip_prefix('[') {
        rest.split(']').next().unwrap_or_default().to_string()
    } else {
        h.rsplit_once(':')
            .map(|(n, port)| {
                if port.chars().all(|c| c.is_ascii_digit()) {
                    n
                } else {
                    h.as_str()
                }
            })
            .unwrap_or(h.as_str())
            .to_string()
    };
    name == "localhost" || loopback(&name)
}

/// True only for a request made directly on the server machine (fail closed): a loopback peer, no tunnel or
/// proxy-hop header, and a Host that names loopback. No peer address is not local.
pub fn is_local(peer: Option<IpAddr>, headers: &[(String, String)]) -> bool {
    let Some(p) = peer else { return false };
    if !(p.is_loopback() || loopback(&p.to_string())) {
        return false;
    }
    if TUNNEL_HEADERS
        .iter()
        .chain(HOP_HEADERS.iter())
        .any(|h| header(headers, h).next().is_some())
    {
        return false;
    }
    match header(headers, "host").next() {
        None => true,
        Some(h) => loopback_host(h),
    }
}

/// The request came over HTTPS somewhere on its way: the cookie gets `Secure`.
pub fn is_https(headers: &[(String, String)]) -> bool {
    header(headers, "tailscale-funnel-request").next().is_some()
        || header(headers, "x-forwarded-proto")
            .flat_map(|v| v.split(','))
            .any(|p| p.trim().eq_ignore_ascii_case("https"))
        || header(headers, "forwarded").any(|v| v.to_ascii_lowercase().contains("proto=https"))
}

/// Login-limit key: the last forwarded hop (added by the app's own proxy), else the peer.
pub fn client_key(peer: Option<IpAddr>, headers: &[(String, String)]) -> String {
    header(headers, "x-forwarded-for")
        .flat_map(|v| v.split(','))
        .last()
        .map(|s| s.trim().to_string())
        .or_else(|| peer.map(|p| p.to_string()))
        .unwrap_or_default()
}

/// `path` is `p` or below it.
pub fn under(path: &str, p: &str) -> bool {
    path == p || path.strip_prefix(p).is_some_and(|r| r.starts_with('/'))
}

/// What the view-only guest passcode may do. Clausarium: GET/HEAD on a list of read prefixes, plus POST of a
/// feedback note (anyone using the app can send feedback, nobody but the inbox readers can read it).
#[derive(Clone, Debug, Default)]
pub struct GuestRules {
    pub get_prefixes: Vec<String>,
    pub post_exact: Vec<String>,
}

pub fn guest_allows(rules: &GuestRules, method: &str, path: &str) -> bool {
    let m = method.to_ascii_uppercase();
    if m == "POST" && rules.post_exact.iter().any(|p| p == path) {
        return true;
    }
    (m == "GET" || m == "HEAD") && rules.get_prefixes.iter().any(|p| under(path, p))
}

/// Routes top and member people may not use at all.
#[derive(Clone, Debug, Default)]
pub struct AdminRules {
    /// Any method under these prefixes is admin-only (always include the People & Access API prefix).
    pub prefixes: Vec<String>,
    /// Exact paths exempt from `prefixes` (Clausarium: its file upload).
    pub exempt: Vec<String>,
    /// Prefixes where everything but GET is admin-only (Clausarium: settings).
    pub write_prefixes: Vec<String>,
}

pub fn admin_only(rules: &AdminRules, method: &str, path: &str) -> bool {
    if rules.exempt.iter().any(|p| p == path) {
        return false;
    }
    rules.prefixes.iter().any(|p| under(path, p))
        || (!method.eq_ignore_ascii_case("GET") && rules.write_prefixes.iter().any(|p| under(path, p)))
}

/// The first named project this person may not see, if any.
pub fn first_denied_project<'a>(who: &Who, named: &'a [String]) -> Option<&'a str> {
    match who {
        Who::User(u) => named.iter().find(|p| !u.sees_project(p)).map(String::as_str),
        _ => None,
    }
}

/// A gate refusal body: `{detail, <login_flag>: status == 401}` (Clausarium's flag is `share_login`).
pub fn deny_body(status: u16, detail: &str, login_flag: &str) -> Value {
    let mut v = json!({"detail": detail});
    v[login_flag] = json!(status == 401);
    v
}

/// Standard refusal texts (the app may put its own name in them).
pub fn text_sign_in(app: &str) -> String {
    format!("Sign in to {app}.")
}
pub const TEXT_GUEST: &str = "View-only access: this needs the owner's passcode.";
pub fn text_admin_only(app: &str) -> String {
    format!("Only the admin can use this part of {app}.")
}
pub fn text_project(p: &str) -> String {
    format!("Your access does not include project {p}. Ask the admin.")
}

/// Security headers on every answer; HSTS only over HTTPS.
pub fn security_headers(https: bool) -> Vec<(&'static str, &'static str)> {
    let mut h = vec![
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "same-origin"),
        ("x-frame-options", "SAMEORIGIN"),
        (
            "content-security-policy",
            "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'",
        ),
    ];
    if https {
        h.push(("strict-transport-security", "max-age=31536000"));
    }
    h
}
