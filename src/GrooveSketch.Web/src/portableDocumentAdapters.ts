import type { Sketch } from "./sketch";
import {
  noteDataFromPortableNote, parsePortableDocument, portableDocumentFormat, portableDocumentVersion,
  portableNoteFromNoteData, type GrooveSketchDocumentV1, type PortableGenerationConfigurationV1,
  type PortableMusicalDimensionsV1, type PortableSectionV1, type PortableTrackV1,
} from "./portableDocument";
import type { TrackDocuments } from "./trackDocuments";
import type { Configuration, GenerationPackage, NoteData, Section } from "./types";

const importedMetadata = new WeakMap<Sketch, Pick<GrooveSketchDocumentV1, "musical" | "provenance">>();

function dimensionsFromSection(section: Section): PortableMusicalDimensionsV1 {
  return { ...section.behavior };
}

function portableSectionFromSection(section: Section): PortableSectionV1 {
  return {
    name: section.name,
    style: section.style,
    bars: section.bars,
    behavior: dimensionsFromSection(section),
  };
}

function portableConfiguration(configuration: Configuration): PortableGenerationConfigurationV1 {
  return {
    rootNote: configuration.rootNote,
    scaleType: configuration.scaleType,
    style: configuration.style,
    mode: configuration.mode,
    bpm: configuration.bpm,
    bars: configuration.bars,
    requestedProgression: configuration.requestedProgression,
    progressionId: configuration.progressionId,
    progressionName: configuration.progressionName,
    chordSequence: [...configuration.chordSequence],
    channel: configuration.channel,
    velocity: configuration.velocity,
    velocityVariation: configuration.velocityVariation,
    timingVariation: configuration.timingVariation,
    swing: configuration.swing,
    accentDownbeats: configuration.accentDownbeats,
    movement: configuration.movement,
    groove: configuration.groove,
    mutation: configuration.mutation,
    tension: configuration.tension,
    repetition: configuration.repetition,
    sections: configuration.sections.map(portableSectionFromSection),
  };
}

function trackFromNotes(id: string, name: string, role: string | null, notes: NoteData[]): PortableTrackV1 {
  return { id, name, role, notes: notes.map(portableNoteFromNoteData) };
}

function sameNotes(left: NoteData[], right: NoteData[]): boolean {
  return left.length === right.length && left.every((note, index) => {
    const other = right[index];
    return note.midiNote === other.midiNote && note.startBeat === other.startBeat
      && note.durationBeats === other.durationBeats && note.velocity === other.velocity;
  });
}

export function exportSketchDocument(sketch: Sketch): GrooveSketchDocumentV1 {
  const tracks = sketch.tracks.map((track) => trackFromNotes(track.id, track.name, track.role, track.notes));
  if (sketch.drumNotes.length > 0 && !tracks.some((track) => track.id === "track-drums" || track.role === "drums" && sameNotes(
    sketch.drumNotes,
    track.notes.map((note) => ({ note: "", ...note })),
  ))) {
    tracks.push(trackFromNotes("track-drums", "Drums", "drums", sketch.drumNotes));
  }

  const configuration = portableConfiguration(sketch.pkg.effectiveConfiguration);
  const original = importedMetadata.get(sketch);
  const provenance = original
    ? original.provenance
    : {
      seed: sketch.pkg.seed,
      engineVersion: sketch.pkg.engineVersion ?? null,
      configuration,
    };
  return {
    format: portableDocumentFormat,
    version: portableDocumentVersion,
    musical: {
      tempoBpm: sketch.pkg.effectiveConfiguration.bpm,
      key: sketch.pkg.effectiveConfiguration.rootNote,
      scale: sketch.pkg.effectiveConfiguration.scaleType,
      style: sketch.pkg.effectiveConfiguration.style,
      sections: sketch.pkg.effectiveConfiguration.sections.map(portableSectionFromSection),
      progression: {
        id: sketch.pkg.effectiveConfiguration.progressionId,
        name: sketch.pkg.effectiveConfiguration.progressionName,
        chordSequence: [...sketch.pkg.effectiveConfiguration.chordSequence],
      },
      motif: original?.musical.motif ?? null,
    },
    tracks,
    provenance,
  };
}

function sectionsFromPortable(sections: PortableSectionV1[] | null, fallback: PortableSectionV1[]): Section[] {
  const source = sections?.length ? sections : fallback;
  return source.map((section) => ({
    name: section.name,
    style: section.style,
    bars: section.bars,
    behavior: section.behavior ?? { movement: 0, groove: 0, mutation: 0, tension: 0, repetition: 0 },
  }));
}

function importedConfiguration(document: GrooveSketchDocumentV1): Configuration {
  const provenance = document.provenance?.configuration;
  const musicalSections = document.musical.sections ?? [];
  const lastBeat = document.tracks.reduce((end, track) => track.notes.reduce(
    (trackEnd, note) => Math.max(trackEnd, note.startBeat + note.durationBeats), end), 0);
  const fallbackSections = musicalSections.length > 0 ? musicalSections : [{
    name: "Imported",
    style: document.musical.style ?? "Custom",
    bars: Math.max(1, Math.min(512, Math.ceil(lastBeat / 4))),
    behavior: null,
  }];
  const sections = sectionsFromPortable(
    musicalSections.length > 0 ? musicalSections : provenance?.sections ?? null,
    fallbackSections,
  );
  const progression = document.musical.progression;
  const requestedMode = provenance?.mode ?? (sections.length > 1 ? "custom" : "single");
  const mode = requestedMode === "single" && sections.length > 1
    || requestedMode === "arrangement" && sections.some((section) => section.bars !== sections[0].bars)
    ? "custom" : requestedMode;
  return {
    seed: document.provenance?.seed ?? 0,
    rootNote: document.musical.key ?? provenance?.rootNote ?? "C",
    scaleType: document.musical.scale ?? provenance?.scaleType ?? "Major",
    style: document.musical.style ?? provenance?.style ?? "Custom",
    mode,
    bpm: document.musical.tempoBpm,
    bars: mode === "custom" ? sections.reduce((sum, section) => sum + section.bars, 0) : sections[0].bars,
    requestedProgression: progression?.id ?? provenance?.requestedProgression ?? null,
    progressionId: progression?.id ?? provenance?.progressionId ?? "imported",
    progressionName: progression?.name ?? provenance?.progressionName ?? "Imported",
    chordSequence: [...(progression?.chordSequence ?? provenance?.chordSequence ?? ["I"])],
    channel: provenance?.channel ?? 0,
    velocity: provenance?.velocity ?? 100,
    velocityVariation: provenance?.velocityVariation ?? 0,
    timingVariation: provenance?.timingVariation ?? 0,
    swing: provenance?.swing ?? 0,
    accentDownbeats: provenance?.accentDownbeats ?? false,
    movement: provenance?.movement ?? null,
    groove: provenance?.groove ?? null,
    mutation: provenance?.mutation ?? null,
    tension: provenance?.tension ?? null,
    repetition: provenance?.repetition ?? null,
    sections,
  };
}

function importedPackage(document: GrooveSketchDocumentV1): GenerationPackage {
  return {
    version: document.version,
    engineVersion: document.provenance?.engineVersion,
    seed: document.provenance?.seed ?? 0,
    effectiveConfiguration: importedConfiguration(document),
    statistics: null,
    notes: null,
  };
}

export function importSketchDocument(value: unknown): Sketch {
  const document = parsePortableDocument(value);
  const tracks: TrackDocuments = document.tracks.map((track) => ({
    id: track.id,
    name: track.name,
    role: track.role,
    notes: track.notes.map(noteDataFromPortableNote),
  }));
  const sketch: Sketch = {
    pkg: importedPackage(document),
    tracks,
    chordNotes: [],
    drumNotes: [],
    patternId: "",
    source: "portable-document",
  };
  importedMetadata.set(sketch, { musical: document.musical, provenance: document.provenance });
  return sketch;
}
