import type { MelodicTrackId } from "./hardwareTracks";
import type { NoteData } from "./types";

/** A stable musical track identity, independent of its display name or output device. */
export interface TrackDocument {
  id: string;
  name: string;
  role: RoleId | null;
  notes: NoteData[];
}

/**
 * Routing is deliberately separate from TrackDocument. outputId is a runtime
 * identifier and is never part of the musical document.
 *
 * A null channel is valid for destinations that do not use MIDI channels
 * (for example browser preview); MIDI output adapters must resolve one before
 * sending channel voice messages.
 */
export interface TrackRoute {
  trackId: string;
  outputId: string | null;
  channel: number | null;
  deviceProfileId?: string | null;
  targetId?: string | null;
}

export type TrackDocuments = TrackDocument[];
export type RoleId = string;

export interface LegacyTrackContent {
  role: RoleId | null;
  notes: NoteData[];
}

export type LegacyMelodicContent = Record<MelodicTrackId, LegacyTrackContent>;

const legacyTrackIds: readonly MelodicTrackId[] = ["synth1", "synth2", "midi1", "midi2"];
const generatedTrackIds = ["track-bass", "track-chords", "track-lead", "track-pad"] as const;

export function trackDocumentsFromLegacy(content: LegacyMelodicContent): TrackDocuments {
  return legacyTrackIds.map((hardwareTrackId, index) => ({
    id: generatedTrackIds[index],
    name: hardwareTrackId === "synth1" ? "Bass"
      : hardwareTrackId === "synth2" ? "Chords"
        : hardwareTrackId === "midi1" ? "Lead" : "Pad",
    role: content[hardwareTrackId].role,
    notes: content[hardwareTrackId].notes,
  }));
}

export function legacyContentFromTrackDocuments(tracks: TrackDocuments): LegacyMelodicContent {
  const content: LegacyMelodicContent = {
    synth1: { role: null, notes: [] }, synth2: { role: null, notes: [] },
    midi1: { role: null, notes: [] }, midi2: { role: null, notes: [] },
  };
  if (tracks.length > legacyTrackIds.length)
    throw new RangeError("The legacy hardware adapter supports four melodic tracks.");
  tracks.forEach((track, index) => {
    const hardwareTrackId = legacyTrackIds[index];
    content[hardwareTrackId] = { role: track.role, notes: track.notes };
  });
  return content;
}

export function legacyNotesFromTrackDocuments(tracks: TrackDocuments): Record<MelodicTrackId, NoteData[]> {
  const content = legacyContentFromTrackDocuments(tracks);
  return {
    synth1: content.synth1.notes, synth2: content.synth2.notes,
    midi1: content.midi1.notes, midi2: content.midi2.notes,
  };
}

export function trackForId(tracks: TrackDocuments, id: string): TrackDocument | undefined {
  return tracks.find((track) => track.id === id);
}

export function renameTrack(tracks: TrackDocuments, id: string, name: string): TrackDocuments {
  if (!name.trim()) throw new Error("Track name is required.");
  if (!trackForId(tracks, id)) throw new Error(`Unknown track: ${id}.`);
  return tracks.map((track) => track.id === id ? { ...track, name: name.trim() } : track);
}

export function reorderTracks(tracks: TrackDocuments, from: number, to: number): TrackDocuments {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= tracks.length || to >= tracks.length)
    throw new RangeError("Track order is invalid.");
  const next = [...tracks];
  const [track] = next.splice(from, 1);
  next.splice(to, 0, track);
  return next;
}

export function serializeTrackDocuments(tracks: TrackDocuments): string {
  validateTrackDocuments(tracks);
  return JSON.stringify(tracks);
}

export function deserializeTrackDocuments(value: unknown): TrackDocuments {
  if (Array.isArray(value)) {
    const tracks = value as TrackDocuments;
    validateTrackDocuments(tracks);
    return tracks;
  }
  if (value && typeof value === "object") {
    const legacy = value as Partial<LegacyMelodicContent>;
    if (legacy.synth1 && legacy.synth2 && legacy.midi1 && legacy.midi2)
      return trackDocumentsFromLegacy(legacy as LegacyMelodicContent);
  }
  throw new Error("Track documents are invalid.");
}

export function validateTrackDocuments(tracks: TrackDocuments): void {
  if (!Array.isArray(tracks) || new Set(tracks.map((track) => track.id)).size !== tracks.length)
    throw new Error("Track documents must have unique IDs.");
  for (const track of tracks) {
    if (!track.id.trim() || !track.name.trim() || (track.role !== null && !track.role.trim()) || !Array.isArray(track.notes))
      throw new Error("Track document is invalid.");
  }
}

export function validateTrackRoutes(routes: TrackRoute[], tracks: TrackDocuments): void {
  validateTrackDocuments(tracks);
  const ids = new Set(tracks.map((track) => track.id));
  if (new Set(routes.map((route) => route.trackId)).size !== routes.length)
    throw new Error("Track routes must have unique track IDs.");
  for (const route of routes) {
    if (!ids.has(route.trackId) || route.outputId !== null && typeof route.outputId !== "string"
      || route.deviceProfileId !== undefined && route.deviceProfileId !== null && typeof route.deviceProfileId !== "string"
      || route.targetId !== undefined && route.targetId !== null && typeof route.targetId !== "string"
      || route.channel !== null && (!Number.isInteger(route.channel) || route.channel < 0 || route.channel > 15))
      throw new Error("Track route is invalid.");
    if (route.outputId !== null && route.channel === null)
      throw new Error("MIDI routes require a channel.");
  }
}

