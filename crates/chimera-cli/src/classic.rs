//! The classic voice: the engine as it was before the fork merged upstream's natural voices, pinned
//! by commit in Cargo.toml and never tuned. It reads English only, so a melody that needs a newer
//! front end is refused here (`english_only`) instead of sung wrongly.

use chimera_classic as engine;
pub use engine::lipsync;
use engine::phonetics::Syllable;
use engine::phonetics::english::EnglishG2P;
use engine::phonetics::syllables::lyrics_to_syllables;
use serde_json::Value;

#[allow(clippy::duplicate_mod)] // on purpose: once per engine
#[path = "notes.rs"]
mod notes;
pub use notes::notes;

/// The CMU dictionary loaded into the classic engine's G2P.
pub fn g2p() -> Result<EnglishG2P, String> {
    let mut g = EnglishG2P::new();
    g.load_dict(&crate::render::cmudict()?);
    Ok(g)
}

/// `render notes`' syllables, one per sounding note.
fn read_syllables(j: &Value) -> Result<Vec<Syllable>, String> {
    english_only(j)?;
    Ok(lyrics_to_syllables(j["lyrics"].as_str().ok_or("lyrics missing")?, &g2p()?))
}

/// What makes a melody more than English lyrics: its `"syllables"`, or a `"lang"` other than English
/// (`"en-US"` is English). null is absent, and a `"dialect"` only means something beside Spanish.
pub fn foreign_field(j: &Value) -> Option<String> {
    let english = |l: &Value| l.as_str().is_some_and(|l| l.to_ascii_lowercase().split(['-', '_']).next() == Some("en"));
    if j.get("syllables").is_some_and(|s| !s.is_null()) {
        return Some("\"syllables\"".to_string());
    }
    j.get("lang").filter(|l| !l.is_null() && !english(l)).map(|l| format!("\"lang\": {l}"))
}

/// Refuse a melody that says or needs what only the natural engine reads.
pub fn english_only(j: &Value) -> Result<(), String> {
    use chimera::phonetics::{japanese::is_kana, korean::is_hangul, russian::contains_russian, speak::is_mandarin_text, syllables::Lang};
    let lyrics = j["lyrics"].as_str().unwrap_or("");
    let foreign = contains_russian(lyrics) || lyrics.chars().any(|c| is_hangul(c) || is_kana(c)) || is_mandarin_text(lyrics, Lang::En);
    match foreign_field(j).or(foreign.then(|| "another language's".to_string())) {
        Some(what) => Err(format!("the classic voice sings plain English lyrics, not {what}: use --voice natural")),
        None => Ok(()),
    }
}
