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

/// The files one of `COMMANDS` writes, with `extra` arguments after its own.
fn files(command: &[&str], name: &str, extra: &[&str]) -> Vec<Vec<u8>> {
    let (stem, melody) = (tmp(name), tmp(&format!("{name}-melody.json")));
    std::fs::write(&melody, MELODY).unwrap();
    let mut args: Vec<String> = command.iter().map(|a| a.replace("OUT", &stem).replace("MELODY", &melody)).collect();
    args.extend(extra.iter().map(|a| a.to_string()));
    let out = run(&args.iter().map(String::as_str).collect::<Vec<_>>());
    assert!(out.status.success(), "{args:?}: {}", String::from_utf8_lossy(&out.stderr));
    let written: &[&str] = if command[0] == "render" { &["wav", "json", "tele"] } else { &["wav"] };
    written.iter().map(|ext| std::fs::read(format!("{stem}.{ext}")).unwrap()).collect()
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

#[test]
fn classic_refuses_a_melody_it_would_sing_wrongly() {
    let melody = tmp("foreign.json");
    for extra in [
        r#""lyrics": "la", "lang": "es""#,
        r#""lyrics": "la", "lang": "es", "dialect": "castellano""#,
        r#""syllables": [{"text": "na", "onset": [{"ipa": "n"}], "nucleus": {"ipa": "a"}, "coda": []}]"#,
        r#""lyrics": "да""#,
        r#""lyrics": "나""#,
        r#""lyrics": "な""#,
        r#""lyrics": "你""#,
        r#""lyrics": "nǐ hǎo""#,
    ] {
        std::fs::write(&melody, format!(r#"{{"bpm": 120, "notes": [[60, 1]], {extra}}}"#)).unwrap();
        for command in [&["render", "notes", &melody, &tmp("foreign")][..], &["sing", &tmp("foreign.wav"), "--melody", &melody]] {
            let out = run(command);
            let e = String::from_utf8_lossy(&out.stderr);
            assert!(!out.status.success() && e.contains("use --voice natural"), "{command:?} {extra}: {e}");
        }
    }
    // still English, and sung before the merge: accents, an explicit "en", an English "dialect", nulls
    for extra in [r#""lyrics": "naïve café""#, r#""lyrics": "hello", "lang": "en", "dialect": "us""#, r#""lyrics": "hello", "lang": null, "syllables": null"#] {
        std::fs::write(&melody, format!(r#"{{"bpm": 120, "notes": [[60, 1], [62, 1]], {extra}}}"#)).unwrap();
        let out = run(&["render", "notes", &melody, &tmp("english")]);
        let e = String::from_utf8_lossy(&out.stderr);
        assert!(!e.contains("--voice"), "{extra}: {e}");
    }
}
