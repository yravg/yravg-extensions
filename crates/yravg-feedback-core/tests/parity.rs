//! Every feedback rule that also exists in JS gives the JS answer from cases/access-feedback-cases.json.

use serde_json::{json, Value};
use yravg_feedback_core::{clip, summary_of, valid_commit, valid_id, valid_status};

fn cases() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../cases/access-feedback-cases.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("cases file")).expect("cases json")
}

#[test]
fn every_feedback_case_matches_js() {
    let c = cases();
    let mut n = 0;
    let s = |v: &Value| v.as_str().unwrap().to_string();
    for (k, f) in [
        ("fbId", valid_id as fn(&str) -> bool),
        ("fbStatus", valid_status),
        ("fbCommit", valid_commit),
    ] {
        for t in c[k].as_array().unwrap() {
            assert_eq!(json!(f(&s(&t["in"]))), t["out"], "{k} {}", t["in"]);
            n += 1;
        }
    }
    for t in c["fbClip"].as_array().unwrap() {
        let got = clip(&s(&t["in"]["s"]), t["in"]["n"].as_u64().unwrap() as usize);
        assert_eq!(json!(got), t["out"], "fbClip {}", t["in"]);
        n += 1;
    }
    for t in c["fbSummary"].as_array().unwrap() {
        assert_eq!(json!(summary_of(&s(&t["in"]))), t["out"], "fbSummary {:?}", t["in"]);
        n += 1;
    }
    assert!(n >= 30, "only {n} feedback cases");
}
