//! `--voice classic|natural` on `speak`, `sing` and `render notes`. Classic, the default, is the
//! fork's engine from before it merged upstream, and its output is pinned here byte for byte.

use std::process::{Command, Output};

const MELODY: &str = r#"{"bpm": 120, "lyrics": "Hel-lo moon", "notes": [[60, 1], [62, 1], [0, 1], [64, 2]]}"#;
const COMMANDS: [&[&str]; 3] = [
    &["speak", "OUT.wav", "--text", "Five thousand dollars.", "--body", "female"],
    &["sing", "OUT.wav", "--melody", "MELODY", "--body", "child"],
    &["render", "notes", "MELODY", "OUT", "male", "--artic", "OUT.json", "--tele", "OUT.tele"],
];

fn tmp(name: &str) -> String {
    format!("{}/voices-{name}", env!("CARGO_TARGET_TMPDIR"))
}

fn run(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_chimera")).args(args).output().expect("run chimera")
}

/// What one of `COMMANDS` prints and the files it writes, with `extra` arguments after its own.
fn render(command: &[&str], name: &str, extra: &[&str]) -> (Vec<u8>, Vec<Vec<u8>>) {
    let (stem, melody) = (tmp(name), tmp(&format!("{name}-melody.json")));
    std::fs::write(&melody, MELODY).unwrap();
    let mut args: Vec<String> = command.iter().map(|a| a.replace("OUT", &stem).replace("MELODY", &melody)).collect();
    args.extend(extra.iter().map(|a| a.to_string()));
    let out = run(&args.iter().map(String::as_str).collect::<Vec<_>>());
    assert!(out.status.success(), "{args:?}: {}", String::from_utf8_lossy(&out.stderr));
    let written: &[&str] = if command[0] == "render" { &["wav", "json", "tele"] } else { &["wav"] };
    (out.stdout, written.iter().map(|ext| std::fs::read(format!("{stem}.{ext}")).unwrap()).collect())
}

fn files(command: &[&str], name: &str, extra: &[&str]) -> Vec<Vec<u8>> {
    render(command, name, extra).1
}

/// FNV-1a, 64 bits.
fn hash(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ *b as u64).wrapping_mul(0x100_0000_01b3))
}

#[test]
fn the_default_is_classic_and_classic_is_not_natural() {
    for (i, command) in COMMANDS.iter().enumerate() {
        let default = files(command, &format!("default-{i}"), &[]);
        let classic = files(command, &format!("classic-{i}"), &["--voice", "classic"]);
        let natural = files(command, &format!("natural-{i}"), &["--voice", "natural"]);
        assert!(default == classic, "{command:?}: the default is not classic");
        assert!(classic[0] != natural[0], "{command:?}: classic sounds like natural");
    }
}

/// The hashes are of what the CLI at a7aeba5 (the commit Cargo.toml pins) wrote. They hold on any
/// platform: the engine takes its transcendental math from a pinned libm, and the rest is IEEE.
/// A failure means classic changed, which it never should: fix the cause, not the hash.
#[test]
fn classic_is_byte_for_byte_the_fork_before_the_merge() {
    let want: [&[u64]; 3] = [&[0x209883a16229309e], &[0x959d5861ce6ae55a], &[0x9aff4fd2b1e87631, 0x57507d11ee4d0920, 0x9043a3b92a992f1e]];
    for (i, (command, want)) in COMMANDS.iter().zip(want).enumerate() {
        let mut got = files(command, &format!("pinned-{i}"), &[]);
        if let Some(artic) = got.get_mut(1) {
            // only the frames: the order of the file's keys is a serde_json feature that
            // chimera-wasm turns on when the whole workspace is built
            let j: serde_json::Value = serde_json::from_slice(artic).unwrap();
            *artic = j["frames"].to_string().into_bytes();
        }
        let got: Vec<u64> = got.iter().map(|f| hash(f)).collect();
        assert_eq!(got, want, "{command:?}");
    }
}

/// The mouth and word timings `speak` and `sing` print, as the CLI at a7aeba5 printed them (hashed
/// without the objects' keys, whose order depends on the build, as above).
#[test]
fn classic_prints_the_mouth_and_words_it_did_before_the_merge() {
    for (command, want) in COMMANDS.iter().zip([0x93630853523337de, 0xec8a0972c6baacd7]) {
        let j: serde_json::Value = serde_json::from_slice(&render(command, &format!("mouth-{}", command[0]), &[]).0).unwrap();
        let (m, c) = (&j["mouth"], &j["mouth"]["channels"]);
        let printed = serde_json::json!([m["rate"], m["shapes"], m["track"], c["open"], c["round"], c["spread"], j["words"]]);
        assert_eq!(hash(printed.to_string().as_bytes()), want, "{command:?}: {printed}");
    }
}

#[test]
fn the_dictionary_classic_reads_is_the_one_it_had_before_the_merge() {
    let gz = std::fs::File::open(concat!(env!("CARGO_MANIFEST_DIR"), "/../../public/data/cmudict.txt.gz")).unwrap();
    let mut text = Vec::new();
    std::io::Read::read_to_end(&mut flate2::read::GzDecoder::new(gz), &mut text).unwrap();
    assert_eq!(
        hash(&text),
        0xf2dce0f991ca4513,
        "public/data/cmudict.txt.gz changed, and the classic voice reads it: give classic its own copy of the \
         dictionary at a7aeba5 (crates/chimera-cli/src/classic.rs, `g2p`) and check that copy here"
    );
}

#[test]
fn the_voice_flag_is_read_like_the_other_flags() {
    // the last one wins
    for (i, command) in COMMANDS.iter().enumerate() {
        let twice = files(command, &format!("twice-{i}"), &["--voice", "natural", "--voice", "classic"]);
        assert!(twice == files(command, &format!("once-{i}"), &[]), "{command:?}");
    }
    // a text may be "--voice", as before the merge
    let out = run(&["speak", &tmp("text.wav"), "--text", "--voice"]);
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    // render notes ignored a flag it didn't know, so `--voice=natural` sang classic
    let melody = tmp("flags.json");
    std::fs::write(&melody, MELODY).unwrap();
    for flag in ["--voice=natural", "--vioce"] {
        let out = run(&["render", "notes", &melody, &tmp("flags"), "male", flag]);
        assert!(!out.status.success() && String::from_utf8_lossy(&out.stderr).contains(&format!("unknown flag {flag}")), "{flag}");
    }
}

#[test]
fn an_unknown_voice_is_refused_with_the_choices() {
    for command in COMMANDS {
        for voice in [&["--voice", "robot"][..], &["--voice"]] {
            let out = run(&[command, voice].concat());
            let e = String::from_utf8_lossy(&out.stderr);
            assert!(!out.status.success() && e.contains("classic") && e.contains("natural"), "{command:?} {voice:?}: {e}");
        }
    }
}

/// Runs a melody of a note or two through `render notes` and `sing` in a voice: what each printed on
/// stderr, or nothing if it sang.
fn errors(name: &str, notes: &str, extra: &str, voice: &str) -> [String; 2] {
    let (melody, out) = (tmp(&format!("{name}.json")), tmp(name));
    std::fs::write(&melody, format!(r#"{{"bpm": 120, "notes": {notes}, {extra}}}"#)).unwrap();
    [&["render", "notes", &melody, &out, "male"][..], &["sing", &out, "--melody", &melody]].map(|command| {
        let out = run(&[command, &["--voice", voice]].concat());
        let e = String::from_utf8_lossy(&out.stderr).to_string();
        assert_eq!(out.status.success(), e.is_empty(), "{command:?} {extra}: {e}");
        e
    })
}

#[test]
fn a_melody_a_voice_would_sing_wrongly_is_refused() {
    // fields only render notes reads, and only with natural; sing has no lexicon for characters
    for extra in [
        r#""lyrics": "la", "lang": "es""#,
        r#""lyrics": "la", "lang": "es", "dialect": "castellano""#,
        r#""lyrics": "la", "syllables": [{"text": "na", "onset": [{"ipa": "n"}], "nucleus": {"ipa": "a"}, "coda": []}]"#,
        r#""lyrics": "你""#,
    ] {
        let [notes, sing] = errors("foreign", "[[60, 1]]", extra, "classic");
        assert!(notes.contains("use --voice natural"), "{extra}: {notes}");
        assert!(sing.contains("use render notes --voice natural"), "{extra}: {sing}");
        let [notes, sing] = errors("foreign", "[[60, 1]]", extra, "natural");
        assert_eq!(notes, "", "{extra}");
        assert!(sing.contains("use render notes --voice natural"), "{extra}: {sing}");
    }
    // lyrics in the other scripts, which natural reads in both commands
    for (lyrics, notes) in [("да", "[[60, 1]]"), ("나", "[[60, 1]]"), ("な", "[[60, 1]]"), ("nǐ hǎo", "[[60, 1], [62, 1]]")] {
        let extra = format!(r#""lyrics": "{lyrics}""#);
        for e in errors("foreign", notes, &extra, "classic") {
            assert!(e.contains("use --voice natural"), "{lyrics}: {e}");
        }
        assert_eq!(errors("foreign", notes, &extra, "natural"), ["", ""], "{lyrics}");
    }
}

#[test]
fn classic_still_sings_the_english_melodies_it_sang_before_the_merge() {
    for extra in [
        r#""lyrics": "naïve""#,
        r#""lyrics": "hello", "lang": "en", "dialect": "us""#,
        r#""lyrics": "hello", "lang": "en-US""#,
        r#""lyrics": "hello", "lang": null, "syllables": null"#,
    ] {
        assert_eq!(errors("english", "[[60, 1], [62, 1]]", extra, "classic"), ["", ""], "{extra}");
    }
}
