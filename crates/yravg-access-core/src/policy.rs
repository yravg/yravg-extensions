//! What differs per app: hidden parts (Clausarium's "confidential parts"), templates (presets), the local AI provider.

use crate::model::Access;

/// A template for a new person: access level plus hidden parts (Clausarium: procurement, planning, ...).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Preset {
    pub id: String,
    pub label: String,
    pub access: Access,
    pub hidden: Vec<String>,
}

/// The app's rules on top of the neutral core.
pub trait Policy {
    /// Check and normalise a hidden-parts list. Default: [`clean_hidden_basic`] (any part id).
    fn clean_hidden(&self, hidden: &[String]) -> Result<Vec<String>, String> {
        clean_hidden_basic(hidden, None)
    }
    /// Templates offered in the panel's Template select.
    fn presets(&self) -> Vec<Preset> {
        Vec::new()
    }
    /// Provider id a non-admin person is held to when no providers are ticked (Clausarium: `hermes_local`).
    fn local_ai(&self) -> &str {
        "local"
    }
}

/// A policy from plain data: a list of known parts (empty = any) and presets.
#[derive(Clone, Debug, Default)]
pub struct BasicPolicy {
    pub parts: Vec<String>,
    pub presets: Vec<Preset>,
    pub local_ai: String,
}

impl Policy for BasicPolicy {
    fn clean_hidden(&self, hidden: &[String]) -> Result<Vec<String>, String> {
        let known: Vec<&str> = self.parts.iter().map(String::as_str).collect();
        clean_hidden_basic(hidden, if known.is_empty() { None } else { Some(&known) })
    }
    fn presets(&self) -> Vec<Preset> {
        self.presets.clone()
    }
    fn local_ai(&self) -> &str {
        if self.local_ai.is_empty() {
            "local"
        } else {
            &self.local_ai
        }
    }
}

fn part_token(s: &str) -> bool {
    (1..=40).contains(&s.len())
        && s.bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_' || b == b'-')
}

/// `part` hides it on every project, `part@project` on one project. Lowercased, trimmed, de-duplicated; a `part@x`
/// is dropped when plain `part` is also there (as Clausarium's panel does). Unknown parts are refused when `known`
/// is given.
pub fn clean_hidden_basic(hidden: &[String], known: Option<&[&str]>) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = Vec::new();
    for raw in hidden {
        let h = raw.trim().to_ascii_lowercase();
        if h.is_empty() || h == "none" {
            continue;
        }
        let (part, proj) = match h.split_once('@') {
            Some((p, x)) => (p, Some(x)),
            None => (h.as_str(), None),
        };
        if !part_token(part) || proj.is_some_and(|x| !part_token(x)) {
            return Err(format!("bad hidden part {h:?}: use part or part@project"));
        }
        if known.is_some_and(|k| !k.contains(&part)) {
            return Err(format!("unknown hidden part {part:?}"));
        }
        if !out.contains(&h) {
            out.push(h);
        }
    }
    let plain: Vec<String> = out.iter().filter(|h| !h.contains('@')).cloned().collect();
    out.retain(|h| match h.split_once('@') {
        Some((p, _)) => !plain.iter().any(|x| x == p),
        None => true,
    });
    Ok(out)
}
