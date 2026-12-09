//! Behaviour tests for the feedback inbox (Clausarium's F307 rules, kept when moved here).

use serde_json::{json, Value};
use std::path::PathBuf;
use yravg_feedback_core::{agent_prompt, inbox_dir, render_md, summary_of, valid_id, Clock, Inbox, Obj};

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("yx-fb-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    d
}

fn obj(v: Value) -> Obj {
    match v {
        Value::Object(o) => o,
        _ => Obj::new(),
    }
}

fn clock(sec: u8, r: u8) -> Clock {
    Clock {
        stamp: format!("20261209-1000{sec:02}"),
        iso: format!("2026-12-09T10:00:{sec:02}+07:00"),
        rand: [0xab, r],
    }
}

#[test]
fn create_list_patch_md_round_trip() {
    let root = tmp("trip");
    let inbox = Inbox::new(inbox_dir(&root, "owner"), "Example");
    let body = obj(
        json!({"markdown": "# Design Feedback\n\n**Feedback:** The Save button is cut off\n",
        "items": [{"sel": "#save"}], "meta": {"screen": "X12", "url": "/x", "console": ["boom"]}}),
    );
    let a = inbox.create(&body, "owner", &clock(1, 1)).unwrap();
    assert_eq!(a["id"], json!("FB-20261209-100001-ab01"));
    assert_eq!(a["status"], json!("open"));
    inbox
        .create(
            &obj(json!({"markdown": "second", "author": "Bo"})),
            "owner",
            &clock(2, 2),
        )
        .unwrap();
    let l = inbox.list(None).unwrap();
    assert_eq!(l["items"][0]["id"], json!("FB-20261209-100002-ab02"), "newest first");
    assert_eq!(l["items"][1]["summary"], json!("The Save button is cut off"));
    assert_eq!(l["items"][1]["items"], json!(1));
    assert_eq!(l["counts"]["open"], json!(2));
    assert_eq!(
        inbox.next_open().unwrap().as_deref(),
        Some("FB-20261209-100001-ab01"),
        "next = oldest open"
    );
    let id = "FB-20261209-100001-ab01";
    let p = inbox
        .patch(
            id,
            &obj(json!({"status": "in_progress", "note": "claimed", "by": "agent"})),
            "owner",
            "t1",
        )
        .unwrap();
    assert_eq!(p["history"].as_array().unwrap().len(), 2);
    inbox
        .patch(
            id,
            &obj(json!({"status": "fixed", "commit": "abc1234", "note": "done"})),
            "owner",
            "t2",
        )
        .unwrap();
    let l2 = inbox.list(Some("fixed")).unwrap();
    assert_eq!(l2["items"].as_array().unwrap().len(), 1);
    assert_eq!(l2["counts"]["fixed"], json!(1));
    let md = inbox.md(id).unwrap();
    assert!(md.starts_with("<!-- Example feedback FB-20261209-100001-ab01 | status: fixed"));
    assert!(md.contains("### Console errors seen before sending\n- boom"));
    assert!(md.contains("### History") && md.contains("abc1234"));
    assert!(std::fs::read_to_string(inbox.dir.join(format!("{id}.md")))
        .unwrap()
        .contains("status: fixed"));
    assert_eq!(inbox.next_open().unwrap().as_deref(), Some("FB-20261209-100002-ab02"));
}

#[test]
fn refusals() {
    let inbox = Inbox::new(tmp("refuse"), "Example");
    let c = clock(3, 3);
    let st = |r: Result<Value, yravg_feedback_core::Fail>| r.unwrap_err().status;
    assert_eq!(st(inbox.create(&obj(json!({"markdown": "  "})), "o", &c)), 400);
    assert_eq!(
        st(inbox.create(&obj(json!({"markdown": "x".repeat(256 * 1024 + 1)})), "o", &c)),
        400
    );
    assert_eq!(
        st(inbox.create(&obj(json!({"markdown": "x", "items": vec![json!(1); 31]})), "o", &c)),
        400
    );
    assert_eq!(
        st(inbox.create(&obj(json!({"markdown": "x", "items": "no"})), "o", &c)),
        400
    );
    assert_eq!(
        st(inbox.create(
            &obj(json!({"markdown": "x", "meta": {"console": vec!["e"; 51]}})),
            "o",
            &c
        )),
        400
    );
    assert_eq!(st(inbox.list(Some("done"))), 400);
    assert_eq!(
        inbox.get("../../etc/passwd").unwrap_err().status,
        404,
        "no paths reach the disk"
    );
    assert_eq!(inbox.get("FB-20261209-100003-ab03").unwrap_err().status, 404);
    inbox.create(&obj(json!({"markdown": "x"})), "o", &c).unwrap();
    let id = "FB-20261209-100003-ab03";
    assert_eq!(st(inbox.patch(id, &obj(json!({"status": "closed"})), "o", "t")), 400);
    assert_eq!(
        st(inbox.patch(id, &obj(json!({"status": "fixed", "commit": "xyz"})), "o", "t")),
        400
    );
    assert_eq!(
        st(inbox.patch(id, &obj(json!({"status": "fixed", "commit": "abc12"})), "o", "t")),
        400
    );
    assert_eq!(
        inbox.list(None).unwrap()["items"].as_array().unwrap().len(),
        1,
        "an empty inbox folder is no error"
    );
}

#[test]
fn ids_summary_and_prompt() {
    assert!(valid_id("FB-20261201-093000-0a1f"));
    assert!(!valid_id("FB-20261201-093000-0A1F"));
    assert!(!valid_id("FB-2026120-093000-0a1f"));
    assert_eq!(summary_of("# T\n**Screen:** x\nplain line"), "plain line");
    assert_eq!(
        summary_of(&format!("**Feedback:** {}", "y".repeat(200)))
            .chars()
            .count(),
        140
    );
    let rec = obj(json!({"id": "FB-1", "status": "open", "markdown": "m"}));
    assert!(render_md(&rec, "App").contains("on screen ? - "));
    let p = agent_prompt(
        "App",
        "FB-1",
        "http://127.0.0.1:9",
        "github.com/org/app",
        "docs/fb.md",
        "bash tools/feedback.sh",
    );
    assert!(p.starts_with("Fix App feedback FB-1.") && p.contains("curl http://127.0.0.1:9/api/feedback/FB-1/md"));
}
