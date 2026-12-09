//! App-neutral People & Access core for yravg apps whose accounts are managed inside the app (the app's own sign-in:
//! e-mails, passcodes, admin / top / member access, per-project access, access log; no outside identity provider).
//!
//! Moved from Clausarium (`share_gate.rs`, `share_admin.rs`, screen "People & Access") on 09-Dec-2026 so every yravg
//! app gets the same behaviour. What stays in the app goes through its adapter: the HTTP framework (routes are plain
//! functions returning [`api::Reply`]), the crypto primitives ([`crypto::Crypto`]: HMAC-SHA256, random bytes and an
//! optional sealed admin copy of a passcode), the policy ([`policy::Policy`]: hidden parts, presets, the local AI
//! provider id), file locations, screen numbers and labels.
//!
//! Contract (unchanged from Clausarium, see `docs/adopt-access-and-feedback.md`)
//!   Access file   {enabled, secret, owner, guest?, users:[{id, name, emails, hash, access, projects, disabled,
//!                  ai_providers, ai_models, passcode_enc?, hidden}]}; mode 0600; written atomically.
//!   Passcode      hash = hex(HMAC-SHA256(key = secret bytes, "pass:" + passcode)); compared in constant time.
//!                 Shown once on add / reset; never logged, never in an answer except that one time.
//!   Session       owner|guest.<expiry>.<mac over "sess:<role>.<expiry>.<role hash>">
//!                 u-<id>.<expiry>.<mac over "sess:u-<id>.<expiry>.<user hash>">  (reset / disable signs that person out)
//!   Access log    one JSON line {t, who, method, path, status, client}; rotates to `.1` past 5 MB; newest first.
//!
//! Non-test code never panics and has no `unsafe`; the only dependency is `serde_json`.
#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

pub mod api;
pub mod crypto;
pub mod gate;
pub mod log;
pub mod model;
pub mod policy;
pub mod session;
pub mod store;

pub use crypto::Crypto;
pub use model::{Access, User, Who};
pub use policy::{BasicPolicy, Policy, Preset};
pub use store::{Setup, UserEdit};
