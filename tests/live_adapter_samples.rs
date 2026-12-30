use std::collections::BTreeSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use engram::anchor::fingerprint_anchor_hashes;
use engram::index::SqliteIndex;
use engram::index::lineage::LINK_THRESHOLD_DEFAULT;
use engram::query::{ExplainTraversal, explain_by_anchor};
use engram::tape::adapters::{
    claude_jsonl_to_tape_jsonl, codex_jsonl_to_tape_jsonl, gemini_json_to_tape_jsonl,
    openclaw_jsonl_to_tape_jsonl,
};
use engram::tape::event::TapeEventData;
use engram::tape::parse_jsonl_events;

fn live_sample_path(variable: &str) -> PathBuf {
    PathBuf::from(env::var_os(variable).unwrap_or_else(|| panic!("set {variable} to a sample file")))
}

fn collect_winnow_anchors(events: &[engram::tape::TapeEventAt]) -> BTreeSet<String> {
    let mut anchors = BTreeSet::new();

    for item in events {
        match &item.event.data {
            TapeEventData::CodeRead(read) => {
                if let Some(text) = read.text.as_deref() {
                    anchors.extend(fingerprint_anchor_hashes(text));
                } else {
                    anchors.extend(
                        read.anchor_hashes
                            .iter()
                            .filter(|anchor| anchor.starts_with("winnow:"))
                            .cloned(),
                    );
                }
            }
            TapeEventData::CodeEdit(edit) => {
                if let Some(text) = edit.before_text.as_deref() {
                    anchors.extend(fingerprint_anchor_hashes(text));
                } else {
                    anchors.extend(
                        edit.before_anchor_hashes
                            .iter()
                            .filter(|anchor| anchor.starts_with("winnow:"))
                            .cloned(),
                    );
                }
                if let Some(text) = edit.after_text.as_deref() {
                    anchors.extend(fingerprint_anchor_hashes(text));
                } else {
                    anchors.extend(
                        edit.after_anchor_hashes
                            .iter()
                            .filter(|anchor| anchor.starts_with("winnow:"))
                            .cloned(),
                    );
                }
            }
            TapeEventData::SpanLink(_)
            | TapeEventData::Meta(_)
            | TapeEventData::Textual(_)
            | TapeEventData::Gap(_)
            | TapeEventData::Other { .. } => {}
        }
    }

    anchors
}

fn assert_live_sample_has_winnow_evidence<E, F>(label: &str, path: &Path, convert: F)
where
    E: std::fmt::Display,
    F: Fn(&str) -> Result<String, E>,
{
    assert!(
        path.exists(),
        "expected live sample to exist for {label}: {}",
        path.display()
    );

    let input = fs::read_to_string(path).expect("live sample should load");
    let normalized = convert(&input).unwrap_or_else(|err| {
        panic!(
            "adapter should parse {label} live sample {}: {err}",
            path.display()
        )
    });
    let events = parse_jsonl_events(&normalized).expect("normalized tape jsonl should parse");
    let winnow_anchors = collect_winnow_anchors(&events);

    assert!(
        !winnow_anchors.is_empty(),
        "expected {label} live sample to emit at least one winnow anchor"
    );

    let index = SqliteIndex::open_in_memory().expect("in-memory sqlite");
    index
        .ingest_tape_events(label, &events, LINK_THRESHOLD_DEFAULT)
        .expect("ingest should succeed");

    let evidence_rows: usize = winnow_anchors
        .iter()
        .map(|anchor| {
            index
                .evidence_for_anchor(anchor)
                .expect("evidence query should succeed")
                .len()
        })
        .sum();

    assert!(
        evidence_rows > 0,
        "expected {label} live sample to store evidence rows for winnow anchors"
    );

    let explain = explain_by_anchor(
        &index,
        &[winnow_anchors
            .iter()
            .next()
            .expect("sample anchor")
            .to_string()],
        ExplainTraversal::default(),
        true,
    )
    .expect("explain should succeed");
    assert!(
        !explain.direct.is_empty(),
        "expected {label} live sample explain query to return at least one direct hit"
    );
}

fn assert_live_sample_parses_without_crash<E, F>(label: &str, path: &Path, convert: F)
where
    E: std::fmt::Display,
    F: Fn(&str) -> Result<String, E>,
{
    assert!(
        path.exists(),
        "expected live sample to exist for {label}: {}",
        path.display()
    );

    let input = fs::read_to_string(path).expect("live sample should load");
    let normalized = convert(&input).unwrap_or_else(|err| {
        panic!(
            "adapter should parse {label} live sample {}: {err}",
            path.display()
        )
    });
    let events = parse_jsonl_events(&normalized).expect("normalized tape jsonl should parse");

    let index = SqliteIndex::open_in_memory().expect("in-memory sqlite");
    index
        .ingest_tape_events(label, &events, LINK_THRESHOLD_DEFAULT)
        .expect("ingest should succeed");
}

#[test]
#[ignore = "set ENGRAM_CLAUDE_LIVE_SAMPLE to a local sample file"]
fn claude_live_sample_yields_winnow_evidence_rows() {
    let path = live_sample_path("ENGRAM_CLAUDE_LIVE_SAMPLE");
    assert_live_sample_has_winnow_evidence("claude-live", &path, claude_jsonl_to_tape_jsonl);
}

#[test]
#[ignore = "set ENGRAM_CODEX_LIVE_SAMPLE to a local sample file"]
fn codex_live_sample_yields_winnow_evidence_rows() {
    let path = live_sample_path("ENGRAM_CODEX_LIVE_SAMPLE");
    assert_live_sample_has_winnow_evidence("codex-live", &path, codex_jsonl_to_tape_jsonl);
}

#[test]
#[ignore = "set ENGRAM_OPENCLAW_LIVE_SAMPLE to a local sample file"]
fn openclaw_live_sample_yields_winnow_evidence_rows() {
    let path = live_sample_path("ENGRAM_OPENCLAW_LIVE_SAMPLE");
    assert_live_sample_has_winnow_evidence("openclaw-live", &path, openclaw_jsonl_to_tape_jsonl);
}

#[test]
#[ignore = "set ENGRAM_GEMINI_LIVE_SAMPLE to a local sample file"]
fn gemini_live_sample_parses_without_crash() {
    let path = live_sample_path("ENGRAM_GEMINI_LIVE_SAMPLE");
    assert_live_sample_parses_without_crash("gemini-live", &path, gemini_json_to_tape_jsonl);
}
