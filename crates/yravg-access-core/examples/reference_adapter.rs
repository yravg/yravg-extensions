//! Reference adapter (server side): how an app wires the access and feedback cores into its own HTTP layer.
//! Run: `cargo run --release -p yravg-access-core --example reference_adapter` (writes only under the temp folder).
//!
//! An app replaces three things:
//!  1. `AppCrypto`: the example borrows the TEST-ONLY SHA-256 from tests/support. A real app implements `Crypto` with
//!     the `hmac` + `sha2` crates and `getrandom` (and, to keep admin copies, `chacha20poly1305` + `hkdf`), then calls
//!     `crypto::self_check` once at start. Those crates are the app's dependencies, not this repo's.
//!  2. The HTTP framework: each route below is one call; the app maps `Reply {status, body, set_cookie}` to its answer.
//!  3. The policy, paths, clock, cookie name and display name (all app data).

#[path = "../tests/support/mod.rs"]
mod support;

use serde_json::json;
use yravg_access_core::api::{self, Ctx, LoginReq};
use yravg_access_core::gate::{self, GuestRules};
use yravg_access_core::session::FailLimiter;
use yravg_access_core::{crypto, store, BasicPolicy, Who};
use yravg_feedback_core::{inbox_dir, Clock, Inbox};

fn main() {
    if let Err(e) = run() {
        eprintln!("reference adapter failed: {e}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let app_crypto = support::TestCrypto::new(); // TEST-ONLY: see note 1
    crypto::self_check(&app_crypto)?;
    let policy = BasicPolicy {
        parts: vec!["money".into()],
        presets: Vec::new(),
        local_ai: "local".into(),
    };
    let root = std::env::temp_dir().join(format!("yx-reference-{}", std::process::id()));
    let (file, log_file) = api::files_beside(&root.join("access.json"));

    // `app access new`: create the access file; print the two passcodes once.
    let (v, owner_pass, _guest_pass) = store::new_access_file(&app_crypto).ok_or("no random source")?;
    store::write_access_file(&file, &v)?;
    println!("owner passcode (printed once): {} characters", owner_pass.len());

    let ctx = Ctx {
        file,
        log_file,
        stamp: "2026-12-09 10:00:00".into(),
        crypto: &app_crypto,
        policy: &policy,
    };
    // POST /api/admin/users from the owner (on the server machine).
    let added = api::admin_add(
        &ctx,
        Some(&Who::Owner),
        json!({"id": "ana", "emails": ["ana@example.test"], "access": "admin"}),
    );
    println!(
        "add: {} people={}",
        added.status,
        added.body["users"].as_array().map_or(0, Vec::len)
    );
    let pass = added.body["passcode"].as_str().unwrap_or_default().to_string();

    // POST /api/share/login
    let mut limiter = FailLimiter::default();
    let req = LoginReq {
        client: "203.0.113.9",
        https: true,
        now: 1_000,
        cookie_name: "example_session",
    };
    let login = api::login(
        &ctx,
        &mut limiter,
        &req,
        &json!({"email": "ana@example.test", "passcode": pass}),
    );
    println!(
        "login: {} role={} cookie set={}",
        login.status,
        login.body["role"],
        login.set_cookie.is_some()
    );

    // The gate: what a guest may do (feedback POST only, plus the app's read prefixes).
    let guest = GuestRules {
        get_prefixes: vec!["/api/projects".into()],
        post_exact: vec![yravg_feedback_core::GUEST_POST.into()],
    };
    println!(
        "guest POST feedback: {}",
        gate::guest_allows(&guest, "POST", "/api/feedback")
    );
    println!(
        "guest GET feedback: {}",
        gate::guest_allows(&guest, "GET", "/api/feedback")
    );

    // Feedback routes: one inbox per user under the app's private data folder (never a code repo).
    let inbox = Inbox::new(inbox_dir(&root.join("data"), "owner"), "Example");
    let clock = Clock {
        stamp: "20261209-100000".into(),
        iso: "2026-12-09T10:00:00+07:00".into(),
        rand: [0x0a, 0x1f],
    };
    let body = json!({"markdown": "**Feedback:** The Save button is cut off"});
    let made = inbox
        .create(body.as_object().ok_or("body")?, "owner", &clock)
        .map_err(|f| f.detail)?;
    println!("feedback: {} {}", made["id"], made["status"]);
    let _ = std::fs::remove_dir_all(&root);
    Ok(())
}
