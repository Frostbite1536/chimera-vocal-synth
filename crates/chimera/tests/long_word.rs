//! One very long word gets its durations in linear time (#244). The Klatt durations scanned to the
//! word's end from every vowel to learn whether it was the word's last, so a word of n vowels cost
//! n²/2 steps: "ba" × 50 000 typed into Speak froze the page. The 200 000 letters here took 4.7 s
//! before the fix and 0.01 s after (one desktop core, the test profile).
use chimera::phonetics::Segment;
use chimera::phonetics::durations::{SegInfo, klatt_durations};
use chimera::phonetics::turkish;
use std::time::Instant;

#[test]
fn a_200k_letter_word_gets_its_durations_in_well_under_a_second() {
    let mut segs: Vec<Segment> = (0..200_000).map(|i| Segment { ipa: if i % 2 == 0 { "b" } else { "a" }.into(), ..Default::default() }).collect();
    segs.last_mut().unwrap().word_end = Some(true);
    let t = Instant::now();
    let durs = klatt_durations(&segs, |s| SegInfo { vowel: s.ipa == "a", ..Default::default() });
    let took = t.elapsed().as_secs_f64();
    eprintln!("durations for {} segments in {:.3} s", durs.len(), took);
    assert_eq!(durs.len(), segs.len());
    assert!(took < 1.0, "a 200 000-letter word took {took:.2} s");
}

/// A word that must take well under a second to read; before the fix it took many seconds.
fn read_fast(what: &str, letters: usize, read: impl FnOnce() -> usize) {
    let t = Instant::now();
    let n = read();
    let took = t.elapsed().as_secs_f64();
    eprintln!("{what}: {n} out of {letters} letters in {took:.3} s");
    assert!(n > 0 && took < 1.0, "{what}: {letters} letters took {took:.2} s");
}

/// Turkish fronts k, g and l by the nearest vowel, which was looked for from every consonant: a
/// word of n consonants cost n² steps (#249).
#[test]
fn a_200k_consonant_turkish_word_is_read_in_well_under_a_second() {
    let typed = "k".repeat(200_000) + "e";
    read_fast("k… + e", 200_001, || turkish::word(&typed, true).len());
    let fronted = turkish::word("kpkte", true);
    assert_eq!(fronted[0].ipa, turkish::word("ke", true)[0].ipa, "a word-initial cluster is fronted by the first vowel after it");
}

/// The search for a pre-stressing suffix copied the rest of the word at every m, and looked for a
/// vowel from the word's start at every suffix it found (#249).
#[test]
fn a_200k_letter_turkish_word_full_of_m_is_stressed_in_well_under_a_second() {
    for (what, typed) in [("m… + a", "m".repeat(200_000) + "a"), ("ma…", "ma".repeat(100_000)), ("m… + amaz…", "m".repeat(100_000) + &"amaz".repeat(25_000)), ("m… + amadı…", "m".repeat(100_000) + &"amadı".repeat(20_000))] {
        read_fast(what, typed.len(), || turkish::word(&typed, true).len());
    }
}

/// Every sung sound looked for its syllable from the word's end (#249).
#[test]
fn a_200k_letter_turkish_word_is_split_into_sung_syllables_in_well_under_a_second() {
    let typed = "ba".repeat(100_000);
    read_fast("ba… sung", typed.len(), || turkish::lyrics_to_syllables(&typed).len());
}
