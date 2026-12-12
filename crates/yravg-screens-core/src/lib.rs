//! Screen number rules shared by yravg apps with canvas boards: how a typed number is spelled, whether a screen list
//! agrees with its lock file, and which number comes next. Rust twin of `normNumber`, `checkLock` and `nextFree` in
//! `js/canvas/screens.js`; both answer the cases in `cases/screens-cases.json`.

#![forbid(unsafe_code)]
#![deny(clippy::unwrap_used, clippy::expect_used, clippy::panic)]

use std::collections::{BTreeMap, BTreeSet};

/// One registered screen: its permanent number, its English name and whether it was built after the canvas.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Screen {
    /// The permanent Screen number, such as `F08`.
    pub n: String,
    /// The screen name (empty means it has no name).
    pub name: String,
    /// True when the screen was built after the canvas and so has no board.
    pub after: bool,
}

/// One canvas board: the screen it belongs to and, when known, its title.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Board {
    /// The Screen number the board stands for.
    pub screen: String,
    /// The board title, when the canvas gives one.
    pub title: Option<String>,
}

/// True when `n` is a canonical Screen number: one capital ASCII letter and two or three ASCII digits, with no
/// spare leading zero (F01-F09, F10-F999; not F00, F001 or F010, which would be a second spelling of a number).
pub fn valid_number(n: &str) -> bool {
    let b = n.as_bytes();
    let Some((first, digits)) = b.split_first() else {
        return false;
    };
    if !first.is_ascii_uppercase() || !digits.iter().all(u8::is_ascii_digit) {
        return false;
    }
    match digits {
        [b'0', d] => *d != b'0',
        [a, _] | [a, _, _] => *a != b'0',
        _ => false,
    }
}

/// Whitespace as JavaScript sees it (`trim` and `\s`): Unicode white space without U+0085 (NEL), plus the byte
/// order mark.
fn is_space(c: char) -> bool {
    (c.is_whitespace() && c != '\u{85}') || c == '\u{feff}'
}

/// A typed number in any spelling people use (`F8`, `f08`, ` u4 `, `C123`) turned into its canonical form.
/// Returns an empty string when the text is not a number.
pub fn norm_number(q: &str) -> String {
    let t = q.trim_matches(is_space);
    let mut chars = t.chars();
    let Some(letter) = chars.next().filter(char::is_ascii_alphabetic) else {
        return String::new();
    };
    let rest = chars.as_str().trim_start_matches(is_space);
    if rest.is_empty() || !rest.bytes().all(|b| b.is_ascii_digit()) {
        return String::new();
    }
    // Leading zeros are dropped, but one zero is kept when nothing else is left (the regex gives it back).
    let stripped = rest.trim_start_matches('0');
    let digits = if stripped.is_empty() { "0" } else { stripped };
    if digits.len() > 3 {
        return String::new();
    }
    let n = format!("{}{:0>2}", letter.to_ascii_uppercase(), digits);
    if valid_number(&n) {
        n
    } else {
        String::new()
    }
}

/// The screen with number `n` (compared in capitals), if any.
fn by_number<'a>(screens: &'a [Screen], n: &str) -> Option<&'a Screen> {
    let up = n.to_uppercase();
    screens.iter().find(|s| s.n == up)
}

/// The numeric part of a valid Screen number.
fn digits_of(n: &str) -> u32 {
    n.get(1..).and_then(|d| d.parse().ok()).unwrap_or(0)
}

/// The lock check: every problem as one line, in a fixed order. An empty list means the screens pass.
/// `lock` maps number to locked name (visited in sorted order); `canvas` is the list of canvas boards when there is
/// one; `contiguous` asks that each series runs 01, 02, 03 ... with no gap.
pub fn check_lock(
    screens: &[Screen],
    lock: &BTreeMap<String, String>,
    canvas: Option<&[Board]>,
    contiguous: bool,
) -> Vec<String> {
    let mut errs = Vec::new();
    let mut seen = BTreeSet::new();
    for s in screens {
        if !valid_number(&s.n) {
            errs.push(format!("bad number {}", s.n));
        } else if seen.contains(&s.n) {
            errs.push(format!("duplicate {}", s.n));
        }
        seen.insert(s.n.clone());
        if s.name.is_empty() {
            errs.push(format!("{} has no name", s.n));
        }
    }
    for (n, locked) in lock {
        match by_number(screens, n) {
            None => errs.push(format!("{n} was removed (a locked number stays)")),
            Some(s) if &s.name != locked => errs.push(format!("{n} was renamed (lock: {locked})")),
            Some(_) => {}
        }
    }
    for s in screens {
        if valid_number(&s.n) && !lock.contains_key(&s.n) {
            errs.push(format!("{} is not in the lock file", s.n));
        }
    }
    if contiguous {
        let ok: Vec<&str> = screens
            .iter()
            .map(|s| s.n.as_str())
            .filter(|n| valid_number(n))
            .collect();
        let letters: BTreeSet<char> = ok.iter().filter_map(|n| n.chars().next()).collect();
        for g in letters {
            let nums: BTreeSet<u32> = ok.iter().filter(|n| n.starts_with(g)).map(|n| digits_of(n)).collect();
            let gap = nums.iter().enumerate().find(|(k, v)| u64::from(**v) != *k as u64 + 1);
            if let Some((i, _)) = gap {
                errs.push(format!("{g} series has a gap at {g}{:02}", i + 1));
            }
        }
    }
    if let Some(boards) = canvas {
        let mut on = BTreeSet::new();
        for b in boards {
            on.insert(b.screen.as_str());
            let Some(s) = by_number(screens, &b.screen) else {
                errs.push(format!("{} is a canvas board with no screen", b.screen));
                continue;
            };
            if let Some(t) = &b.title {
                if &s.name != t {
                    errs.push(format!("{} name differs from its board (board: {t})", b.screen));
                }
            }
        }
        for s in screens {
            if !on.contains(s.n.as_str()) && !s.after {
                errs.push(format!("{} is not on the canvas: mark it after: true", s.n));
            }
        }
    }
    errs
}

/// The next free number in a series: one above the highest ever used among `numbers` and `lock_numbers`
/// (numbers of another letter or not valid are ignored), so a number is never reused. Empty when the series is full.
pub fn next_free(numbers: &[&str], letter: &str, lock_numbers: &[&str]) -> String {
    let up = letter.to_uppercase();
    let highest = numbers
        .iter()
        .chain(lock_numbers.iter())
        .filter(|n| valid_number(n) && n.get(..1) == Some(up.as_str()))
        .map(|n| digits_of(n))
        .max()
        .unwrap_or(0);
    let n = format!("{up}{:02}", highest.saturating_add(1));
    if valid_number(&n) {
        n
    } else {
        String::new()
    }
}
