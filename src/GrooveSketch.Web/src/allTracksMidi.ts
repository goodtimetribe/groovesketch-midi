import { mapCircuitTracksDrumNote } from "./circuitTracksDrums";
import { hardwareTracks } from "./hardwareTracks";
import { defaultHardwarePatches, isHardwarePatch, type HardwarePatches } from "./hardwarePatches";
import { chunk, variableLength } from "./midiFile";
import { legacyContentFromTrackDocuments, type LegacyMelodicContent, type TrackDocuments } from "./trackDocuments";
import type { MelodicContent } from "./trackView";
import type { NoteData } from "./types";

const ticksPerQuarter = 480;
const maxMidiTime = 0x0fffffff;

interface MidiNoteTrack {
  name: string;
  notes: NoteData[];
  channel: number;
  patch: number | null;
}

function createMidiFile(tracks: MidiNoteTrack[], bpm: number, bars: number): Blob {
  if (!Number.isInteger(bpm) || bpm < 1 || !Number.isInteger(bars) || bars < 1)
    throw new RangeError("The tempo and arrangement length must be positive integers.");
  const tempo = Math.round(60_000_000 / bpm);
  const endTick = bars * 4 * ticksPerQuarter;
  if (tempo < 1 || tempo > 0xffffff || !Number.isSafeInteger(endTick) || endTick > maxMidiTime)
    throw new RangeError("The tempo or arrangement length is outside the Standard MIDI File range.");

  const makeTrack = (name: string, notes: NoteData[], channel: number, patch: number | null) => {
    if (!Number.isInteger(channel) || channel < 0 || channel > 15)
      throw new RangeError(`The ${name} track contains an invalid MIDI channel.`);
    const nameBytes = Array.from(new TextEncoder().encode(name));
    const data = [0, 0xff, 0x03, ...variableLength(nameBytes.length), ...nameBytes];
    const events: { tick: number; order: number; bytes: number[] }[] = [];
    if (!isHardwarePatch(patch)) throw new RangeError(`The ${name} track contains an invalid MIDI program.`);
    if (patch !== null) events.push({ tick: 0, order: -1, bytes: [0xc0 | channel, patch] });
    let finalTick = endTick;
    for (const note of notes) {
      if (!Number.isInteger(note.midiNote) || note.midiNote < 0 || note.midiNote > 127
        || !Number.isInteger(note.velocity) || note.velocity < 1 || note.velocity > 127
        || !Number.isFinite(note.startBeat) || note.startBeat < 0
        || !Number.isFinite(note.durationBeats) || note.durationBeats <= 0)
        throw new RangeError(`The ${name} track contains an invalid MIDI note.`);
      const start = Math.round(note.startBeat * ticksPerQuarter);
      const end = Math.round((note.startBeat + note.durationBeats) * ticksPerQuarter);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end <= start || end > maxMidiTime)
        throw new RangeError(`The ${name} track contains an invalid MIDI note time.`);
      events.push({ tick: start, order: 1, bytes: [0x90 | channel, note.midiNote, note.velocity] });
      events.push({ tick: end, order: 0, bytes: [0x80 | channel, note.midiNote, 0] });
      finalTick = Math.max(finalTick, end);
    }
    events.push({ tick: finalTick, order: 2, bytes: [0xff, 0x2f, 0] });
    events.sort((left, right) => left.tick - right.tick || left.order - right.order);
    let previous = 0;
    for (const event of events) {
      data.push(...variableLength(event.tick - previous), ...event.bytes);
      previous = event.tick;
    }
    return chunk("MTrk", data);
  };

  const conductor = chunk("MTrk", [
    0, 0xff, 0x51, 3, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff,
    0, 0xff, 0x58, 4, 4, 2, 24, 8,
    0, 0xff, 0x2f, 0,
  ]);
  const trackCount = tracks.length + 1;
  const file = [
    ...chunk("MThd", [0, 1, (trackCount >> 8) & 0xff, trackCount & 0xff, 1, 224]), ...conductor,
    ...tracks.flatMap(({ name, notes, channel, patch }) => makeTrack(name, notes, channel, patch)),
  ];
  return new Blob([new Uint8Array(file).buffer], { type: "audio/midi" });
}

export function createBassMidi(notes: NoteData[], bpm: number, bars: number, channel: number): Blob {
  return createMidiFile([{ name: "Bass", notes, channel, patch: null }], bpm, bars);
}

export function createAllTracksMidi(tracks: MelodicContent, drums: NoteData[], bpm: number, bars: number,
  patches: HardwarePatches = defaultHardwarePatches): Blob {
  const legacyTracks: LegacyMelodicContent = tracks;
  return createMidiFile([
    { name: "Synth1", notes: legacyTracks.synth1.notes, channel: hardwareTracks.synth1.defaultChannel, patch: patches.synth1 },
    { name: "Synth2", notes: legacyTracks.synth2.notes, channel: hardwareTracks.synth2.defaultChannel, patch: patches.synth2 },
    { name: "Midi1", notes: legacyTracks.midi1.notes, channel: hardwareTracks.midi1.defaultChannel, patch: patches.midi1 },
    { name: "Midi2", notes: legacyTracks.midi2.notes, channel: hardwareTracks.midi2.defaultChannel, patch: patches.midi2 },
    { name: "Drums", notes: drums.map((note) => mapCircuitTracksDrumNote(note, "Circuit Tracks")), channel: hardwareTracks.drum1.defaultChannel, patch: null },
  ], bpm, bars);
}

export function createAllTracksMidiFromDocuments(tracks: TrackDocuments, drums: NoteData[], bpm: number, bars: number,
  patches: HardwarePatches = defaultHardwarePatches): Blob {
  return createAllTracksMidi(legacyContentFromTrackDocuments(tracks), drums, bpm, bars, patches);
}
