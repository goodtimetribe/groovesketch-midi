import type { NoteData } from "./types";

export const portableDocumentFormat = "groovesketch.document";
export const portableDocumentVersion = 1;

export interface PortableNoteV1 {
  midiNote: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

export interface PortableTrackV1 {
  id: string;
  name: string;
  role: string | null;
  notes: PortableNoteV1[];
}

export interface PortableMusicalDimensionsV1 {
  movement: number;
  groove: number;
  mutation: number;
  tension: number;
  repetition: number;
}

export interface PortableSectionV1 {
  name: string;
  style: string;
  bars: number;
  behavior: PortableMusicalDimensionsV1 | null;
}

export interface PortableProgressionV1 {
  id: string | null;
  name: string | null;
  chordSequence: string[];
}

export interface PortableMotifV1 {
  name: string;
  movements: string[];
}

export interface PortableMusicalInfoV1 {
  tempoBpm: number;
  key: string | null;
  scale: string | null;
  style: string | null;
  sections: PortableSectionV1[] | null;
  progression: PortableProgressionV1 | null;
  motif: PortableMotifV1 | null;
}

export interface PortableGenerationConfigurationV1 {
  rootNote: string;
  scaleType: string;
  style: string;
  mode: "single" | "custom" | "arrangement";
  bpm: number;
  bars: number;
  requestedProgression: string | null;
  progressionId: string;
  progressionName: string;
  chordSequence: string[];
  channel: number;
  velocity: number;
  velocityVariation: number;
  timingVariation: number;
  swing: number;
  accentDownbeats: boolean;
  movement: number | null;
  groove: number | null;
  mutation: number | null;
  tension: number | null;
  repetition: number | null;
  sections: PortableSectionV1[] | null;
}

export interface PortableProvenanceV1 {
  seed: number | null;
  engineVersion: string | null;
  configuration: PortableGenerationConfigurationV1 | null;
}

export interface GrooveSketchDocumentV1 {
  format: typeof portableDocumentFormat;
  version: typeof portableDocumentVersion;
  musical: PortableMusicalInfoV1;
  tracks: PortableTrackV1[];
  provenance: PortableProvenanceV1 | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${field} is required.`);
  return value;
}

function optionalString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  return requiredString(value, field);
}

function finiteNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${field} must be finite.`);
  return value;
}

function integerInRange(value: unknown, field: string, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum)
    throw new Error(`${field} must be an integer between ${minimum} and ${maximum}.`);
  return value;
}

function dimension(value: unknown, field: string): number {
  return integerInRange(value, field, 0, 100);
}

function parseNote(value: unknown, field: string): PortableNoteV1 {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  const startBeat = finiteNumber(value.startBeat, `${field}.startBeat`);
  const durationBeats = finiteNumber(value.durationBeats, `${field}.durationBeats`);
  if (startBeat < 0) throw new Error(`${field}.startBeat must be non-negative.`);
  if (durationBeats <= 0) throw new Error(`${field}.durationBeats must be positive.`);
  return {
    midiNote: integerInRange(value.midiNote, `${field}.midiNote`, 0, 127),
    startBeat,
    durationBeats,
    velocity: integerInRange(value.velocity, `${field}.velocity`, 1, 127),
  };
}

function parseDimensions(value: unknown, field: string): PortableMusicalDimensionsV1 {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  return {
    movement: dimension(value.movement, `${field}.movement`),
    groove: dimension(value.groove, `${field}.groove`),
    mutation: dimension(value.mutation, `${field}.mutation`),
    tension: dimension(value.tension, `${field}.tension`),
    repetition: dimension(value.repetition, `${field}.repetition`),
  };
}

function parseSection(value: unknown, field: string): PortableSectionV1 {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  const bars = integerInRange(value.bars, `${field}.bars`, 1, 512);
  return {
    name: requiredString(value.name, `${field}.name`),
    style: requiredString(value.style, `${field}.style`),
    bars,
    behavior: value.behavior === undefined || value.behavior === null
      ? null : parseDimensions(value.behavior, `${field}.behavior`),
  };
}

function parseSections(value: unknown, field: string): PortableSectionV1[] | null {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new Error(`${field} must be an array.`);
  const sections = value.map((section, index) => parseSection(section, `${field}[${index}]`));
  if (sections.reduce((sum, section) => sum + section.bars, 0) > 4096)
    throw new Error(`${field} cannot exceed 4096 total bars.`);
  return sections;
}

function parseProgression(value: unknown): PortableProgressionV1 | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value) || !Array.isArray(value.chordSequence) || value.chordSequence.length === 0)
    throw new Error("musical.progression is invalid.");
  return {
    id: optionalString(value.id, "musical.progression.id"),
    name: optionalString(value.name, "musical.progression.name"),
    chordSequence: value.chordSequence.map((chord, index) =>
      requiredString(chord, `musical.progression.chordSequence[${index}]`)),
  };
}

function parseMotif(value: unknown): PortableMotifV1 | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value) || !Array.isArray(value.movements) || value.movements.length === 0)
    throw new Error("musical.motif is invalid.");
  return {
    name: requiredString(value.name, "musical.motif.name"),
    movements: value.movements.map((movement, index) =>
      requiredString(movement, `musical.motif.movements[${index}]`)),
  };
}

function parseTrack(value: unknown, index: number): PortableTrackV1 {
  const field = `tracks[${index}]`;
  if (!isRecord(value) || !Array.isArray(value.notes)) throw new Error(`${field} is invalid.`);
  const id = requiredString(value.id, `${field}.id`);
  return {
    id,
    name: requiredString(value.name, `${field}.name`),
    role: optionalString(value.role, `${field}.role`),
    notes: value.notes.map((note, noteIndex) => parseNote(note, `${field}.notes[${noteIndex}]`)),
  };
}

function parseConfiguration(value: unknown): PortableGenerationConfigurationV1 | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) throw new Error("provenance.configuration is invalid.");
  const mode = value.mode;
  if (mode !== "single" && mode !== "custom" && mode !== "arrangement")
    throw new Error("provenance.configuration.mode is invalid.");
  const swing = finiteNumber(value.swing, "provenance.configuration.swing");
  if (swing < 0 || swing > 0.5) throw new Error("provenance.configuration.swing is invalid.");
  return {
    rootNote: requiredString(value.rootNote, "provenance.configuration.rootNote"),
    scaleType: requiredString(value.scaleType, "provenance.configuration.scaleType"),
    style: requiredString(value.style, "provenance.configuration.style"),
    mode,
    bpm: integerInRange(value.bpm, "provenance.configuration.bpm", 30, 300),
    bars: integerInRange(value.bars, "provenance.configuration.bars", 1, 512),
    requestedProgression: optionalString(value.requestedProgression, "provenance.configuration.requestedProgression"),
    progressionId: requiredString(value.progressionId, "provenance.configuration.progressionId"),
    progressionName: requiredString(value.progressionName, "provenance.configuration.progressionName"),
    chordSequence: Array.isArray(value.chordSequence) && value.chordSequence.length > 0
      ? value.chordSequence.map((chord, index) => requiredString(chord, `provenance.configuration.chordSequence[${index}]`))
      : (() => { throw new Error("provenance.configuration.chordSequence is required."); })(),
    channel: integerInRange(value.channel, "provenance.configuration.channel", 0, 15),
    velocity: integerInRange(value.velocity, "provenance.configuration.velocity", 1, 127),
    velocityVariation: integerInRange(value.velocityVariation, "provenance.configuration.velocityVariation", 0, 127),
    timingVariation: integerInRange(value.timingVariation, "provenance.configuration.timingVariation", 0, 30),
    swing,
    accentDownbeats: typeof value.accentDownbeats === "boolean"
      ? value.accentDownbeats : (() => { throw new Error("provenance.configuration.accentDownbeats is invalid."); })(),
    movement: value.movement === null || value.movement === undefined ? null : dimension(value.movement, "provenance.configuration.movement"),
    groove: value.groove === null || value.groove === undefined ? null : dimension(value.groove, "provenance.configuration.groove"),
    mutation: value.mutation === null || value.mutation === undefined ? null : dimension(value.mutation, "provenance.configuration.mutation"),
    tension: value.tension === null || value.tension === undefined ? null : dimension(value.tension, "provenance.configuration.tension"),
    repetition: value.repetition === null || value.repetition === undefined ? null : dimension(value.repetition, "provenance.configuration.repetition"),
    sections: parseSections(value.sections, "provenance.configuration.sections"),
  };
}

function parseProvenance(value: unknown): PortableProvenanceV1 | null {
  if (value === undefined || value === null) return null;
  if (!isRecord(value)) throw new Error("provenance is invalid.");
  const seed = value.seed === undefined || value.seed === null
    ? null : integerInRange(value.seed, "provenance.seed", -2147483648, 2147483647);
  return {
    seed,
    engineVersion: optionalString(value.engineVersion, "provenance.engineVersion"),
    configuration: parseConfiguration(value.configuration),
  };
}

export function parsePortableDocument(value: unknown): GrooveSketchDocumentV1 {
  if (!isRecord(value)) throw new Error("Portable document must be an object.");
  if (value.format !== portableDocumentFormat) throw new Error("Unsupported portable document format.");
  if (value.version !== portableDocumentVersion) throw new Error("Unsupported portable document version.");
  if (!isRecord(value.musical)) throw new Error("Portable document musical information is required.");
  if (!Array.isArray(value.tracks)) throw new Error("Portable document tracks are required.");
  const ids = new Set<string>();
  const tempoBpm = finiteNumber(value.musical.tempoBpm, "musical.tempoBpm");
  if (tempoBpm <= 0) throw new Error("musical.tempoBpm must be positive.");
  const tracks = value.tracks.map(parseTrack);
  for (const track of tracks) {
    if (ids.has(track.id)) throw new Error(`Track ID '${track.id}' is duplicated.`);
    ids.add(track.id);
  }
  return {
    format: portableDocumentFormat,
    version: portableDocumentVersion,
    musical: {
      tempoBpm,
      key: optionalString(value.musical.key, "musical.key"),
      scale: optionalString(value.musical.scale, "musical.scale"),
      style: optionalString(value.musical.style, "musical.style"),
      sections: parseSections(value.musical.sections, "musical.sections"),
      progression: parseProgression(value.musical.progression),
      motif: parseMotif(value.musical.motif),
    },
    tracks,
    provenance: parseProvenance(value.provenance),
  };
}

export function noteDataFromPortableNote(note: PortableNoteV1): NoteData {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return {
    note: `${names[note.midiNote % 12]}${Math.floor(note.midiNote / 12) - 1}`,
    midiNote: note.midiNote,
    startBeat: note.startBeat,
    durationBeats: note.durationBeats,
    velocity: note.velocity,
  };
}

export function portableNoteFromNoteData(note: NoteData): PortableNoteV1 {
  return {
    midiNote: note.midiNote,
    startBeat: note.startBeat,
    durationBeats: note.durationBeats,
    velocity: note.velocity,
  };
}
