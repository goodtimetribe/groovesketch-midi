import { describe, expect, it } from "vitest";
import {
  circuitTracksProfile, rc500Profile, resolveLegacyTrackRoute, resolveTrackRoute,
} from "../src/midiDeviceProfiles";

describe("MIDI device profiles", () => {
  it("resolves Circuit Tracks targets and preserves their note map", () => {
    const output = { id: "out", name: "Circuit Tracks" } as MIDIOutput;
    const route = resolveTrackRoute({
      trackId: "drums", outputId: "out", deviceProfileId: circuitTracksProfile.id, targetId: "drums", channel: null,
    }, output);
    expect(route.channel).toBe(9);
    expect(route.output).toBe(output);
    expect(route.noteMap?.[36]).toBe(60);
    expect(resolveTrackRoute({
      trackId: "synth1", outputId: "out", deviceProfileId: circuitTracksProfile.id, targetId: "synth1", channel: 4,
    }).channel).toBe(4);
  });

  it("uses an RC-500 default channel without inventing a note map", () => {
    const route = resolveTrackRoute({
      trackId: "aux", outputId: "out", deviceProfileId: rc500Profile.id, targetId: "rhythm-notes", channel: null,
    });
    expect(route.channel).toBe(9);
    expect(route.noteMap).toBeUndefined();
    expect(resolveTrackRoute({
      trackId: "aux", outputId: "out", deviceProfileId: rc500Profile.id, targetId: "rhythm-notes", channel: 7,
    }).channel).toBe(7);
  });

  it("requires a target for multi-part profiles and keeps legacy routes valid", () => {
    expect(() => resolveTrackRoute({
      trackId: "track", outputId: "out", deviceProfileId: circuitTracksProfile.id, channel: null,
    })).toThrow(/requires a target/);
    expect(resolveTrackRoute({ trackId: "track", outputId: "out", channel: 3 }))
      .toMatchObject({ deviceProfileId: null, targetId: null, channel: 3 });
  });

  it("resolves legacy Circuit Tracks output names before playback", () => {
    const output = { id: "out", name: "Circuit Tracks MIDI" } as MIDIOutput;
    expect(resolveLegacyTrackRoute("drum1", output, 9)).toMatchObject({
      deviceProfileId: "circuit-tracks", targetId: "drums", channel: 9, output,
    });
    expect(resolveLegacyTrackRoute("midi1", output, 2).noteMap).toBeUndefined();
    expect(resolveLegacyTrackRoute("midi1", { id: "out", name: "Other MIDI" } as MIDIOutput, 2).deviceProfileId)
      .toBeNull();
  });
});
