//! The access file: load, and the person operations add | set | reset | disable | enable | remove.
//!
//! Layout (Clausarium's `share.json`, unchanged so an existing file moves over as is):
//! `{enabled, secret, owner, guest?, users:[...]}`. Missing file, bad JSON, `enabled: false`, or no secret / owner =
//! sign-in is off. Writes go to `<file>.tmp` (mode 0600 on Unix) and are renamed over the file.

use crate::crypto::{hash_passcode, new_passcode, new_secret, Crypto};
use crate::model::{parse_user, valid_email, valid_user_id, Access, User};
use crate::policy::Policy;
use serde_json::{json, Value};
use std::path::Path;

/// A loaded, switched-on access file.
#[derive(Clone, Debug)]
pub struct Setup {
    pub secret: String,
    /// Hash of the owner passcode.
    pub owner: String,
    /// Hash of the view-only guest passcode, when there is one.
    pub guest: Option<String>,
    pub users: Vec<User>,
}

/// Parse an access file's JSON; `None` = sign-in is off.
pub fn setup_from(v: &Value) -> Option<Setup> {
    if v.get("enabled").and_then(Value::as_bool) == Some(false) {
        return None;
    }
    let s = |k: &str| {
        v.get(k)
            .and_then(Value::as_str)
            .filter(|x| !x.is_empty())
            .map(str::to_string)
    };
    let users = v
        .get("users")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(parse_user).collect())
        .unwrap_or_default();
    Some(Setup {
        secret: s("secret")?,
        owner: s("owner")?,
        guest: s("guest"),
        users,
    })
}

pub fn load_from(file: &Path) -> Option<Setup> {
    let text = std::fs::read_to_string(file).ok()?;
    setup_from(&serde_json::from_str(&text).ok()?)
}

/// What an add or set changes. `None` / empty = leave as is (an add needs e-mails and access).
#[derive(Clone, Debug, Default)]
pub struct UserEdit {
    pub name: Option<String>,
    pub emails: Vec<String>,
    pub access: Option<Access>,
    pub projects: Option<Vec<String>>,
    pub ai_providers: Option<Vec<String>>,
    pub ai_models: Option<Vec<String>>,
    pub hidden: Option<Vec<String>>,
}

/// The commands [`user_op`] knows.
pub const USER_COMMANDS: [&str; 6] = ["add", "set", "reset", "disable", "enable", "remove"];

fn active_admins(users: &[Value]) -> usize {
    users
        .iter()
        .filter(|u| {
            u.get("access").and_then(Value::as_str) == Some("admin")
                && u.get("disabled").and_then(Value::as_bool) != Some(true)
        })
        .count()
}

fn clean(list: Option<Vec<String>>, lower: bool) -> Option<Vec<String>> {
    list.map(|p| {
        p.iter()
            .map(|x| {
                if lower {
                    x.trim().to_ascii_lowercase()
                } else {
                    x.trim().to_string()
                }
            })
            .filter(|x| !x.is_empty())
            .collect()
    })
}

/// Normalise and check e-mails (also in JS `normEmails`, checked by cases).
pub fn norm_emails(emails: &[String]) -> Result<Vec<String>, String> {
    let out: Vec<String> = emails
        .iter()
        .map(|e| e.trim().to_ascii_lowercase())
        .filter(|e| !e.is_empty())
        .collect();
    if out.iter().any(|e| !valid_email(e)) {
        return Err("every e-mail needs an @".into());
    }
    Ok(out)
}

/// One person operation on the access file's JSON. Returns the new passcode for add and reset (shown once, only the
/// hash and the optional sealed copy are stored). Refuses: a bad id, an e-mail another person has, an add without
/// e-mail or access, an unknown command, and any change that would leave no active admin when there was one.
pub fn user_op_value(
    v: &mut Value,
    c: &dyn Crypto,
    policy: &dyn Policy,
    cmd: &str,
    id: &str,
    edit: UserEdit,
) -> Result<Option<String>, String> {
    let secret = v
        .get("secret")
        .and_then(Value::as_str)
        .ok_or("access file has no secret")?
        .to_string();
    if !v.get("users").is_some_and(Value::is_array) {
        v["users"] = json!([]);
    }
    let id = id.trim().to_ascii_lowercase();
    if !valid_user_id(&id) {
        return Err(format!("bad id {id:?}: use a-z, 0-9 and -, up to 32"));
    }
    let emails = norm_emails(&edit.emails)?;
    let projects = clean(edit.projects, true);
    let ai_providers = clean(edit.ai_providers, false);
    let ai_models = clean(edit.ai_models, false);
    let hidden = edit.hidden.map(|h| policy.clean_hidden(&h)).transpose()?;
    let users = v["users"].as_array_mut().ok_or("users is not a list")?;
    let admins_before = active_admins(users);
    let pos = users
        .iter()
        .position(|u| u.get("id").and_then(Value::as_str) == Some(id.as_str()));
    for e in &emails {
        if users.iter().any(|u| {
            u.get("id").and_then(Value::as_str) != Some(id.as_str())
                && u.get("emails")
                    .and_then(Value::as_array)
                    .is_some_and(|a| a.iter().any(|x| x.as_str() == Some(e.as_str())))
        }) {
            return Err(format!("{e} already belongs to another person"));
        }
    }
    let aad = format!("u-{id}");
    let mut shown = None;
    match cmd {
        "add" => {
            if pos.is_some() {
                return Err(format!("{id} exists: change or reset that person instead"));
            }
            if emails.is_empty() {
                return Err("add needs at least one e-mail".into());
            }
            let access = edit.access.ok_or("add needs an access level: admin, top or member")?;
            let pass = new_passcode(c).ok_or("no random source")?;
            let hash = hash_passcode(c, &secret, &pass);
            if hash.is_empty() {
                return Err("the passcode hash failed".into());
            }
            users.push(json!({
                "id": id, "name": edit.name.unwrap_or_default(), "emails": emails, "access": access.as_str(),
                "projects": projects.unwrap_or_else(|| vec!["*".into()]), "hash": hash,
                "passcode_enc": c.seal_passcode(&secret, &aad, &pass),
                "disabled": false,
                "ai_providers": ai_providers.unwrap_or_default(),
                "ai_models": ai_models.unwrap_or_default(),
                "hidden": hidden.unwrap_or_default(),
            }));
            shown = Some(pass);
        }
        "set" | "reset" | "disable" | "enable" | "remove" => {
            let i = pos.ok_or(format!("no person with id {id}"))?;
            if cmd == "remove" {
                users.remove(i);
            } else {
                let u = users.get_mut(i).ok_or(format!("no person with id {id}"))?;
                match cmd {
                    "disable" | "enable" => u["disabled"] = json!(cmd == "disable"),
                    "reset" => {
                        let pass = new_passcode(c).ok_or("no random source")?;
                        let hash = hash_passcode(c, &secret, &pass);
                        if hash.is_empty() {
                            return Err("the passcode hash failed".into());
                        }
                        u["hash"] = json!(hash);
                        u["passcode_enc"] = json!(c.seal_passcode(&secret, &aad, &pass));
                        shown = Some(pass);
                    }
                    _ => {
                        if let Some(n) = edit.name {
                            u["name"] = json!(n);
                        }
                        if !emails.is_empty() {
                            u["emails"] = json!(emails);
                        }
                        if let Some(a) = edit.access {
                            u["access"] = json!(a.as_str());
                        }
                        if let Some(p) = projects {
                            u["projects"] = json!(p);
                        }
                        if let Some(ap) = ai_providers {
                            u["ai_providers"] = json!(ap);
                        }
                        if let Some(am) = ai_models {
                            u["ai_models"] = json!(am);
                        }
                        if let Some(h) = hidden {
                            u["hidden"] = json!(h);
                        }
                    }
                }
            }
        }
        other => {
            return Err(format!(
                "unknown user command {other:?}: add, set, reset, disable, enable, remove, list"
            ))
        }
    }
    if admins_before > 0 && active_admins(users) == 0 {
        return Err("refused: that would leave no active admin".into());
    }
    Ok(shown)
}

/// [`user_op_value`] on the access file, written atomically. Nothing is written when the operation is refused.
pub fn user_op(
    file: &Path,
    c: &dyn Crypto,
    policy: &dyn Policy,
    cmd: &str,
    id: &str,
    edit: UserEdit,
) -> Result<Option<String>, String> {
    let text = std::fs::read_to_string(file).map_err(|_| "sign-in is off: create the access file first".to_string())?;
    let mut v: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let shown = user_op_value(&mut v, c, policy, cmd, id, edit)?;
    write_access_file(file, &v)?;
    Ok(shown)
}

/// People in the access file (no hashes leave this crate through `model::user_json`).
pub fn list_users(file: &Path) -> Vec<User> {
    load_from(file).map(|s| s.users).unwrap_or_default()
}

/// Write the access file: temp file with mode 0600, then rename.
pub fn write_access_file(file: &Path, v: &Value) -> Result<(), String> {
    let tmp = file.with_extension("json.tmp");
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string_pretty(v).map_err(|e| e.to_string())?;
    write_private(&tmp, body.as_bytes())?;
    std::fs::rename(&tmp, file).map_err(|e| e.to_string())
}

#[cfg(unix)]
fn write_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(path)
        .map_err(|e| e.to_string())?;
    f.write_all(bytes).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn write_private(path: &Path, bytes: &[u8]) -> Result<(), String> {
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

/// A new access file: fresh secret, owner and guest passcodes (returned once to print), no people yet.
pub fn new_access_file(c: &dyn Crypto) -> Option<(Value, String, String)> {
    let secret = new_secret(c)?;
    let owner = new_passcode(c)?;
    let guest = new_passcode(c)?;
    let v = json!({
        "enabled": true, "secret": secret, "owner": hash_passcode(c, &secret, &owner),
        "guest": hash_passcode(c, &secret, &guest), "users": [],
    });
    Some((v, owner, guest))
}
