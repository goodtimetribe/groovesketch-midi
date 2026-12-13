import { describe, expect, it } from "vitest";
import {
  deserializeTrackDocuments, legacyContentFromTrackDocuments, renameTrack, reorderTracks,
  serializeTrackDocuments, trackDocumentsFromLegacy, validateTrackRoutes,
} from "../src/trackDocuments";
import type { TrackDocuments } from "../src/trackDocuments";

const tracks: TrackDocuments = [
  { id: "one", name: "One", role: "lead", notes: [] },
  { id: "two", name: "Two", role: "lead", notes: [] },
];

describe("track documents", () => {
  it("allows duplicate built-in roles and arbitrary role IDs", () => {
    const custom = [...tracks, { id: "three", name: "Samples", role: "sp404-trigger", notes: [] }];
    expect(serializeTrackDocuments(custom)).toContain("sp404-trigger");
    expect(deserializeTrackDocuments(JSON.parse(serializeTrackDocuments(custom)))).toEqual(custom);
  });

  it("preserves stable identity through rename and reorder", () => {
    const renamed = renameTrack(tracks, "two", "Renamed");
    const reordered = reorderTracks(renamed, 1, 0);
    expect(reordered.map((track) => track.id)).toEqual(["two", "one"]);
    expect(reordered[0]).toMatchObject({ id: "two", name: "Renamed", role: "lead" });
  });

  it("migrates the legacy fixed-key representation", () => {
    const legacy = legacyContentFromTrackDocuments(tracks);
    const restored = deserializeTrackDocuments(legacy);
    expect(restored.map((track) => track.id)).toEqual(["track-bass", "track-chords", "track-lead", "track-pad"]);
    expect(trackDocumentsFromLegacy(legacy)).toEqual(restored);
  });

  it("allows browser routes without channels but requires channels for MIDI outputs", () => {
    validateTrackRoutes([{ trackId: "one", outputId: null, channel: null }], tracks);
    expect(() => validateTrackRoutes([{ trackId: "one", outputId: "device", channel: null }], tracks))
      .toThrow(/require a channel/);
    validateTrackRoutes([{ trackId: "one", outputId: "device", channel: 4 }], tracks);
  });
});
