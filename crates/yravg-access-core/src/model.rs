//! People, access levels and who a request comes from.

use serde_json::{json, Value};

/// A person's access level.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Access {
    /// Everything, every project, the People & Access screen.
    Admin,
    /// Every feature, every project; AI on the providers the admin ticks (default: local only).
    Top,
    /// Every feature on the ticked projects; AI on the providers the admin ticks (default: local only).
    Member,
}

impl Access {
    pub fn parse(s: &str) -> Option<Access> {
        match s.trim() {
            "admin" => Some(Access::Admin),
            "top" => Some(Access::Top),
            "member" => Some(Access::Member),
            _ => None,
        }
    }
    pub fn as_str(self) -> &'static str {
        match self {
            Access::Admin => "admin",
            Access::Top => "top",
            Access::Member => "member",
        }
    }
}

/// Only `[a-z0-9-]`, 1..=32: person ids go into the session cookie unescaped.
pub fn valid_user_id(id: &str) -> bool {
    (1..=32).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// One e-mail: trimmed, lowercased, has an `@`, at most 254 bytes.
pub fn valid_email(e: &str) -> bool {
    e.contains('@') && e.len() <= 254 && !e.chars().any(char::is_whitespace)
}

/// A person who can sign in.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct User {
    pub id: String,
    pub name: String,
    pub emails: Vec<String>,
    pub hash: String,
    pub access: Access,
    /// Project ids a member sees; `*` = every project. Admin and top always see every project.
    pub projects: Vec<String>,
    pub disabled: bool,
    /// AI providers for non-admin people; empty = the policy's local provider only.
    pub ai_providers: Vec<String>,
    /// AI models for non-admin people; empty = any model on their providers.
    pub ai_models: Vec<String>,
    /// Sealed admin copy of the passcode (see `Crypto::seal_passcode`).
    pub passcode_enc: Option<String>,
    /// Parts hidden from this person: `part` or `part@project`. Admin is never restricted.
    pub hidden: Vec<String>,
}

impl User {
    /// Admin and top see every project; a member sees `*` or the ids listed (case ignored).
    pub fn sees_project(&self, id: &str) -> bool {
        sees_project(self.access, &self.projects, id)
    }
    pub fn has_email(&self, email: &str) -> bool {
        let e = email.trim();
        !e.is_empty() && self.emails.iter().any(|x| x.eq_ignore_ascii_case(e))
    }
    /// Admin = `*`; non-admin with no providers = the local provider only.
    pub fn effective_ai_providers(&self, local_ai: &str) -> Vec<String> {
        if self.access == Access::Admin {
            return vec!["*".into()];
        }
        if self.ai_providers.is_empty() {
            vec![local_ai.to_string()]
        } else {
            self.ai_providers.clone()
        }
    }
    pub fn allows_ai_provider(&self, pid: &str, local_ai: &str) -> bool {
        if self.access == Access::Admin {
            return true;
        }
        let p = pid.trim();
        !p.is_empty()
            && self
                .effective_ai_providers(local_ai)
                .iter()
                .any(|x| x == "*" || x.eq_ignore_ascii_case(p))
    }
    pub fn allows_ai_model(&self, model: &str) -> bool {
        if self.access == Access::Admin || self.ai_models.is_empty() {
            return true;
        }
        let m = model.trim();
        !m.is_empty() && self.ai_models.iter().any(|x| x == "*" || x.eq_ignore_ascii_case(m))
    }
    pub fn is_local_ai_only(&self, local_ai: &str) -> bool {
        self.access != Access::Admin
            && self
                .effective_ai_providers(local_ai)
                .iter()
                .all(|p| p.eq_ignore_ascii_case(local_ai))
    }
    /// Hidden parts that apply to a request about these projects (`part`, or `part@p` when `p` is named).
    pub fn hidden_for(&self, projects: &[String]) -> Vec<String> {
        if self.access == Access::Admin {
            return Vec::new();
        }
        let mut out: Vec<String> = Vec::new();
        for h in &self.hidden {
            let part = match h.split_once('@') {
                Some((p, proj)) if projects.iter().any(|x| x.eq_ignore_ascii_case(proj)) => p,
                Some(_) => continue,
                None => h.as_str(),
            };
            if !out.iter().any(|x| x == part) {
                out.push(part.to_string());
            }
        }
        out
    }
}

/// The shared project rule (also in JS `seesProject`, checked by cases).
pub fn sees_project(access: Access, projects: &[String], id: &str) -> bool {
    access != Access::Member || projects.iter().any(|p| p == "*" || p.eq_ignore_ascii_case(id))
}

/// Who a request comes from, after the gate.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Who {
    /// On the server machine itself, or the owner passcode.
    Owner,
    /// The shared view-only passcode.
    Guest,
    User(User),
}

impl Who {
    pub fn role(&self) -> &'static str {
        match self {
            Who::Owner => "owner",
            Who::Guest => "guest",
            Who::User(u) => u.access.as_str(),
        }
    }
    /// The id written in the access log: person id, `owner` or `guest`.
    pub fn log_id(&self) -> String {
        match self {
            Who::Owner => "owner".into(),
            Who::Guest => "guest".into(),
            Who::User(u) => u.id.clone(),
        }
    }
}

/// Only the owner and a person with access admin may use People & Access.
pub fn is_admin(who: Option<&Who>) -> bool {
    matches!(who, Some(Who::Owner)) || matches!(who, Some(Who::User(u)) if u.access == Access::Admin)
}

/// A person as the admin panel sees them: never the hash, never the sealed passcode.
pub fn user_json(u: &User) -> Value {
    json!({
        "id": u.id, "name": u.name, "emails": u.emails, "access": u.access.as_str(), "projects": u.projects,
        "disabled": u.disabled, "ai_providers": u.ai_providers, "ai_models": u.ai_models, "hidden": u.hidden,
    })
}

/// The signed-in person as `/status` and login answer it (null for owner and guest).
pub fn who_json(who: Option<&Who>, local_ai: &str) -> Value {
    match who {
        Some(Who::User(u)) => json!({
            "id": u.id, "name": u.name, "email": u.emails.first(), "access": u.access.as_str(),
            "projects": if u.access == Access::Member { json!(u.projects) } else { json!(["*"]) },
            "ai_providers": u.effective_ai_providers(local_ai),
            "ai_models": u.ai_models,
            "local_ai_only": u.is_local_ai_only(local_ai),
            "hidden": if u.access == Access::Admin { json!([]) } else { json!(u.hidden) },
        }),
        _ => Value::Null,
    }
}

/// Read one person from the access file; `None` drops a bad entry (bad id, no hash, unknown access).
pub fn parse_user(v: &Value) -> Option<User> {
    let id = v.get("id")?.as_str()?.to_string();
    if !valid_user_id(&id) {
        return None;
    }
    let list = |k: &str| -> Vec<String> {
        v.get(k)
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(Value::as_str)
                    .map(|x| x.trim().to_string())
                    .filter(|x| !x.is_empty())
                    .collect()
            })
            .unwrap_or_default()
    };
    Some(User {
        name: v.get("name").and_then(Value::as_str).unwrap_or("").to_string(),
        emails: list("emails").into_iter().map(|e| e.to_ascii_lowercase()).collect(),
        hash: v.get("hash")?.as_str().filter(|h| !h.is_empty())?.to_string(),
        access: Access::parse(v.get("access").and_then(Value::as_str).unwrap_or("member"))?,
        projects: list("projects"),
        disabled: v.get("disabled").and_then(Value::as_bool).unwrap_or(false),
        ai_providers: list("ai_providers"),
        ai_models: list("ai_models"),
        passcode_enc: v
            .get("passcode_enc")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .map(str::to_string),
        hidden: list("hidden").into_iter().map(|h| h.to_ascii_lowercase()).collect(),
        id,
    })
}
