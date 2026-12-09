//! Every access rule that also exists in JS gives the JS answer from cases/access-feedback-cases.json.

use serde_json::{json, Value};
use yravg_access_core::crypto::is_passcode_shape;
use yravg_access_core::gate::{self, AdminRules, GuestRules};
use yravg_access_core::log::log_limit;
use yravg_access_core::model::{sees_project, valid_user_id, Access};
use yravg_access_core::policy::clean_hidden_basic;
use yravg_access_core::store::norm_emails;

fn cases() -> Value {
    let p = concat!(env!("CARGO_MANIFEST_DIR"), "/../../cases/access-feedback-cases.json");
    serde_json::from_str(&std::fs::read_to_string(p).expect("cases file")).expect("cases json")
}

fn strs(v: &Value) -> Vec<String> {
    v.as_array()
        .map(|a| a.iter().filter_map(Value::as_str).map(str::to_string).collect())
        .unwrap_or_default()
}

fn group<'a>(c: &'a Value, k: &str) -> &'a Vec<Value> {
    c[k].as_array().unwrap_or_else(|| panic!("no group {k}"))
}

#[test]
fn every_access_case_matches_js() {
    let c = cases();
    let mut n = 0;
    for t in group(&c, "userId") {
        assert_eq!(
            json!(valid_user_id(t["in"].as_str().unwrap())),
            t["out"],
            "userId {}",
            t["in"]
        );
        n += 1;
    }
    for t in group(&c, "emails") {
        let got = match norm_emails(&strs(&t["in"])) {
            Ok(e) => json!({"ok": true, "emails": e}),
            Err(e) => json!({"ok": false, "error": e}),
        };
        assert_eq!(got, t["out"], "emails {}", t["in"]);
        n += 1;
    }
    for t in group(&c, "seesProject") {
        let i = &t["in"];
        let a = Access::parse(i["access"].as_str().unwrap()).unwrap();
        assert_eq!(
            json!(sees_project(a, &strs(&i["projects"]), i["id"].as_str().unwrap())),
            t["out"],
            "seesProject {i}"
        );
        n += 1;
    }
    for t in group(&c, "guestAllows") {
        let r = GuestRules {
            get_prefixes: strs(&t["rules"]["get_prefixes"]),
            post_exact: strs(&t["rules"]["post_exact"]),
        };
        let (m, p) = (t["in"][0].as_str().unwrap(), t["in"][1].as_str().unwrap());
        assert_eq!(json!(gate::guest_allows(&r, m, p)), t["out"], "guestAllows {}", t["in"]);
        n += 1;
    }
    for t in group(&c, "adminOnly") {
        let r = AdminRules {
            prefixes: strs(&t["rules"]["prefixes"]),
            exempt: strs(&t["rules"]["exempt"]),
            write_prefixes: strs(&t["rules"]["write_prefixes"]),
        };
        let (m, p) = (t["in"][0].as_str().unwrap(), t["in"][1].as_str().unwrap());
        assert_eq!(json!(gate::admin_only(&r, m, p)), t["out"], "adminOnly {}", t["in"]);
        n += 1;
    }
    for t in group(&c, "logLimit") {
        assert_eq!(json!(log_limit(t["in"].as_str())), t["out"], "logLimit {}", t["in"]);
        n += 1;
    }
    for t in group(&c, "hidden") {
        let known = strs(&t["in"]["known"]);
        let k: Vec<&str> = known.iter().map(String::as_str).collect();
        let got = match clean_hidden_basic(&strs(&t["in"]["list"]), if k.is_empty() { None } else { Some(&k) }) {
            Ok(h) => json!({"ok": true, "hidden": h}),
            Err(e) => json!({"ok": false, "error": e}),
        };
        assert_eq!(got, t["out"], "hidden {}", t["in"]);
        n += 1;
    }
    for t in group(&c, "passcodeShape") {
        assert_eq!(
            json!(is_passcode_shape(t["in"].as_str().unwrap())),
            t["out"],
            "passcodeShape {}",
            t["in"]
        );
        n += 1;
    }
    assert!(n >= 55, "only {n} access cases");
}
