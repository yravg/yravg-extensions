//! The People & Access routes as plain functions: the app's HTTP framework parses the request, calls one of these
//! and writes `Reply {status, body}` as JSON. Default paths (the app may mount them elsewhere):
//!
//!   GET    /api/share/status              status_body            {enabled, local, role, user}
//!   POST   /api/share/login               login                  {email, passcode} -> {role, user} + Set-Cookie
//!   POST   /api/share/logout              (app clears the cookie)
//!   GET    /api/admin/users               admin_list             {users, me}
//!   POST   /api/admin/users               admin_add              {id, name, emails, access, projects, ai_*, hidden,
//!                                                                 preset?} -> {ok, passcode, users}
//!   PATCH  /api/admin/users/{id}          admin_change           same keys + disabled? -> {ok, passcode:null, users}
//!   DELETE /api/admin/users/{id}          admin_remove
//!   POST   /api/admin/users/{id}/reset    admin_reset            -> {ok, passcode, users}  (passcode shown once)
//!   GET    /api/admin/users/credentials   admin_credentials      ?ids=a,b -> {url, credentials:[{.., passcode|null}]}
//!   GET    /api/admin/log                 admin_log              ?limit=&who= -> {lines}
//!   GET    /api/admin/parts               admin_parts            {parts, presets}  (from the app's policy)
//!
//! Every admin route: 404 "Sign-in is off on this server." without an access file, 403 "Only the admin can open
//! People & Access." for anyone but the owner or an admin person. Errors are `{detail}`; "no person ..." is 404,
//! other refusals 400. Each change writes one log line `{who, method:"ADMIN", path:"<what> <id>", status:200}`.

use crate::crypto::Crypto;
use crate::log::{self, log_line};
use crate::model::{is_admin, user_json, who_json, Access, User, Who};
use crate::policy::Policy;
use crate::session::{self, FailLimiter, SESSION_SECS};
use crate::store::{self, Setup, UserEdit};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};

/// What a route answers.
#[derive(Clone, Debug, PartialEq)]
pub struct Reply {
    pub status: u16,
    pub body: Value,
    /// `Set-Cookie` value to send (login only).
    pub set_cookie: Option<String>,
}

impl Reply {
    pub fn ok(body: Value) -> Reply {
        Reply {
            status: 200,
            body,
            set_cookie: None,
        }
    }
    pub fn err(status: u16, detail: impl Into<String>) -> Reply {
        Reply {
            status,
            body: json!({"detail": detail.into()}),
            set_cookie: None,
        }
    }
}

pub const TEXT_OFF: &str = "Sign-in is off on this server.";
pub const TEXT_NOT_ADMIN: &str = "Only the admin can open People & Access.";

/// Everything a People & Access route needs from the app.
pub struct Ctx<'a> {
    /// The access file (Clausarium: `~/.config/clausarium/share.json`).
    pub file: PathBuf,
    /// The access log (Clausarium: `access.log` beside the access file).
    pub log_file: PathBuf,
    /// The time stamp for log lines (see `log` module).
    pub stamp: String,
    pub crypto: &'a dyn Crypto,
    pub policy: &'a dyn Policy,
}

impl Ctx<'_> {
    fn setup(&self) -> Option<Setup> {
        store::load_from(&self.file)
    }
    fn guard(&self, who: Option<&Who>) -> Option<Reply> {
        if self.setup().is_none() {
            return Some(Reply::err(404, TEXT_OFF));
        }
        (!is_admin(who)).then(|| Reply::err(403, TEXT_NOT_ADMIN))
    }
    fn users(&self) -> Vec<Value> {
        store::list_users(&self.file).iter().map(user_json).collect()
    }
    fn log(&self, who: Option<&Who>, path: &str, status: u16, client: &str) {
        log::append(
            &self.log_file,
            &log_line(&self.stamp, &who_id(who), "ADMIN", path, status, client),
        );
    }
    fn done(&self, who: Option<&Who>, what: &str, id: &str, r: Result<Option<String>, String>) -> Reply {
        match r {
            Ok(pass) => {
                self.log(who, &format!("{what} {id}"), 200, "");
                Reply::ok(json!({"ok": true, "passcode": pass, "users": self.users()}))
            }
            Err(e) if e.starts_with("no person") => Reply::err(404, e),
            Err(e) => Reply::err(400, e),
        }
    }
}

/// Log id of a caller: person id, `owner`, `guest`, or `-`.
pub fn who_id(who: Option<&Who>) -> String {
    who.map(Who::log_id).unwrap_or_else(|| "-".into())
}

fn str_list(v: &Value, k: &str) -> Option<Vec<String>> {
    v.get(k)
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).map(str::to_string).collect())
}

/// Read an add / change body.
pub fn edit_from(v: &Value) -> Result<UserEdit, String> {
    let access = match v.get("access").and_then(Value::as_str) {
        Some(a) => Some(Access::parse(a).ok_or(format!("bad access {a:?}: admin, top or member"))?),
        None => None,
    };
    Ok(UserEdit {
        name: v.get("name").and_then(Value::as_str).map(|s| s.trim().to_string()),
        emails: str_list(v, "emails").unwrap_or_default(),
        access,
        projects: str_list(v, "projects"),
        ai_providers: str_list(v, "ai_providers"),
        ai_models: str_list(v, "ai_models"),
        hidden: str_list(v, "hidden"),
    })
}

/// A preset fills access and hidden parts that the body leaves out; it never overrides them.
pub fn with_preset(policy: &dyn Policy, mut v: Value) -> Result<Value, String> {
    let Some(pid) = v
        .get("preset")
        .and_then(Value::as_str)
        .map(str::to_string)
        .filter(|p| !p.is_empty())
    else {
        return Ok(v);
    };
    let p = policy
        .presets()
        .into_iter()
        .find(|p| p.id == pid)
        .ok_or(format!("unknown preset {pid:?}"))?;
    if v.get("access").is_none() {
        v["access"] = json!(p.access.as_str());
    }
    if v.get("hidden").is_none() {
        v["hidden"] = json!(p.hidden);
    }
    Ok(v)
}

pub fn admin_list(ctx: &Ctx, who: Option<&Who>) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    Reply::ok(json!({"users": ctx.users(), "me": who_id(who)}))
}

pub fn admin_add(ctx: &Ctx, who: Option<&Who>, body: Value) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let id = body
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    let r = with_preset(ctx.policy, body)
        .and_then(|v| edit_from(&v))
        .and_then(|e| store::user_op(&ctx.file, ctx.crypto, ctx.policy, "add", &id, e));
    let mut reply = ctx.done(who, "add", &id, r);
    if reply.status == 200 {
        reply.body["id"] = json!(id);
    }
    reply
}

/// Change a person; `disabled: true|false` in the same body disables / enables after the change.
pub fn admin_change(ctx: &Ctx, who: Option<&Who>, id: &str, body: &Value) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let (c, p, f) = (ctx.crypto, ctx.policy, &ctx.file);
    let r = edit_from(body)
        .and_then(|e| store::user_op(f, c, p, "set", id, e))
        .and_then(|pass| match body.get("disabled").and_then(Value::as_bool) {
            Some(true) => store::user_op(f, c, p, "disable", id, UserEdit::default()),
            Some(false) => store::user_op(f, c, p, "enable", id, UserEdit::default()),
            None => Ok(pass),
        });
    ctx.done(who, "change", id, r)
}

pub fn admin_remove(ctx: &Ctx, who: Option<&Who>, id: &str) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let r = store::user_op(&ctx.file, ctx.crypto, ctx.policy, "remove", id, UserEdit::default());
    ctx.done(who, "remove", id, r)
}

pub fn admin_reset(ctx: &Ctx, who: Option<&Who>, id: &str) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let r = store::user_op(&ctx.file, ctx.crypto, ctx.policy, "reset", id, UserEdit::default());
    ctx.done(who, "reset", id, r)
}

pub fn admin_log(ctx: &Ctx, who: Option<&Who>, limit: Option<&str>, filter: Option<&str>) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    Reply::ok(json!({"lines": log::read_file(&ctx.log_file, log::log_limit(limit), filter)}))
}

/// The policy's parts and presets for the panel's Template select and Hidden grid.
pub fn admin_parts(ctx: &Ctx, who: Option<&Who>, parts: Value) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let presets: Vec<Value> = ctx
        .policy
        .presets()
        .iter()
        .map(|p| json!({"id": p.id, "label": p.label, "access": p.access.as_str(), "hidden": p.hidden}))
        .collect();
    Reply::ok(json!({"parts": parts, "presets": presets}))
}

/// The sealed admin copy of a person's passcode, if the app keeps one (see `Crypto::seal_passcode`).
pub fn admin_passcode(ctx: &Ctx, setup: &Setup, u: &User) -> Option<String> {
    let sealed = u.passcode_enc.as_deref()?;
    let p = ctx
        .crypto
        .open_passcode(&setup.secret, &format!("u-{}", u.id), sealed)?;
    crate::crypto::passcode_matches(ctx.crypto, &setup.secret, &p, &u.hash).then_some(p)
}

/// Login lines for the Copy buttons: `?ids=a,b` filters. `passcode` is null when the app keeps no admin copy.
pub fn admin_credentials(ctx: &Ctx, who: Option<&Who>, ids: Option<&str>, url: &str) -> Reply {
    if let Some(r) = ctx.guard(who) {
        return r;
    }
    let Some(setup) = ctx.setup() else {
        return Reply::err(404, TEXT_OFF);
    };
    let filter: Option<Vec<String>> = ids
        .map(|s| {
            s.split(',')
                .map(|x| x.trim().to_ascii_lowercase())
                .filter(|x| !x.is_empty())
                .collect::<Vec<_>>()
        })
        .filter(|v| !v.is_empty());
    let creds: Vec<Value> = setup
        .users
        .iter()
        .filter(|u| filter.as_ref().is_none_or(|ids| ids.iter().any(|id| id == &u.id)))
        .map(|u| {
            json!({
                "id": u.id, "name": u.name, "emails": u.emails, "access": u.access.as_str(), "disabled": u.disabled,
                "passcode": admin_passcode(ctx, &setup, u),
            })
        })
        .collect();
    ctx.log(who, "credentials", 200, "");
    Reply::ok(json!({"url": url, "credentials": creds}))
}

/// `GET /status`: sign-in off = `{enabled:false, local:true, role:"owner"}`.
pub fn status_body(setup: Option<&Setup>, local: bool, who: Option<&Who>, local_ai: &str) -> Value {
    if setup.is_none() {
        return json!({"enabled": false, "local": true, "role": "owner"});
    }
    json!({"enabled": true, "local": local, "role": who.map(Who::role), "user": who_json(who, local_ai)})
}

/// What a login request needs besides its body.
pub struct LoginReq<'a> {
    pub client: &'a str,
    pub https: bool,
    pub now: u64,
    pub cookie_name: &'a str,
}

const TEXT_TOO_MANY: &str = "Too many wrong passcodes. Try again in 10 minutes.";

/// `POST /login {email, passcode}`. With an e-mail: that person only (the shared passcodes are not tried). Without:
/// owner, then guest passcode. 10 wrong tries per client and per e-mail in 10 minutes = 429. A failed person login
/// logs `login-failed:<e-mail>`; a good one logs the person id. The passcode is never logged or answered.
pub fn login(ctx: &Ctx, limiter: &mut FailLimiter, req: &LoginReq, body: &Value) -> Reply {
    let Some(setup) = ctx.setup() else {
        return deny(404, TEXT_OFF);
    };
    if limiter.too_many(req.client) {
        return deny(429, TEXT_TOO_MANY);
    }
    let field = |k: &str| {
        body.get(k)
            .and_then(Value::as_str)
            .map(|s| s.trim().to_string())
            .unwrap_or_default()
    };
    let (email, passcode) = (field("email").to_ascii_lowercase(), field("passcode"));
    let line = |who: &str, status: u16| log_line(&ctx.stamp, who, "POST", "/api/share/login", status, req.client);
    let secs = SESSION_SECS;
    if !email.is_empty() {
        let ekey = format!("email:{email}");
        if limiter.too_many(&ekey) {
            return deny(429, TEXT_TOO_MANY);
        }
        let Some(user) = session::check_login(ctx.crypto, &setup, &email, &passcode) else {
            log::append(&ctx.log_file, &line(&format!("login-failed:{email}"), 401));
            limiter.record_fail(req.client);
            limiter.record_fail(&ekey);
            return deny(401, "Wrong e-mail or passcode.");
        };
        let Some(value) = session::make_user_cookie(ctx.crypto, &setup, &user, req.now + secs) else {
            return deny(500, "Cannot sign the session.");
        };
        log::append(&ctx.log_file, &line(&user.id, 200));
        let who = Who::User(user);
        return Reply {
            status: 200,
            body: json!({"role": who.role(), "user": who_json(Some(&who), ctx.policy.local_ai())}),
            set_cookie: Some(session::set_cookie_header(req.cookie_name, &value, secs, req.https)),
        };
    }
    let Some(role) = session::check_passcode(ctx.crypto, &setup, &passcode) else {
        limiter.record_fail(req.client);
        return deny(401, "Wrong passcode.");
    };
    let Some(value) = session::make_role_cookie(ctx.crypto, &setup, role, req.now + secs) else {
        return deny(500, "Cannot sign the session.");
    };
    Reply {
        status: 200,
        body: json!({"role": role.as_str()}),
        set_cookie: Some(session::set_cookie_header(req.cookie_name, &value, secs, req.https)),
    }
}

/// Logout: an expired cookie.
pub fn logout_cookie(cookie_name: &str, https: bool) -> String {
    session::set_cookie_header(cookie_name, "", 0, https)
}

fn deny(status: u16, detail: &str) -> Reply {
    Reply {
        status,
        body: crate::gate::deny_body(status, detail, "share_login"),
        set_cookie: None,
    }
}

/// The access file and its log beside it, as Clausarium lays them out.
pub fn files_beside(access_file: &Path) -> (PathBuf, PathBuf) {
    (access_file.to_path_buf(), access_file.with_file_name("access.log"))
}
