# RC-500 auxiliary percussion and rhythm-kit investigation

## Conclusion

An additional percussion track **can target the RC-500 on a dedicated MIDI
channel**. GrooveSketch can also select the RC-500 rhythm kit by sending a
device-specific MIDI Control Change through an ASSIGN configured on the
physical pedal. The kit selection changes the sounds produced by the same
incoming rhythm-note pattern; it does not change the musical notes.

The RC-500 receives MIDI Note messages and uses them to play its internal drum
sounds. Its `RX NOTE CH` setting is independent from `RX CTL CH`, so note
traffic can use a dedicated channel while control and memory changes use a
different one. `RX NOTE CH` accepts channels 1-16 and defaults to 10.

This makes the existing drum channel (10) compatible with the RC-500 defaults,
or allows an exported percussion track to use another configured channel. MIDI
channel selection alone does not choose a drum sound: the note number selects
the sound/part.

## Verified hardware findings

The physical test rig confirmed that:

- GrooveSketch rhythm notes reach the RC-500 and trigger its internal Rhythm
  sounds.
- The RC-500's `RX NOTE CH` and `RX CTL CH` are independent settings. The test
  rig used note channel 8; the control channel must be configured separately
  and matched by GrooveSketch.
- An RC-500 ASSIGN can use an incoming CC as its source and `KIT` as its
  target.
- With `TARGET MIN = Studio` and `TARGET MAX = 808+909`, the sixteen discrete
  kit choices follow the empirically observed scaling
  `round(ccValue * 15 / 127)`.

The sixteen kit names and order are documented by BOSS:

| Index | Kit |
| ---: | --- |
| 0 | Studio |
| 1 | Live |
| 2 | Light |
| 3 | Heavy |
| 4 | Rock |
| 5 | Metal |
| 6 | Jazz |
| 7 | Brush |
| 8 | Cajon |
| 9 | Drum&Bass |
| 10 | R&B |
| 11 | Dance |
| 12 | Techno |
| 13 | Dance Beats |
| 14 | HipHop |
| 15 | 808+909 |

The CC values below are **not manufacturer-documented values**. They are
representative values selected from ranges observed against physical hardware,
and GrooveSketch uses them to avoid deliberately sending boundary values:

| Kit | Observed CC range | Representative CC |
| --- | ---: | ---: |
| Studio | 0–4 | 2 |
| Live | 5–12 | 8 |
| Light | 13–21 | 17 |
| Heavy | 22–29 | 25 |
| Rock | 30–38 | 34 |
| Metal | 39–46 | 42 |
| Jazz | 47–55 | 51 |
| Brush | 56–63 | 59 |
| Cajon | 64–71 | 67 |
| Drum&Bass | 72–80 | 76 |
| R&B | 81–88 | 84 |
| Dance | 89–97 | 93 |
| Techno | 98–105 | 101 |
| Dance Beats | 106–114 | 110 |
| HipHop | 115–122 | 118 |
| 808+909 | 123–127 | 125 |

Observed checks included `0..4 -> Studio`, `5 -> Live`, `21 -> Light`,
`22..23 -> Heavy`, `30 -> Rock`, `39 -> Metal`, `64..65 -> Cajon`,
`72 -> Drum&Bass`, and `123 -> 808+909`. These observations matched the
scaling model but remain hardware findings rather than a BOSS specification.

## GrooveSketch setup

For the physical memory being used:

```text
ASSIGN        ON
SOURCE        the configured KIT control CC
TARGET        KIT
TARGET MIN    Studio
TARGET MAX    808+909
RX CTL CH     the same channel configured in GrooveSketch
```

ASSIGN settings are memory-specific. GrooveSketch does not configure the
assignment, the RC-500 memory, or the kit limits automatically. The control
CC and control channel are user-configurable; the test rig's CC 20 and channel
8 are convenient experiment settings, not RC-500 requirements.

## Device limitations

- The RC-500 has a Rhythm engine and 2 phrase tracks. MIDI Note input plays the
  Rhythm engine's internal drum sounds; it does not add a third phrase track or
  a general-purpose sampler.
- Rhythm kits expose four individually enabled parts (`PART1`-`PART4`).
  GrooveSketch drum patterns already have four logical roles, but the RC-500's
  relationship between incoming notes and those parts must not be inferred from
  the Circuit Tracks mapping.
- Externally triggered drum sounds can be sent to a phrase track for recording
  with the Rhythm `OUTPUT=LOOP` setting. Otherwise configure the normal Rhythm
  output for live monitoring.
- A note sequence cannot select or upload a custom percussion sample. Kit and
  part availability are controlled by the RC-500 memory/rhythm settings.
- MIDI synchronization requires MIDI Clock/Start/Stop separately from Note
  data. The GrooveSketch Type 1 files currently describe note events and tempo;
  they do not configure the RC-500's rhythm kit, parts, or routing.

## MIDI mapping

The public RC-500 parameter guide documents the receive channel but does not
publish a complete incoming drum note-to-sound table. Before enabling an
RC-500 export preset, verify the required notes against a physical RC-500 for
the intended firmware and kit. In particular:

- record and compare General MIDI-style kick, snare, and hat notes;
- identify which notes address each of `PART1`-`PART4`;
- check how Note On velocity, Note Off, and overlapping notes affect each part;
- confirm behavior for both direct Rhythm output and `OUTPUT=LOOP`.

Until that verification is complete, the safe export boundary is "send the
existing source drum-note numbers on the configured channel." Do not reuse
Circuit Tracks note remapping for the RC-500: that mapping rewrites kick 36 to
60, snare 38 to 62, hats 42/46 to 64, and percussion to 65 for Circuit Tracks
Drum 1-4.

## Export implications

The current All Tracks export writes one `Drums` track on channel 10. It
combines kick, snare, hats, and auxiliary percussion, which is useful for a
single drum receiver but prevents routing only the auxiliary part to RC-500.
The current Circuit Tracks drum export is device-specific and must remain
unchanged.

The frontend playback path now supports selecting the RC-500 kit before rhythm
notes begin and changing it live without restarting playback. This is local
device/performance configuration: it is not part of `TrackDocument`, generated
packages, share codes, the stateless API, or MIDI exports.

A later RC-500 export option could:

1. add an export-only split for the existing `drum4`/auxiliary percussion role;
2. preserve the source MIDI notes until an RC-500 note map is verified;
3. allow a dedicated output MIDI channel (default 10);
4. emit that split as a separately named Type 1 MIDI track so DAW users can
   route it independently;
5. keep kick, snare, and hats on the existing drum export unless the user
   explicitly chooses the RC-500 split;
6. document that the RC-500 itself must be configured for the matching
   `RX NOTE CH`, rhythm kit, enabled parts, output, and clock mode.

This split is feasible without changing Core generation or the API contract:
all required content already exists in the frontend drum pattern data. Playback
and export can be implemented independently so this research does not require
mixing RC-500 behavior into the Core model.

## Sources

- [BOSS RC-500 Parameter Guide](https://static.roland.com/assets/media/pdf/RC-500_Parameter_eng01_W.pdf):
  `RX NOTE CH`, rhythm `PART1`-`PART4`, and Rhythm output including `LOOP`.
- [BOSS RC-500 Owner's Manual](https://static.roland.com/assets/media/pdf/RC-500_eng01_W.pdf):
  MIDI receive/transmit, synchronization, and Rhythm operation.
- `src/GrooveSketch.Web/src/rc500RhythmKit.ts`: kit names, user-configurable
  control settings, and empirically verified representative CC values.
- `src/GrooveSketch.Web/tests/rc500RhythmKit.test.ts`: deterministic kit and
  validation tests.
- `src/GrooveSketch.Web/src/hardwareTracks.ts`: current drum-role and
  channel definitions.
- `src/GrooveSketch.Web/src/allTracksMidi.ts`: current combined Type 1
  drum-track export.
- `src/GrooveSketch.Web/src/circuitTracksDrums.ts`: existing
  Circuit Tracks-specific note rewriting.
