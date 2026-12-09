//! Signing in and session cookies. Owner and guest use the shared passcodes; people use e-mail + their own passcode.

use crate::crypto::{ct_eq, hex, mac, passcode_matches, unhex, Crypto};
use crate::model::{User, Who};
use crate::store::Setup;
use std::collections::HashMap;
use std::time::{Duration, Instant};

/// Session length: 30 days.
pub const SESSION_SECS: u64 = 30 * 24 * 3600;
/// Wrong passcodes allowed per client and per e-mail inside [`FAIL_WINDOW`].
pub const MAX_FAILS: u32 = 10;
pub const FAIL_WINDOW: Duration = Duration::from_secs(600);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Owner,
    Guest,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::Owner => "owner",
            Role::Guest => "guest",
        }
    }
}

/// Owner first, then guest: a passcode equal to both opens as owner.
pub fn check_passcode(c: &dyn Crypto, setup: &Setup, passcode: &str) -> Option<Role> {
    if passcode_matches(c, &setup.secret, passcode, &setup.owner) {
        return Some(Role::Owner);
    }
    match &setup.guest {
        Some(g) if passcode_matches(c, &setup.secret, passcode, g) => Some(Role::Guest),
        _ => None,
    }
}

/// The person an e-mail + passcode opens. Disabled people never sign in.
pub fn check_login(c: &dyn Crypto, setup: &Setup, email: &str, passcode: &str) -> Option<User> {
    let u = setup.users.iter().find(|u| u.has_email(email))?;
    (!u.disabled && passcode_matches(c, &setup.secret, passcode, &u.hash)).then(|| u.clone())
}

fn role_hash(setup: &Setup, role: Role) -> Option<&str> {
    match role {
        Role::Owner => Some(&setup.owner),
        Role::Guest => setup.guest.as_deref(),
    }
}

/// `owner|guest.<expiry>.<mac>`; changing that role's passcode signs everyone with it out.
pub fn make_role_cookie(c: &dyn Crypto, setup: &Setup, role: Role, expiry: u64) -> Option<String> {
    let msg = format!("sess:{}.{expiry}.{}", role.as_str(), role_hash(setup, role)?);
    Some(format!(
        "{}.{expiry}.{}",
        role.as_str(),
        hex(&mac(c, &setup.secret, &msg)?)
    ))
}

/// `u-<id>.<expiry>.<mac>`; resetting or disabling the person signs only them out.
pub fn make_user_cookie(c: &dyn Crypto, setup: &Setup, user: &User, expiry: u64) -> Option<String> {
    let msg = format!("sess:u-{}.{expiry}.{}", user.id, user.hash);
    Some(format!("u-{}.{expiry}.{}", user.id, hex(&mac(c, &setup.secret, &msg)?)))
}

fn verify_mac(c: &dyn Crypto, secret: &str, msg: &str, sig: &[u8]) -> bool {
    mac(c, secret, msg).is_some_and(|m| ct_eq(&m, sig))
}

/// Owner, guest or person behind a cookie value; `None` when unsigned, expired, tampered, reset or disabled.
pub fn verify_session(c: &dyn Crypto, setup: &Setup, value: &str, at: u64) -> Option<Who> {
    let (head, rest) = value.split_once('.')?;
    let (exp, sig) = rest.split_once('.')?;
    let expiry: u64 = exp.parse().ok()?;
    let sig = unhex(sig)?;
    if expiry <= at {
        return None;
    }
    if let Some(id) = head.strip_prefix("u-") {
        let u = setup.users.iter().find(|u| u.id == id && !u.disabled)?;
        let msg = format!("sess:u-{}.{expiry}.{}", u.id, u.hash);
        return verify_mac(c, &setup.secret, &msg, &sig).then(|| Who::User(u.clone()));
    }
    let role = match head {
        "owner" => Role::Owner,
        "guest" => Role::Guest,
        _ => return None,
    };
    let msg = format!("sess:{}.{expiry}.{}", role.as_str(), role_hash(setup, role)?);
    verify_mac(c, &setup.secret, &msg, &sig).then_some(match role {
        Role::Owner => Who::Owner,
        Role::Guest => Who::Guest,
    })
}

/// `Set-Cookie` value: HttpOnly, SameSite=Lax, Secure when the request came over HTTPS.
pub fn set_cookie_header(name: &str, value: &str, max_age: u64, secure: bool) -> String {
    let secure = if secure { "; Secure" } else { "" };
    format!("{name}={value}; Path=/; Max-Age={max_age}; HttpOnly; SameSite=Lax{secure}")
}

/// The value of cookie `name` from one or more `Cookie` header values.
pub fn cookie_value<'a>(headers: impl IntoIterator<Item = &'a str>, name: &str) -> Option<String> {
    headers
        .into_iter()
        .flat_map(|h| h.split(';'))
        .filter_map(|kv| kv.trim().split_once('='))
        .find(|(k, _)| *k == name)
        .map(|(_, v)| v.to_string())
}

/// Login limit: [`MAX_FAILS`] wrong passcodes per key inside [`FAIL_WINDOW`] (keys: client, `email:<e-mail>`).
/// In memory only: a restart clears it (same as Clausarium).
#[derive(Debug, Default)]
pub struct FailLimiter {
    map: HashMap<String, (u32, Instant)>,
}

impl FailLimiter {
    pub fn too_many(&mut self, key: &str) -> bool {
        self.map.retain(|_, (_, t)| t.elapsed() < FAIL_WINDOW);
        self.map.get(key).is_some_and(|(n, _)| *n >= MAX_FAILS)
    }
    pub fn record_fail(&mut self, key: &str) {
        let e = self.map.entry(key.to_string()).or_insert((0, Instant::now()));
        e.0 += 1;
    }
}
