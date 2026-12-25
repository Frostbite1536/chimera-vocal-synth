//! The airway keeps what it derives from geometry that stands still (`AirwayNetwork::hold_geometry`).
//! That saves work and must not change a sample.
use chimera::airway::network::{AirwayNetwork, Area, TubeSpec};
use chimera::anatomy::human::{BODY_FEMALE, BODY_MALE};
use chimera::control::score::Gesture;
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

fn speech(body: chimera::anatomy::human::HumanBody, f0: f64, hold: bool) -> Vec<f32> {
    let root = env!("CARGO_MANIFEST_DIR");
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(format!("{root}/tests/golden/voice.json")).unwrap()).unwrap();
    let s = v.as_array().unwrap().iter().find(|s| s["name"] == "speech-male").unwrap();
    let mut gestures: Vec<Gesture> = serde_json::from_value(s["ops"][0]["gestures"].clone()).unwrap();
    for g in gestures.iter_mut() {
        g.t0 += 0.03;
        g.t1 += 0.03;
    }
    let mut voice = HumanVoice::new(48000.0, body, 2);
    voice.airway.net.hold_geometry = hold;
    voice.set_source(&SourcePatch::f0(f0));
    voice.schedule(&gestures);
    voice.set_gate(1.0);
    // speech, then the voice held after its last gesture (the tract comes to rest), then the breath let go
    let mut out = vec![0f32; 48000 * 5];
    let (sounding, tail) = out.split_at_mut(48000 * 4);
    for block in sounding.chunks_mut(128) {
        voice.render(block);
    }
    voice.set_gate(0.0);
    for block in tail.chunks_mut(128) {
        voice.render(block);
    }
    out
}

#[test]
fn holding_unchanged_geometry_changes_no_sample() {
    for (body, f0) in [(BODY_MALE, 110.0), (BODY_FEMALE, 220.0)] {
        let (held, derived) = (speech(body, f0, true), speech(body, f0, false));
        assert!(held.iter().any(|x| x.abs() > 0.01), "the voice made no sound");
        let first = held.iter().zip(&derived).position(|(a, b)| a.to_bits() != b.to_bits());
        assert_eq!(first, None, "the renders differ from this sample on");
    }
}

/// The network itself, state for state: a tube whose front half moves to a closure and opens again while its back
/// half stands still, driven at the closed end. `block` is how the same 4800 steps are cut into control blocks.
fn tube(hold: bool, block: usize) -> Vec<u64> {
    let mut net = AirwayNetwork::new(96000.0);
    let t = net.add_tube(TubeSpec::new("tract", 40, 17.5, Area::Uniform(3.0)));
    net.add_radiation(t.last_node());
    net.finalize();
    net.hold_geometry = hold;
    let mut state = Vec::new();
    let mut areas = [3.0; 40];
    for b in 0..4800 / block {
        // every third block the front half is given somewhere new to go, twice to a full closure
        if b % 3 == 0 {
            let narrow = [1.5, 0.0, 3.0, 0.0001, 2.0][(b / 3) % 5];
            for (i, a) in areas.iter_mut().enumerate().skip(20) {
                *a = if i == 30 { narrow } else { 3.0 - 0.02 * (b % 7) as f64 };
            }
            net.set_tube_targets(t, &areas, None, None);
        }
        net.begin_block(block);
        for i in 0..block {
            net.ext_flow[t.first_node()] = if (b * block + i) % 400 < 40 { 200.0 } else { 0.0 };
            state.push(net.step().to_bits());
        }
        state.extend(net.p.iter().chain(&net.u).chain(net.area()).chain(&net.branch_area).map(|x| x.to_bits()));
    }
    state
}

#[test]
fn a_tube_half_still_and_half_moving_keeps_every_state() {
    for block in [1, 64, 128] {
        let (held, derived) = (tube(true, block), tube(false, block));
        assert!(held.iter().any(|&x| f64::from_bits(x).abs() > 1e-3), "nothing moved in the tube");
        let first = held.iter().zip(&derived).position(|(a, b)| a != b);
        assert_eq!(first, None, "block {block}: the states differ from this value on");
    }
}

#[test]
fn branch_area_is_output_even_when_geometry_is_held() {
    fn sample(hold: bool, area: f64) -> (u64, Vec<f64>, Vec<f64>) {
        let mut net = AirwayNetwork::new(96000.0);
        let t = net.add_tube(TubeSpec::new("tract", 4, 2.0, Area::Uniform(area)));
        net.add_radiation(t.last_node());
        net.finalize();
        net.hold_geometry = hold;
        net.begin_block(32);
        net.ext_flow[t.first_node()] = 200.0;
        for _ in 0..16 {
            net.step();
        }
        if hold {
            net.branch_area.fill(123.0);
        }
        (net.step().to_bits(), net.branch_area, net.u)
    }
    for area in [3.0, 0.0] {
        assert_eq!(sample(true, area), sample(false, area));
    }
}
