//! Every Screen number rule gives the JS answer from cases/screens-cases.json.

use serde_json::{json, Value};
use std::collections::BTreeMap;
use yravg_screens_core::{check_lock, next_free, norm_number, Board, Screen};

fn cases() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../cases/screens-cases.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("cases file")).expect("cases json")
}

fn text(v: &Value) -> String {
    v.as_str().expect("string").to_string()
}

fn texts(v: &Value) -> Vec<String> {
    v.as_array().expect("array").iter().map(text).collect()
}

#[test]
fn every_screens_case_matches_js() {
    let c = cases();
    let mut n = 0;
    for t in c["normNumber"].as_array().expect("normNumber") {
        assert_eq!(json!(norm_number(&text(&t["in"]))), t["out"], "normNumber {}", t["in"]);
        n += 1;
    }
    for t in c["checkLock"].as_array().expect("checkLock") {
        let i = &t["in"];
        let screens: Vec<Screen> = i["screens"]
            .as_array()
            .expect("screens")
            .iter()
            .map(|s| Screen {
                n: text(&s["n"]),
                name: text(&s["name"]),
                after: s["after"].as_bool().unwrap_or(false),
            })
            .collect();
        let lock: BTreeMap<String, String> = i["lock"]
            .as_object()
            .expect("lock")
            .iter()
            .map(|(k, v)| (k.clone(), text(v)))
            .collect();
        let canvas: Option<Vec<Board>> = i["canvas"].as_array().map(|a| {
            a.iter()
                .map(|b| Board {
                    screen: text(&b["screen"]),
                    title: b["title"].as_str().map(str::to_string),
                })
                .collect()
        });
        let got = check_lock(
            &screens,
            &lock,
            canvas.as_deref(),
            i["contiguous"].as_bool().expect("contiguous"),
        );
        assert_eq!(json!(got), t["out"], "checkLock {i}");
        n += 1;
    }
    for t in c["nextFree"].as_array().expect("nextFree") {
        let i = &t["in"];
        let (nums, lock) = (texts(&i["numbers"]), texts(&i["lock"]));
        let (a, b): (Vec<&str>, Vec<&str>) = (
            nums.iter().map(String::as_str).collect(),
            lock.iter().map(String::as_str).collect(),
        );
        assert_eq!(json!(next_free(&a, &text(&i["letter"]), &b)), t["out"], "nextFree {i}");
        n += 1;
    }
    assert_eq!(n, 43, "expected 43 screens cases, ran {n}");
}
