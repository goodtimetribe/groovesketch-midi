import { describe, expect, it } from "vitest";
import extensibleDocument from "../../../tests/fixtures/documents/extensible-tracks-v1.json";
import generatedDocument from "../../../tests/fixtures/documents/generated-v1.json";
import minimalDocument from "../../../tests/fixtures/documents/minimal-v1.json";
import { exportSketchDocument, importSketchDocument } from "../src/portableDocumentAdapters";
import type { Sketch } from "../src/sketch";
import type { Configuration, GenerationPackage, NoteData } from "../src/types";

const bass: NoteData = { note: "A1", midiNote: 33, startBeat: 0.25, durationBeats: 0.75, velocity: 100 };
const chord: NoteData = { note: "C3", midiNote: 48, startBeat: 0.25, durationBeats: 2.5, velocity: 80 };
const simultaneous = { note: "E3", midiNote: 52, startBeat: 0.25, durationBeats: 0.5, velocity: 90 };
const drum: NoteData = { note: "C2", midiNote: 36, startBeat: 1.5, durationBeats: 0.25, velocity: 110 };

function configuration(): Configuration {
  return {
    seed: 12345, rootNote: "A", scaleType: "Minor", style: "Acid", mode: "single", bpm: 126, bars: 4,
    requestedProgression: "acid-driver", progressionId: "acid-driver", progressionName: "Acid Driver",
    chordSequence: ["i", "iv", "i", "v"], channel: 0, velocity: 100, velocityVariation: 5,
    timingVariation: 0, swing: 0, accentDownbeats: true,
    movement: 50, groove: 70, mutation: 25, tension: 40, repetition: 80,
    sections: [{ name: "Main", style: "Acid", bars: 4,
      behavior: { movement: 50, groove: 70, mutation: 25, tension: 40, repetition: 80 } }],
  };
}

function sketch(): Sketch {
  const pkg: GenerationPackage = {
    version: 1, engineVersion: "1.0.0", seed: 12345, statistics: null, notes: [bass],
    effectiveConfiguration: configuration(),
  };
  return {
    pkg,
    tracks: [
      { id: "track-bass", name: "Bass", role: "bass", notes: [bass] },
      { id: "track-chords", name: "Chords", role: "chords", notes: [chord, simultaneous] },
      { id: "track-custom", name: "Atmosphere", role: "atmosphere", notes: [simultaneous] },
    ],
    chordNotes: [chord, simultaneous],
    drumNotes: [drum],
    patternId: "four-on-the-floor",
  };
}

describe("portable document adapters", () => {
  it("exports current tracks, separate drums, metadata, and provenance without runtime state", () => {
    const document = exportSketchDocument(sketch());

    expect(document.format).toBe("groovesketch.document");
    expect(document.version).toBe(1);
    expect(document.musical).toMatchObject({ tempoBpm: 126, key: "A", scale: "Minor", style: "Acid" });
    expect(document.tracks.map((track) => track.id)).toEqual([
      "track-bass", "track-chords", "track-custom", "track-drums",
    ]);
    expect(document.tracks.map((track) => track.role)).toEqual(["bass", "chords", "atmosphere", "drums"]);
    expect(document.tracks[1].notes).toEqual([
      { midiNote: 48, startBeat: 0.25, durationBeats: 2.5, velocity: 80 },
      { midiNote: 52, startBeat: 0.25, durationBeats: 0.5, velocity: 90 },
    ]);
    expect(document.provenance?.configuration?.bpm).toBe(126);

    const serialized = JSON.stringify(document);
    for (const forbidden of ["outputId", "TrackRoute", "MidiDeviceProfile", "Circuit Tracks", "RC-500", "localStorage", "selectedTrack"])
      expect(serialized).not.toContain(forbidden);
  });

  it("does not export chordNotes twice when the chord TrackDocument is authoritative", () => {
    const document = exportSketchDocument(sketch());
    expect(document.tracks.filter((track) => track.role === "chords")).toHaveLength(1);
    expect(document.tracks.flatMap((track) => track.notes).filter((note) => note.midiNote === 48)).toHaveLength(1);
  });

  it("imports extensible tracks without positional or role collapsing", () => {
    const sketch = importSketchDocument(extensibleDocument);

    expect(sketch.tracks.map((track) => track.id)).toEqual([
      "main-drums", "aux-drums", "atmosphere", "free-form-aux",
    ]);
    expect(sketch.tracks.map((track) => track.role)).toEqual(["drums", "drums", "atmosphere", null]);
    expect(sketch.tracks[0].notes[0]).toMatchObject({
      midiNote: 36, startBeat: 0, durationBeats: 0.25, velocity: 110,
    });
    expect(sketch.chordNotes).toEqual([]);
    expect(sketch.drumNotes).toEqual([]);
  });

  it("preserves absent provenance when an imported document is exported", () => {
    const imported = importSketchDocument(extensibleDocument);

    expect(exportSketchDocument(imported).provenance).toBeNull();
  });

  it("round-trips the generated fixture while preserving current metadata and provenance divergence", () => {
    const divergedDocument = {
      ...generatedDocument,
      musical: { ...generatedDocument.musical, key: "C", scale: "Major", style: "Pop" },
    };
    const imported = importSketchDocument(divergedDocument);
    const exported = exportSketchDocument(imported);

    expect(exported.musical.tempoBpm).toBe(126);
    expect(exported.musical).toMatchObject({ key: "C", scale: "Major", style: "Pop" });
    expect(exported.provenance?.configuration?.rootNote).toBe("A");
    expect(exported.provenance?.configuration?.bpm).toBe(120);
    expect(exported.tracks).toEqual(divergedDocument.tracks);
    expect(exported.musical.progression).toEqual(divergedDocument.musical.progression);
    expect(exported.musical.motif).toEqual(divergedDocument.musical.motif);
  });

  it("round-trips a Web sketch without changing note identity or beat timing", () => {
    const original = sketch();
    const imported = importSketchDocument(exportSketchDocument(original));
    const restored = exportSketchDocument(imported);

    expect(restored.tracks).toEqual(exportSketchDocument(original).tracks);
  });

  it("rejects malformed, unsupported, invalid, and duplicate-track documents before creating a sketch", () => {
    const malformed = { format: "groovesketch.document", version: 1, musical: { tempoBpm: 120 }, tracks: [
      { id: "track", name: "Track", notes: [{ midiNote: 128, startBeat: 0, durationBeats: 1, velocity: 100 }] },
    ] };
    expect(() => importSketchDocument({ ...malformed, format: "other.document" })).toThrow(/format/);
    expect(() => importSketchDocument({ ...malformed, version: 2 })).toThrow(/version/);
    expect(() => importSketchDocument({ ...malformed, tracks: undefined })).toThrow(/tracks/);
    expect(() => importSketchDocument(malformed)).toThrow(/midiNote/);
    const validTrack = { ...malformed.tracks[0], notes: [{ midiNote: 60, startBeat: 0, durationBeats: 1, velocity: 100 }] };
    expect(() => importSketchDocument({
      ...malformed,
      tracks: [{ ...validTrack, id: "track" }, { ...validTrack, id: "track" }],
    })).toThrow(/duplicated/);
  });

  it("accepts the minimal V1 fixture and ignores unknown optional properties", () => {
    const document = importSketchDocument({
      ...minimalDocument,
      futureMetadata: { example: true },
      musical: { ...minimalDocument.musical, futureMusicalMetadata: { example: true } },
    });

    expect(document.pkg.effectiveConfiguration.bpm).toBe(120);
    expect(document.tracks).toEqual([]);
  });

  it("distinguishes wrong format and unsupported future versions", () => {
    expect(() => importSketchDocument({ ...minimalDocument, format: "other.document" }))
      .toThrow(/format/);
    expect(() => importSketchDocument({ ...minimalDocument, version: 2 }))
      .toThrow(/version/);
    expect(() => importSketchDocument({ ...minimalDocument, version: 999 }))
      .toThrow(/version/);
  });

  it("does not mutate an existing sketch when import validation fails", () => {
    const existing = importSketchDocument(extensibleDocument);
    const before = JSON.stringify(exportSketchDocument(existing));

    expect(() => importSketchDocument({
      ...minimalDocument,
      tracks: [{ id: "", name: "Invalid", role: null, notes: [] }],
    })).toThrow(/id/);

    expect(JSON.stringify(exportSketchDocument(existing))).toBe(before);
  });
});
