//! Behaviour tests for the access core: the rules Clausarium's People & Access has, kept when moved here.

mod support;

use serde_json::{json, Value};
use std::path::PathBuf;
use support::TestCrypto;
use yravg_access_core::api::{self, Ctx, LoginReq};
use yravg_access_core::crypto::{self, hash_passcode, is_passcode_shape, new_passcode};
use yravg_access_core::gate::{self, AdminRules, GuestRules};
use yravg_access_core::model::{self, is_admin, user_json, Access, Who};
use yravg_access_core::session::{self, FailLimiter};
use yravg_access_core::store::{self, UserEdit};
use yravg_access_core::{log, BasicPolicy, Preset};

const SECRET: &str = "0123abcd0123abcd0123abcd0123abcd0123abcd0123abcd0123abcd0123abcd";

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("yx-access-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn policy() -> BasicPolicy {
    BasicPolicy {
        parts: vec!["money".into(), "price_model".into()],
        presets: vec![Preset {
            id: "buyer".into(),
            label: "Buyer".into(),
            access: Access::Member,
            hidden: vec!["money".into()],
        }],
        local_ai: "local_model".into(),
    }
}

/// An access file with the owner passcode `owner-pass-1` and one admin `ana` (passcode returned).
fn fresh(dir: &std::path::Path, c: &TestCrypto) -> (PathBuf, String) {
    let file = dir.join("access.json");
    let v = json!({"enabled": true, "secret": SECRET, "owner": hash_passcode(c, SECRET, "owner-pass-1"),
        "guest": hash_passcode(c, SECRET, "guest-pass-1"), "users": []});
    store::write_access_file(&file, &v).unwrap();
    let edit = UserEdit {
        name: Some("Ana".into()),
        emails: vec!["Ana@Example.test".into()],
        access: Some(Access::Admin),
        ..Default::default()
    };
    let pass = store::user_op(&file, c, &policy(), "add", "ana", edit)
        .unwrap()
        .unwrap();
    (file, pass)
}

fn ctx<'a>(dir: &std::path::Path, c: &'a TestCrypto, p: &'a BasicPolicy) -> Ctx<'a> {
    Ctx {
        file: dir.join("access.json"),
        log_file: dir.join("access.log"),
        stamp: "2026-12-09 10:00:00".into(),
        crypto: c,
        policy: p,
    }
}

#[test]
fn test_crypto_passes_the_self_check_and_matches_rfc4231() {
    let c = TestCrypto::new();
    crypto::self_check(&c).unwrap();
    crypto::self_check(&TestCrypto::with_admin_copy()).unwrap();
    let broken = TestCrypto {
        broken_random: true,
        ..TestCrypto::new()
    };
    assert!(crypto::self_check(&broken).is_err());
    assert_eq!(new_passcode(&broken), None);
}

#[test]
fn passcode_hash_and_session_mac_match_clausarium_format() {
    // Expected values computed outside Rust with Python hmac/hashlib (HMAC-SHA256, key = secret bytes).
    let c = TestCrypto::new();
    let h = hash_passcode(&c, SECRET, "abcdefghjkmn");
    assert_eq!(h, "20df5d22daea8c2fffffbd79056bd657dec54202ea53a156a870be84aeee4d30");
    let setup = store::setup_from(&json!({"secret": SECRET, "owner": h,
        "users": [{"id": "ana", "emails": ["a@x.test"], "hash": h, "access": "admin"}]}))
    .unwrap();
    let cookie = session::make_user_cookie(&c, &setup, &setup.users[0], 2_000_000_000).unwrap();
    assert_eq!(
        cookie,
        "u-ana.2000000000.b5fc78454ce467032e170bac0f9854b3e1e008d9eff75b3c8ae8933aa8920b3e"
    );
}

#[test]
fn passcodes_have_the_typed_shape_and_differ() {
    let c = TestCrypto::new();
    let a = new_passcode(&c).unwrap();
    let b = new_passcode(&c).unwrap();
    assert!(is_passcode_shape(&a) && is_passcode_shape(&b));
    assert_ne!(a, b);
    assert!(!a.contains(['0', '1', 'l', 'o', 'i']));
}

#[test]
fn add_returns_the_passcode_once_and_stores_only_the_hash() {
    let d = tmp("add");
    let c = TestCrypto::new();
    let (file, pass) = fresh(&d, &c);
    let text = std::fs::read_to_string(&file).unwrap();
    assert!(!text.contains(&pass), "passcode stored in clear");
    let setup = store::load_from(&file).unwrap();
    let ana = &setup.users[0];
    assert_eq!(ana.emails, vec!["ana@example.test"]);
    assert_eq!(ana.projects, vec!["*"]);
    assert_eq!(
        ana.passcode_enc, None,
        "no admin copy unless the app's crypto seals one"
    );
    assert_eq!(
        session::check_login(&c, &setup, "ANA@example.test ", &pass).map(|u| u.id),
        Some("ana".into())
    );
    assert!(session::check_login(&c, &setup, "ana@example.test", "wrong").is_none());
    assert!(session::check_login(&c, &setup, "ana@example.test", "").is_none());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(&file).unwrap().permissions().mode() & 0o777, 0o600);
    }
}

#[test]
fn user_op_refusals() {
    let d = tmp("refuse");
    let c = TestCrypto::new();
    let p = policy();
    let (file, _) = fresh(&d, &c);
    let e = |emails: &[&str], access: Option<Access>| UserEdit {
        emails: emails.iter().map(|s| s.to_string()).collect(),
        access,
        ..Default::default()
    };
    let err = |r: Result<Option<String>, String>| r.unwrap_err();
    assert!(err(store::user_op(
        &file,
        &c,
        &p,
        "add",
        "Bad Id",
        e(&["b@x.test"], Some(Access::Member))
    ))
    .starts_with("bad id"));
    assert!(err(store::user_op(
        &file,
        &c,
        &p,
        "add",
        "bo",
        e(&["ana@example.test"], Some(Access::Member))
    ))
    .contains("already belongs"));
    assert!(
        err(store::user_op(&file, &c, &p, "add", "bo", e(&[], Some(Access::Member)))).contains("at least one e-mail")
    );
    assert!(err(store::user_op(&file, &c, &p, "add", "bo", e(&["bo@x.test"], None))).contains("access level"));
    assert!(err(store::user_op(
        &file,
        &c,
        &p,
        "add",
        "bo",
        e(&["no-at"], Some(Access::Member))
    ))
    .contains("needs an @"));
    assert!(err(store::user_op(
        &file,
        &c,
        &p,
        "add",
        "ana",
        e(&["z@x.test"], Some(Access::Member))
    ))
    .contains("exists"));
    assert!(err(store::user_op(&file, &c, &p, "set", "nobody", UserEdit::default())).starts_with("no person"));
    assert!(err(store::user_op(&file, &c, &p, "fly", "ana", UserEdit::default())).contains("unknown user command"));
    // The last admin cannot be disabled, demoted or removed.
    assert!(err(store::user_op(&file, &c, &p, "disable", "ana", UserEdit::default())).contains("no active admin"));
    assert!(err(store::user_op(&file, &c, &p, "set", "ana", e(&[], Some(Access::Top)))).contains("no active admin"));
    assert!(err(store::user_op(&file, &c, &p, "remove", "ana", UserEdit::default())).contains("no active admin"));
    let hidden = UserEdit {
        hidden: Some(vec!["secret_sauce".into()]),
        ..Default::default()
    };
    assert!(err(store::user_op(&file, &c, &p, "set", "ana", hidden)).contains("unknown hidden part"));
    assert_eq!(store::list_users(&file).len(), 1, "a refused op writes nothing");
}

#[test]
fn reset_and_disable_sign_only_that_person_out() {
    let d = tmp("reset");
    let c = TestCrypto::new();
    let p = policy();
    let (file, _) = fresh(&d, &c);
    let bo = UserEdit {
        emails: vec!["bo@x.test".into()],
        access: Some(Access::Member),
        projects: Some(vec!["P1".into()]),
        ..Default::default()
    };
    store::user_op(&file, &c, &p, "add", "bo", bo).unwrap();
    let s1 = store::load_from(&file).unwrap();
    let now = 1_000;
    let ana_cookie = session::make_user_cookie(&c, &s1, &s1.users[0], now + 100).unwrap();
    let bo_cookie = session::make_user_cookie(&c, &s1, &s1.users[1], now + 100).unwrap();
    assert!(session::verify_session(&c, &s1, &bo_cookie, now).is_some());
    let new_pass = store::user_op(&file, &c, &p, "reset", "bo", UserEdit::default())
        .unwrap()
        .unwrap();
    let s2 = store::load_from(&file).unwrap();
    assert!(
        session::verify_session(&c, &s2, &bo_cookie, now).is_none(),
        "reset signs bo out"
    );
    assert!(
        session::verify_session(&c, &s2, &ana_cookie, now).is_some(),
        "ana stays signed in"
    );
    assert!(session::check_login(&c, &s2, "bo@x.test", &new_pass).is_some());
    store::user_op(&file, &c, &p, "disable", "bo", UserEdit::default()).unwrap();
    let s3 = store::load_from(&file).unwrap();
    assert!(
        session::check_login(&c, &s3, "bo@x.test", &new_pass).is_none(),
        "disabled never signs in"
    );
    assert_eq!(s3.users[1].projects, vec!["p1"], "project ids are lowercased");
}

#[test]
fn sessions_refuse_tampered_expired_and_unknown() {
    let c = TestCrypto::new();
    let h = hash_passcode(&c, SECRET, "owner");
    let setup =
        store::setup_from(&json!({"secret": SECRET, "owner": h, "guest": hash_passcode(&c, SECRET, "guest")})).unwrap();
    let owner = session::make_role_cookie(&c, &setup, session::Role::Owner, 500).unwrap();
    assert_eq!(session::verify_session(&c, &setup, &owner, 499), Some(Who::Owner));
    assert_eq!(session::verify_session(&c, &setup, &owner, 500), None, "expired");
    let forged = owner.replacen("owner", "guest", 1);
    assert_eq!(session::verify_session(&c, &setup, &forged, 1), None, "role swap");
    let longer = owner.replacen(".500.", ".900.", 1);
    assert_eq!(session::verify_session(&c, &setup, &longer, 1), None, "expiry change");
    assert_eq!(session::verify_session(&c, &setup, "u-ghost.900.00", 1), None);
    assert_eq!(session::verify_session(&c, &setup, "garbage", 1), None);
    assert_eq!(session::check_passcode(&c, &setup, "guest"), Some(session::Role::Guest));
    assert_eq!(session::check_passcode(&c, &setup, ""), None);
    assert_eq!(
        session::cookie_value(["a=1; yx_session=abc.1.ff", "b=2"], "yx_session").as_deref(),
        Some("abc.1.ff")
    );
    let set = session::set_cookie_header("yx_session", "v", 10, true);
    assert!(set.contains("HttpOnly") && set.contains("SameSite=Lax") && set.ends_with("; Secure"));
}

#[test]
fn local_means_loopback_without_any_proxy_header() {
    let lo = Some("127.0.0.1".parse().unwrap());
    let h = |pairs: &[(&str, &str)]| {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect::<Vec<_>>()
    };
    assert!(gate::is_local(lo, &h(&[("host", "127.0.0.1:8080")])));
    assert!(gate::is_local(lo, &h(&[("host", "localhost")])));
    assert!(gate::is_local(
        Some("::1".parse().unwrap()),
        &h(&[("host", "[::1]:80")])
    ));
    assert!(!gate::is_local(None, &h(&[])));
    assert!(!gate::is_local(Some("192.168.1.9".parse().unwrap()), &h(&[])));
    assert!(
        !gate::is_local(lo, &h(&[("x-forwarded-for", "127.0.0.1")])),
        "spoofed hop"
    );
    assert!(!gate::is_local(lo, &h(&[("Tailscale-Funnel-Request", "?1")])), "tunnel");
    assert!(
        !gate::is_local(lo, &h(&[("host", "app.example.test")])),
        "public host name"
    );
    assert!(gate::is_https(&h(&[("x-forwarded-proto", "http, https")])));
    assert!(!gate::is_https(&h(&[])));
    assert_eq!(
        gate::client_key(lo, &h(&[("x-forwarded-for", "9.9.9.9, 10.0.0.1")])),
        "10.0.0.1"
    );
}

#[test]
fn guest_and_admin_rules() {
    let g = GuestRules {
        get_prefixes: vec!["/api/projects".into()],
        post_exact: vec!["/api/feedback".into()],
    };
    assert!(gate::guest_allows(&g, "GET", "/api/projects/p1"));
    assert!(!gate::guest_allows(&g, "GET", "/api/projectsx"));
    assert!(gate::guest_allows(&g, "POST", "/api/feedback"));
    assert!(
        !gate::guest_allows(&g, "GET", "/api/feedback"),
        "guest sends but never reads feedback"
    );
    assert!(!gate::guest_allows(&g, "PATCH", "/api/feedback/FB-1"));
    let a = AdminRules {
        prefixes: vec!["/api/admin".into(), "/api/fs".into()],
        exempt: vec!["/api/fs/upload".into()],
        write_prefixes: vec!["/api/settings".into()],
    };
    assert!(gate::admin_only(&a, "GET", "/api/admin/users"));
    assert!(!gate::admin_only(&a, "POST", "/api/fs/upload"));
    assert!(gate::admin_only(&a, "PUT", "/api/settings"));
    assert!(!gate::admin_only(&a, "GET", "/api/settings"));
    let body = gate::deny_body(401, "Sign in.", "share_login");
    assert_eq!(body, json!({"detail": "Sign in.", "share_login": true}));
}

#[test]
fn only_owner_and_admin_are_admin_and_answers_never_carry_a_hash() {
    let c = TestCrypto::new();
    let d = tmp("admin");
    let (file, _) = fresh(&d, &c);
    let ana = store::load_from(&file).unwrap().users[0].clone();
    assert!(is_admin(Some(&Who::Owner)));
    assert!(is_admin(Some(&Who::User(ana.clone()))));
    assert!(!is_admin(Some(&Who::Guest)));
    assert!(!is_admin(None));
    let top = model::User {
        access: Access::Top,
        ..ana.clone()
    };
    assert!(!is_admin(Some(&Who::User(top))));
    let j = user_json(&ana).to_string();
    assert!(!j.contains("hash") && !j.contains(&ana.hash) && !j.contains("passcode"));
}

#[test]
fn member_sees_only_ticked_projects_and_local_ai() {
    let u = model::parse_user(&json!({"id": "bo", "hash": "ab", "access": "member", "projects": ["P1"], "hidden": ["Money@p2", "price_model"]})).unwrap();
    assert!(u.sees_project("p1") && !u.sees_project("p2"));
    assert!(u.is_local_ai_only("local_model"));
    assert!(u.allows_ai_provider("local_model", "local_model") && !u.allows_ai_provider("cloud", "local_model"));
    assert_eq!(u.hidden_for(&["p2".into()]), vec!["money", "price_model"]);
    assert_eq!(u.hidden_for(&["p1".into()]), vec!["price_model"]);
    let w = model::who_json(Some(&Who::User(u)), "local_model");
    assert_eq!(w["local_ai_only"], json!(true));
    assert_eq!(w["ai_providers"], json!(["local_model"]));
    assert_eq!(gate::first_denied_project(&Who::Owner, &["x".into()]), None);
}

#[test]
fn admin_routes_guard_log_and_preset() {
    let d = tmp("api");
    let c = TestCrypto::with_admin_copy();
    let p = policy();
    let cx = ctx(&d, &c, &p);
    assert_eq!(
        api::admin_list(&cx, Some(&Who::Owner)).status,
        404,
        "no access file = off"
    );
    let (_, _) = fresh(&d, &c);
    assert_eq!(api::admin_list(&cx, Some(&Who::Guest)).status, 403);
    assert_eq!(api::admin_list(&cx, None).body["detail"], json!(api::TEXT_NOT_ADMIN));
    let r = api::admin_add(
        &cx,
        Some(&Who::Owner),
        json!({"id": "Cy", "emails": ["cy@x.test"], "preset": "buyer"}),
    );
    assert_eq!(r.status, 200, "{:?}", r.body);
    let pass = r.body["passcode"].as_str().unwrap().to_string();
    assert_eq!(r.body["id"], json!("cy"));
    let cy = r.body["users"]
        .as_array()
        .unwrap()
        .iter()
        .find(|u| u["id"] == "cy")
        .unwrap()
        .clone();
    assert_eq!(cy["access"], json!("member"));
    assert_eq!(cy["hidden"], json!(["money"]));
    assert!(!r.body["users"].to_string().contains("hash"));
    // Preset never overrides what the body gives.
    let r2 = api::admin_add(
        &cx,
        Some(&Who::Owner),
        json!({"id": "dee", "emails": ["dee@x.test"], "preset": "buyer", "access": "top", "hidden": []}),
    );
    let dee = r2.body["users"]
        .as_array()
        .unwrap()
        .iter()
        .find(|u| u["id"] == "dee")
        .unwrap()
        .clone();
    assert_eq!(
        (dee["access"].clone(), dee["hidden"].clone()),
        (json!("top"), json!([]))
    );
    assert_eq!(
        api::admin_add(
            &cx,
            Some(&Who::Owner),
            json!({"id": "x", "emails": ["x@x.test"], "preset": "nope"})
        )
        .status,
        400
    );
    assert_eq!(
        api::admin_add(
            &cx,
            Some(&Who::Owner),
            json!({"id": "x", "emails": ["x@x.test"], "access": "boss"})
        )
        .status,
        400
    );
    assert_eq!(api::admin_reset(&cx, Some(&Who::Owner), "ghost").status, 404);
    let ch = api::admin_change(&cx, Some(&Who::Owner), "cy", &json!({"disabled": true}));
    assert_eq!(ch.body["passcode"], Value::Null);
    assert_eq!(
        ch.body["users"]
            .as_array()
            .unwrap()
            .iter()
            .find(|u| u["id"] == "cy")
            .unwrap()["disabled"],
        json!(true)
    );
    let creds = api::admin_credentials(&cx, Some(&Who::Owner), Some("CY"), "https://app.example.test/");
    assert_eq!(
        creds.body["credentials"][0]["passcode"],
        json!(pass),
        "sealed admin copy opens"
    );
    assert_eq!(creds.body["credentials"].as_array().unwrap().len(), 1);
    assert_eq!(api::admin_remove(&cx, Some(&Who::Owner), "dee").status, 200);
    let log_text = std::fs::read_to_string(d.join("access.log")).unwrap();
    assert!(!log_text.contains(&pass), "a passcode never goes into the log");
    let lines = api::admin_log(&cx, Some(&Who::Owner), Some("5000"), None).body["lines"]
        .as_array()
        .unwrap()
        .clone();
    assert_eq!(lines[0]["path"], json!("remove dee"), "newest first");
    assert!(lines
        .iter()
        .any(|l| l["path"] == "add cy" && l["method"] == "ADMIN" && l["who"] == "owner"));
    let only = api::admin_log(&cx, Some(&Who::Owner), None, Some("nobody")).body["lines"]
        .as_array()
        .unwrap()
        .len();
    assert_eq!(only, 0);
    let parts = api::admin_parts(&cx, Some(&Who::Owner), json!([{"id": "money"}]));
    assert_eq!(parts.body["presets"][0]["access"], json!("member"));
}

#[test]
fn login_flow_limit_and_status() {
    let d = tmp("login");
    let c = TestCrypto::new();
    let p = policy();
    let cx = ctx(&d, &c, &p);
    let mut lim = FailLimiter::default();
    let req = LoginReq {
        client: "10.0.0.9",
        https: true,
        now: 1_000,
        cookie_name: "yx_session",
    };
    assert_eq!(api::login(&cx, &mut lim, &req, &json!({})).status, 404);
    let (_, pass) = fresh(&d, &c);
    let ok = api::login(
        &cx,
        &mut lim,
        &req,
        &json!({"email": " ANA@example.test", "passcode": pass}),
    );
    assert_eq!(ok.status, 200);
    assert_eq!(ok.body["user"]["id"], json!("ana"));
    assert!(ok.set_cookie.as_deref().unwrap().starts_with("yx_session=u-ana."));
    assert!(!ok.body.to_string().contains(&pass));
    let owner = api::login(&cx, &mut lim, &req, &json!({"passcode": "owner-pass-1"}));
    assert_eq!(owner.body["role"], json!("owner"));
    for _ in 0..10 {
        let r = api::login(
            &cx,
            &mut lim,
            &req,
            &json!({"email": "ana@example.test", "passcode": "nope"}),
        );
        assert_eq!(r.status, 401);
        assert_eq!(r.body["share_login"], json!(true));
    }
    assert_eq!(
        api::login(
            &cx,
            &mut lim,
            &req,
            &json!({"email": "ana@example.test", "passcode": pass})
        )
        .status,
        429
    );
    let other = LoginReq {
        client: "10.0.0.10",
        ..req
    };
    assert_eq!(
        api::login(
            &cx,
            &mut lim,
            &other,
            &json!({"email": "ana@example.test", "passcode": "x"})
        )
        .status,
        429,
        "per e-mail too"
    );
    let text = std::fs::read_to_string(d.join("access.log")).unwrap();
    assert!(text.contains("login-failed:ana@example.test") && !text.contains("nope"));
    let setup = store::load_from(&cx.file);
    let st = api::status_body(setup.as_ref(), false, None, "local_model");
    assert_eq!(st, json!({"enabled": true, "local": false, "role": null, "user": null}));
    assert_eq!(api::status_body(None, false, None, "x")["enabled"], json!(false));
    assert!(api::logout_cookie("yx_session", false).contains("Max-Age=0"));
}

#[test]
fn log_rotates_and_reads_back() {
    let d = tmp("log");
    let f = d.join("access.log");
    std::fs::write(&f, vec![b'x'; (log::LOG_MAX + 1) as usize]).unwrap();
    log::append(&f, &log::log_line("t", "ana", "GET", "/api/x", 200, "c"));
    assert!(d.join("access.log.1").exists());
    assert_eq!(log::read_file(&f, 10, Some("ana")).len(), 1);
    assert_eq!(log::read_lines("not json\n{\"who\":\"a\"}\n", 5, None).len(), 1);
}

#[test]
fn new_access_file_prints_passcodes_once() {
    let c = TestCrypto::new();
    let (v, owner, guest) = store::new_access_file(&c).unwrap();
    let text = v.to_string();
    assert!(!text.contains(&owner) && !text.contains(&guest));
    let setup = store::setup_from(&v).unwrap();
    assert_eq!(session::check_passcode(&c, &setup, &owner), Some(session::Role::Owner));
    assert_eq!(
        store::setup_from(&json!({"enabled": false, "secret": "s", "owner": "o"})).map(|_| ()),
        None
    );
}
