# Adopt People & Access and the Feedback inbox (any yravg app)

For apps whose accounts are managed inside the app: the app's own sign-in with e-mails and passcodes, admin / top /
member access, per-project access, an access log, and no outside identity provider. Moved from Clausarium on
09-Dec-2026 (cards EXT-007, EXT-008). Clausarium itself still runs its own copy until it adopts this (see "Migration").

## What is shared, what stays in the app

| Part | Shared here | Stays in the app (adapter) |
|---|---|---|
| Access rules | `crates/yravg-access-core`: people, access levels, passcode hash + check, sessions (cookies), login limit, gate helpers (local / guest / admin-only / project), access log, the admin routes as plain functions | HTTP framework and route mounting, the crypto primitives (`Crypto` trait), the policy (`Policy`: hidden parts, presets, local AI id), file paths, clock, cookie name, guest read prefixes, admin-only prefixes, answer filtering / redaction |
| Feedback inbox | `crates/yravg-feedback-core`: note model, states, limits, ids, store layout, list / get / md / patch, `next_open`, agent prompt | Route mounting, data root, user name, clock + 2 random bytes, the send side (Status bar Feedback button, element picker, console tap) |
| Browser rules | `js/access/rules.js`, `js/feedback/rules.js` (twins of the Rust rules, checked by `cases/access-feedback-cases.json`) | |
| Browser UI parts | `js/ui/people-access.js`, `js/ui/feedback-inbox.js`, `js/ui/sign-in.js` (Sign-in page, User chip), `js/ui/access-feedback.css` | React (passed in), tokens (`--yx-*` variables), labels, screen numbers, extra tabs, window chrome |
| Reference adapter | `js/adapters/reference-access-feedback.js`, `crates/yravg-access-core/examples/reference_adapter.rs` | the app's own copy of it |

No app names, hosts, client data, secrets or passcodes are in the shared code (a test checks names and hosts).

## Steps

1. **Pin the dependency** (never a branch):
   `"@yravg/extensions": "github:yravg/yravg-extensions#<sha>"` in `package.json`, and in the server's `Cargo.toml`
   `yravg-access-core = { git = "https://github.com/yravg/yravg-extensions", rev = "<sha>" }` (same for
   `yravg-feedback-core`). The shared crates depend on `serde_json` only.
2. **Implement `Crypto`** in the app's server (the app's own dependencies, not this repo's): `hmac_sha256` with the
   `hmac` + `sha2` crates, `fill_random` with `getrandom`. Optional admin copy of passcodes (`seal_passcode` /
   `open_passcode`): Clausarium uses XChaCha20-Poly1305 with a key from HKDF-SHA256(secret, salt
   `clausarium-share-pass-v1`, info `passcode-enc`), aad `u-<id>`, stored `<nonce_hex>.<ct_hex>`; keep those values
   when moving Clausarium's file so existing copies still open. Call `crypto::self_check(&crypto)` at start and refuse
   to enable sign-in when it fails (it checks RFC 4231 HMAC-SHA256, random bytes, and seal/open).
3. **Implement `Policy`** (or use `BasicPolicy`): the hidden parts your app can hide (`part` or `part@project`), the
   presets for the Template select, and the provider id non-admin people are held to (`local_ai`).
4. **Mount the routes** with your HTTP framework. Each is one call that returns `Reply {status, body, set_cookie}`:

   | Route | Call |
   |---|---|
   | `GET /api/share/status` | `api::status_body(setup, gate::is_local(peer, headers), who, local_ai)` |
   | `POST /api/share/login` | `api::login(&ctx, &mut limiter, &LoginReq{client: gate::client_key(..), https: gate::is_https(..), now, cookie_name}, &body)` (cap the body at 4 KB) |
   | `POST /api/share/logout` | `api::logout_cookie(cookie_name, https)` |
   | `GET/POST /api/admin/users` | `api::admin_list`, `api::admin_add` |
   | `PATCH/DELETE /api/admin/users/{id}` | `api::admin_change`, `api::admin_remove` |
   | `POST /api/admin/users/{id}/reset` | `api::admin_reset` |
   | `GET /api/admin/users/credentials?ids=` | `api::admin_credentials(&ctx, who, ids, canonical_url)` |
   | `GET /api/admin/log?limit=&who=` | `api::admin_log` |
   | `GET /api/admin/parts` | `api::admin_parts(&ctx, who, your_parts_json)` |
   | `POST /api/feedback`, `GET /api/feedback?status=` | `Inbox::create`, `Inbox::list` |
   | `GET/PATCH /api/feedback/{id}`, `GET /api/feedback/{id}/md` | `Inbox::get`, `Inbox::patch`, `Inbox::md` (answer `text/markdown`) |

   Paths are defaults; mount them elsewhere and pass `routes` to the browser clients. A failed `Inbox` call is
   `Fail {status, detail}`: answer `{detail}` with that status.
5. **Add the gate middleware** in front of `/api/*` (order as Clausarium): not API = pass; sign-in off = pass;
   `gate::is_local` = owner; guest = `gate::guest_allows(&GuestRules{get_prefixes: <your read routes>, post_exact:
   [yravg_feedback_core::GUEST_POST]}, ..)` else 403 `gate::TEXT_GUEST`; top / member = `gate::admin_only(&AdminRules{
   prefixes: ["/api/admin", ..yours]}, ..)` 403, then the project check `gate::first_denied_project` 403
   `gate::text_project(p)`, then your own answer filters; no session = 401 `gate::deny_body(401, &gate::text_sign_in(app),
   "share_login")`. Log every request from outside the machine with `log::append(log_file, &log::log_line(..))`, and
   add `gate::security_headers(https)` to every answer.
6. **Data folder.** The access file lives outside every repo, mode 0600 (`store::write_access_file` does this):
   Clausarium uses `~/.config/clausarium/share.json` with `access.log` beside it (`api::files_beside`). The inbox is
   `<private data root>/<user>/_feedback/<id>.json + .md` (`inbox_dir`). Never in a code repo; tests use a temp folder
   and never write the live store.
7. **Browser.** Import `makePeopleAccessPanel`, `makeFeedbackInbox`, `makeSignInPage`, `makeUserChip` and pass your
   React; copy `js/adapters/reference-access-feedback.js` into the app and fill it (app name, canonical URL, session,
   `copyText` with a textarea + `execCommand('copy')` fallback for plain HTTP, storage, projects, AI providers or
   `null`, extra tabs, agent prompt template). Import `@yravg/extensions/ui/access-feedback.css` and map your tokens:
   `--yx-bg, --yx-fg, --yx-muted, --yx-line, --yx-accent, --yx-accent-fg, --yx-bad, --yx-gap, --yx-radius,
   --yx-font-size, --yx-font-size-small` (no raw colours or pixel font sizes in the shared CSS). Show `SignInPage`
   when `needsLogin(status)`; call `noteUnauthorized(status, body)` on every non-ok API answer and listen for
   `SIGNED_OUT_EVENT`.
8. **Screens stay per app (Solvarium rule).** Each panel is a screen of the app with its own permanent number (Solvarium
   `F<n>`, Clausarium `C<n>`: next free number from the app's lock file, never reused), shown in the window title, able
   to open as a floating window, with the favourite star and an `r=<number>` link. That is the app's workspace code; the
   shared parts only render the window's content. Name visible parts with the standard UI parts vocabulary
   (Segmented control, Filter chips, Right pane with a grip, Status bar item, Error banner ...).
9. **Tests to add in the app:** a route test per mounted route (valid, 401, 403 for guest / member, 404 when sign-in
   is off, 404 unknown person / feedback id); a gate test that a spoofed `X-Forwarded-For: 127.0.0.1` from another
   address is not local; a browser test of the real click flow (Add person -> passcode once -> Copy invitation ->
   New passcode -> Disable -> Remove twice; Feedback Open -> Mark fixed with a commit) with 0 page errors; and a check
   that no answer and no log line contains a passcode or a hash.
10. **Migration of existing data.** The access file layout is Clausarium's `share.json` unchanged (`enabled, secret,
    owner, guest, users[]` with `id, name, emails, hash, access, projects, disabled, ai_providers, ai_models,
    passcode_enc, hidden`), and the hash and cookie formats are byte-identical (test
    `passcode_hash_and_session_mac_match_clausarium_format`). So: point the new code at the existing file (or copy it,
    keeping mode 0600 and the `secret`); people keep their passcodes and sessions. Feedback records move as they are
    (same `<id>.json`, the `.md` is rewritten on the next change with the app's name in the first line). An app
    without data starts with `store::new_access_file`.

## Security rules that come with it

- A passcode is shown once (add, reset, new access file) and is never logged or answered again. Only its HMAC hash is
  stored. The one exception is opt-in: if the app's `Crypto` seals an admin copy, `admin_credentials` returns it to the
  admin for the Copy buttons (open decision below).
- People & Access is admin only on the server (404 when off, 403 for anyone but the owner or an admin person) and in
  the browser (anyone else sees one line, no buttons, and the panel makes no admin call).
- Guests (view-only passcode) can send feedback but cannot list, read or change it; the inbox shows them one line and
  no buttons. Members without triage rights (`adapter.canTriage`) see no Mark buttons.
- Local means loopback peer, no tunnel or proxy header and a loopback Host (fail closed). Cookies are HttpOnly,
  SameSite=Lax, Secure over HTTPS; 30 days; resetting or disabling a person signs only them out. 10 wrong passcodes
  per client and per e-mail in 10 minutes = 429. The last active admin cannot be disabled, demoted or removed.
- **No public link (Tailscale Funnel or any tunnel) until the app's own security scan has no open critical or high
  finding.** Clausarium turned Funnel on only after its 01-Dec-2026 scan fix (C1: "local" was spoofable).

## Open gaps and decisions (carried from Clausarium's online-access handoff)

| Gap | Recommendation |
|---|---|
| `admin_credentials` returns a sealed admin copy of passcodes (Clausarium's Copy login / Copy all), which conflicts with "never returned" | Keep it opt-in (default `Crypto` keeps no copy). Owner to decide per app. |
| Clausarium also reads plain `passcodes*.txt` files beside the share file as a fallback for the admin copy | Not ported (plain-text passcodes on disk). Clausarium should drop those files when it adopts this. |
| Login limit is in memory; a restart clears it | Acceptable for one server; persist if an app runs several. |
| No CSRF token (relies on SameSite=Lax) | Add one before any cross-site embedding. |
| Clausarium: the AI composer still shows the cloud model for top / member people although the server forces the local model; the active project is one per machine, not per person; own AI subscription (WorkBuddy) undecided; redaction masks e-mails but not names or phone numbers | App-side; listed so Solvarium does not repeat them. |
| Clausarium: no sign-in test yet by a listed person from outside the country of the server | App-side test. |
| Passcode alphabet: Clausarium used `byte % 31` (small bias); the core uses rejection sampling | Same shape, old passcodes keep working. |
| Feedback inbox: Clausarium cleared the "Marked ..." line right after a Mark (re-open reset it) | Fixed in the shared view. |
