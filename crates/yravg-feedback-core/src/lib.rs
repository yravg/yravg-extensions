//! App-neutral feedback inbox for yravg apps. Moved from Clausarium (`platform/feedback.rs`, screen "Feedback inbox")
//! on 09-Dec-2026. Anyone using the app marks an element, writes what is wrong, and the note lands in the inbox for any
//! agent to pick up, claim, fix and close.
//!
//! Contract (unchanged from Clausarium; the app mounts the routes, see `docs/adopt-access-and-feedback.md`)
//!   Store   <data>/<user>/_feedback/<id>.json + <id>.md (the "Design Feedback" Markdown with a status header).
//!           Never in a code repo. Writes are atomic (temp file + rename). Ids are `FB-YYYYMMDD-HHMMSS-xxxx` (local
//!           time, 4 hex); any other id is a 404 (no paths ever reach the disk).
//!   POST   /api/feedback            {markdown, items?, meta?, author?} -> {id, status:"open", created}
//!                                   400: markdown empty or over 256 KB, items over 30 or not a list, console over 50.
//!   GET    /api/feedback?status=s   {items:[{id, created, status, author, screen, url, summary, items}], counts}
//!                                   newest first; 400 for an unknown status.
//!   GET    /api/feedback/{id}       the full record; 404 unknown.
//!   GET    /api/feedback/{id}/md    text/markdown (paste straight into any agent).
//!   PATCH  /api/feedback/{id}       {status, note?, commit?, by?} -> the record. status in open | in_progress | fixed |
//!                                   wont_fix; commit is 7-40 hex; every change is appended to `history`.
//!   Guests (the view-only passcode) may POST a note but never list, read or change the inbox (access gate rule).
//!
//! No clock and no random source here: the app passes a [`Clock`]. Non-test code never panics, no `unsafe`.
#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

pub type Obj = Map<String, Value>;

/// Inbox states, in the order the filter chips show them.
pub const STATUSES: [&str; 4] = ["open", "in_progress", "fixed", "wont_fix"];
pub const MAX_MD: usize = 256 * 1024;
pub const MAX_ITEMS: usize = 30;
pub const MAX_CONSOLE: usize = 50;
pub const MAX_LINE: usize = 600;
/// The one path a guest may POST to (add it to the gate's guest rules).
pub const GUEST_POST: &str = "/api/feedback";

/// A refusal: HTTP status and a plain-English detail.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Fail {
    pub status: u16,
    pub detail: String,
}

fn fail<T>(status: u16, detail: impl Into<String>) -> Result<T, Fail> {
    Err(Fail {
        status,
        detail: detail.into(),
    })
}

/// Time and randomness for one write, from the app.
#[derive(Clone, Debug)]
pub struct Clock {
    /// Local time `YYYYMMDD-HHMMSS` (for the id).
    pub stamp: String,
    /// Local time `YYYY-MM-DDTHH:MM:SS+HH:MM` (for `created` and history).
    pub iso: String,
    /// Two random bytes (the id's 4 hex).
    pub rand: [u8; 2],
}

/// The inbox folder of a user: `<data>/<user>/_feedback`.
pub fn inbox_dir(data_root: &Path, user: &str) -> PathBuf {
    data_root.join(user).join("_feedback")
}

/// `FB-YYYYMMDD-HHMMSS-xxxx` exactly (also in JS `validId`, checked by cases).
pub fn valid_id(id: &str) -> bool {
    let b = id.as_bytes();
    b.len() == 23
        && id.starts_with("FB-")
        && b[3..11].iter().all(u8::is_ascii_digit)
        && b[11] == b'-'
        && b[12..18].iter().all(u8::is_ascii_digit)
        && b[18] == b'-'
        && b[19..23]
            .iter()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(c))
}

pub fn valid_status(s: &str) -> bool {
    STATUSES.contains(&s)
}

/// Empty, or 7-40 hex characters (also in JS `validCommit`).
pub fn valid_commit(c: &str) -> bool {
    c.is_empty() || ((7..=40).contains(&c.len()) && c.chars().all(|x| x.is_ascii_hexdigit()))
}

/// At most `n` characters; a cut string ends with `…` (also in JS `clip`).
pub fn clip(s: &str, n: usize) -> String {
    if s.chars().count() <= n {
        return s.to_string();
    }
    let mut out: String = s.chars().take(n.saturating_sub(1)).collect();
    out.push('…');
    out
}

fn text_of(o: &Obj, key: &str, max: usize) -> String {
    o.get(key)
        .and_then(Value::as_str)
        .map(|s| clip(s.trim(), max))
        .unwrap_or_default()
}

/// The first `**Feedback:**` line of the Markdown, else its first line that is not a heading or bold label; 140 chars.
pub fn summary_of(md: &str) -> String {
    let found = md
        .lines()
        .find_map(|l| l.trim().strip_prefix("**Feedback:**").map(str::trim))
        .filter(|s| !s.is_empty())
        .or_else(|| {
            md.lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with('#') && !l.starts_with("**"))
        })
        .unwrap_or("");
    clip(found, 140)
}

pub fn new_id(clock: &Clock) -> String {
    format!("FB-{}-{:02x}{:02x}", clock.stamp, clock.rand[0], clock.rand[1])
}

/// The `.md` copy an agent reads: status header + the user's Markdown + console lines + the history.
/// `app` is the app's display name for the first line (Clausarium: "Clausarium").
pub fn render_md(rec: &Obj, app: &str) -> String {
    let g = |k: &str| rec.get(k).and_then(Value::as_str).unwrap_or("");
    let mut out = format!(
        "<!-- {app} feedback {} | status: {} | created: {} | author: {} -->\n",
        g("id"),
        g("status"),
        g("created"),
        g("author")
    );
    let screen = if g("screen").is_empty() { "?" } else { g("screen") };
    out.push_str(&format!(
        "> Feedback **{}** ({}) on screen {} - {}\n\n",
        g("id"),
        g("status"),
        screen,
        g("url")
    ));
    out.push_str(g("markdown"));
    if let Some(Value::Array(lines)) = rec.get("console") {
        if !lines.is_empty() {
            out.push_str("\n\n### Console errors seen before sending\n");
            for l in lines {
                out.push_str(&format!("- {}\n", l.as_str().unwrap_or("")));
            }
        }
    }
    if let Some(Value::Array(h)) = rec.get("history") {
        if h.len() > 1 {
            out.push_str("\n\n### History\n");
            for e in h {
                let f = |k: &str| e.get(k).and_then(Value::as_str).unwrap_or("");
                out.push_str(&format!(
                    "- {} {} {} {} {}\n",
                    f("at"),
                    f("status"),
                    f("by"),
                    f("commit"),
                    f("note")
                ));
            }
        }
    }
    out.push('\n');
    out
}

/// Build a new record from a POST body (pure; nothing is written).
pub fn new_record(body: &Obj, default_author: &str, clock: &Clock) -> Result<Obj, Fail> {
    let md = body.get("markdown").and_then(Value::as_str).unwrap_or("").trim();
    if md.is_empty() {
        return fail(400, "markdown is required");
    }
    if md.len() > MAX_MD {
        return fail(400, "markdown is over 256 KB");
    }
    let items = match body.get("items") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(a)) if a.len() <= MAX_ITEMS => a.clone(),
        Some(Value::Array(_)) => return fail(400, "more than 30 items"),
        Some(_) => return fail(400, "items must be a list"),
    };
    let meta = match body.get("meta") {
        Some(Value::Object(m)) => m.clone(),
        _ => Obj::new(),
    };
    let console: Vec<Value> = match meta.get("console") {
        Some(Value::Array(a)) if a.len() > MAX_CONSOLE => return fail(400, "more than 50 console lines"),
        Some(Value::Array(a)) => a
            .iter()
            .filter_map(Value::as_str)
            .map(|s| json!(clip(s, MAX_LINE)))
            .collect(),
        _ => Vec::new(),
    };
    let author = match text_of(body, "author", 80) {
        a if a.is_empty() => default_author.to_string(),
        a => a,
    };
    let id = new_id(clock);
    let created = clock.iso.clone();
    let mut rec = Obj::new();
    rec.insert("id".into(), json!(id));
    rec.insert("created".into(), json!(created));
    rec.insert("status".into(), json!("open"));
    rec.insert("author".into(), json!(author));
    rec.insert("screen".into(), json!(text_of(&meta, "screen", 40)));
    rec.insert("url".into(), json!(text_of(&meta, "url", 600)));
    rec.insert("viewport".into(), json!(text_of(&meta, "viewport", 40)));
    rec.insert("build".into(), json!(text_of(&meta, "build", 80)));
    rec.insert("summary".into(), json!(summary_of(md)));
    rec.insert("markdown".into(), json!(md));
    rec.insert("items".into(), Value::Array(items));
    rec.insert("console".into(), Value::Array(console));
    rec.insert(
        "history".into(),
        json!([{"at": created, "status": "open", "by": author, "note": "sent from the app", "commit": ""}]),
    );
    Ok(rec)
}

/// Apply a PATCH body to a record (pure): new status, one history entry.
pub fn apply_patch(rec: &mut Obj, body: &Obj, default_by: &str, at: &str) -> Result<(), Fail> {
    let status = body.get("status").and_then(Value::as_str).unwrap_or("");
    if !valid_status(status) {
        return fail(400, "status must be open, in_progress, fixed or wont_fix");
    }
    let commit = text_of(body, "commit", 40);
    if !valid_commit(&commit) {
        return fail(400, "commit must be 7-40 hex characters");
    }
    let by = match text_of(body, "by", 80) {
        b if b.is_empty() => default_by.to_string(),
        b => b,
    };
    rec.insert("status".into(), json!(status));
    let entry = json!({"at": at, "status": status, "by": by, "note": text_of(body, "note", 2000), "commit": commit});
    match rec.get_mut("history") {
        Some(Value::Array(h)) => h.push(entry),
        _ => {
            rec.insert("history".into(), json!([entry]));
        }
    }
    Ok(())
}

/// One list row (what the inbox list shows).
pub fn list_row(rec: &Obj, id: &str) -> Value {
    let pick = |k: &str| rec.get(k).cloned().unwrap_or(json!(""));
    json!({
        "id": id, "created": pick("created"), "status": rec.get("status").and_then(Value::as_str).unwrap_or("open"),
        "author": pick("author"), "screen": pick("screen"), "url": pick("url"), "summary": pick("summary"),
        "items": rec.get("items").and_then(Value::as_array).map_or(0, Vec::len),
    })
}

/// The on-disk inbox of one user.
#[derive(Clone, Debug)]
pub struct Inbox {
    pub dir: PathBuf,
    /// The app's display name for the `.md` header.
    pub app: String,
}

fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), Fail> {
    let Some(dir) = path.parent() else {
        return fail(500, "Feedback folder has no parent");
    };
    let io = |e: std::io::Error| Fail {
        status: 500,
        detail: format!("Could not save feedback: {e}"),
    };
    std::fs::create_dir_all(dir).map_err(io)?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, bytes).map_err(io)?;
    std::fs::rename(&tmp, path).map_err(io)
}

impl Inbox {
    pub fn new(dir: PathBuf, app: &str) -> Inbox {
        Inbox {
            dir,
            app: app.to_string(),
        }
    }

    fn save(&self, rec: &Obj) -> Result<(), Fail> {
        let id = rec.get("id").and_then(Value::as_str).unwrap_or("");
        if !valid_id(id) {
            return fail(500, "Feedback record has a bad id");
        }
        let body = serde_json::to_vec_pretty(&Value::Object(rec.clone())).map_err(|e| Fail {
            status: 500,
            detail: e.to_string(),
        })?;
        write_atomic(&self.dir.join(format!("{id}.json")), &body)?;
        write_atomic(&self.dir.join(format!("{id}.md")), render_md(rec, &self.app).as_bytes())
    }

    /// POST: a new note. Answers `{id, status:"open", created}`.
    pub fn create(&self, body: &Obj, default_author: &str, clock: &Clock) -> Result<Value, Fail> {
        let rec = new_record(body, default_author, clock)?;
        self.save(&rec)?;
        Ok(json!({"id": rec.get("id"), "status": "open", "created": rec.get("created")}))
    }

    /// GET one record; 404 for a bad or unknown id.
    pub fn get(&self, id: &str) -> Result<Obj, Fail> {
        if !valid_id(id) {
            return fail(404, format!("Unknown feedback: {id}"));
        }
        let Ok(text) = std::fs::read_to_string(self.dir.join(format!("{id}.json"))) else {
            return fail(404, format!("Unknown feedback: {id}"));
        };
        match serde_json::from_str::<Value>(&text) {
            Ok(Value::Object(o)) => Ok(o),
            _ => fail(500, format!("Feedback {id} is not valid JSON")),
        }
    }

    /// GET the Markdown copy.
    pub fn md(&self, id: &str) -> Result<String, Fail> {
        self.get(id).map(|r| render_md(&r, &self.app))
    }

    /// GET the list, newest first, with counts per state; `status` filters ("" = all).
    pub fn list(&self, status: Option<&str>) -> Result<Value, Fail> {
        let status = status.filter(|s| !s.is_empty());
        if let Some(s) = status {
            if !valid_status(s) {
                return fail(400, format!("Unknown status: {s}"));
            }
        }
        let mut ids: Vec<String> = std::fs::read_dir(&self.dir)
            .map(|rd| {
                rd.filter_map(|e| e.ok())
                    .filter_map(|e| {
                        e.file_name()
                            .to_str()
                            .and_then(|n| n.strip_suffix(".json"))
                            .map(String::from)
                    })
                    .filter(|n| valid_id(n))
                    .collect()
            })
            .unwrap_or_default();
        ids.sort();
        ids.reverse();
        let mut items = Vec::new();
        let mut counts = Obj::new();
        for s in STATUSES {
            counts.insert(s.into(), json!(0));
        }
        for id in ids {
            let Ok(rec) = self.get(&id) else { continue };
            let st = rec.get("status").and_then(Value::as_str).unwrap_or("open").to_string();
            if let Some(n) = counts.get_mut(&st) {
                *n = json!(n.as_u64().unwrap_or(0) + 1);
            }
            if status.is_some_and(|s| s != st) {
                continue;
            }
            items.push(list_row(&rec, &id));
        }
        Ok(json!({"items": items, "counts": counts}))
    }

    /// PATCH: change the state, append history.
    pub fn patch(&self, id: &str, body: &Obj, default_by: &str, at: &str) -> Result<Value, Fail> {
        let mut rec = self.get(id)?;
        apply_patch(&mut rec, body, default_by, at)?;
        self.save(&rec)?;
        Ok(Value::Object(rec))
    }

    /// The oldest open note (what `feedback.sh next` picks).
    pub fn next_open(&self) -> Result<Option<String>, Fail> {
        let v = self.list(Some("open"))?;
        Ok(v.get("items")
            .and_then(Value::as_array)
            .and_then(|a| a.last())
            .and_then(|r| r.get("id"))
            .and_then(Value::as_str)
            .map(str::to_string))
    }
}

/// The text an agent gets from "Copy agent prompt". `repo`, `handoff` and `cli` come from the app's adapter.
pub fn agent_prompt(app: &str, id: &str, api_base: &str, repo: &str, handoff: &str, cli: &str) -> String {
    [
        format!("Fix {app} feedback {id}."),
        format!("Repo {repo} (branch main). Read AGENTS.md, then {handoff}."),
        format!("Get the note: {cli} show {id}   (or curl {api_base}/api/feedback/{id}/md)"),
        format!("Claim it: {cli} claim {id} \"<your agent name>\""),
        format!(
            "Fix it with the Fix & Verify rule (gates + live proof), push, deploy, then: {cli} fixed {id} <commit> \"<what changed>\""
        ),
    ]
    .join("\n")
}
