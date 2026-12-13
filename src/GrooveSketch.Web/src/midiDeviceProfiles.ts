import { circuitTracksDrumNotes } from "./circuitTracksDrums";
import type { TrackRoute } from "./trackDocuments";

export interface MidiDeviceTarget {
  id: string;
  name: string;
  channel: {
    default: number;
    configurable: boolean;
  };
  noteMap?: Readonly<Record<number, number>>;
}

export interface MidiDeviceProfile {
  id: string;
  name: string;
  targets: readonly MidiDeviceTarget[];
}

export interface ResolvedTrackRoute {
  trackId: string;
  outputId: string | null;
  output: MIDIOutput | null;
  deviceProfileId: string | null;
  targetId: string | null;
  channel: number;
  noteMap?: Readonly<Record<number, number>>;
}

export const circuitTracksProfile: MidiDeviceProfile = {
  id: "circuit-tracks",
  name: "Circuit Tracks",
  targets: [
    { id: "synth1", name: "Synth 1", channel: { default: 0, configurable: true } },
    { id: "synth2", name: "Synth 2", channel: { default: 1, configurable: true } },
    { id: "midi1", name: "MIDI 1", channel: { default: 2, configurable: true } },
    { id: "midi2", name: "MIDI 2", channel: { default: 3, configurable: true } },
    { id: "drums", name: "Drums", channel: { default: 9, configurable: true }, noteMap: circuitTracksDrumNotes },
  ],
};

export const rc500Profile: MidiDeviceProfile = {
  id: "rc-500",
  name: "RC-500",
  targets: [
    { id: "rhythm-notes", name: "Rhythm notes", channel: { default: 9, configurable: true } },
  ],
};

export const midiDeviceProfiles: readonly MidiDeviceProfile[] = [
  circuitTracksProfile,
  rc500Profile,
];

function findProfile(id: string): MidiDeviceProfile {
  const profile = midiDeviceProfiles.find((item) => item.id === id);
  if (!profile) throw new RangeError(`Unknown MIDI device profile: ${id}.`);
  return profile;
}

function findTarget(profile: MidiDeviceProfile, id: string | null | undefined): MidiDeviceTarget {
  if (!id) {
    if (profile.targets.length === 1) return profile.targets[0];
    throw new RangeError(`The ${profile.name} route requires a target.`);
  }
  const target = profile.targets.find((item) => item.id === id);
  if (!target) throw new RangeError(`Unknown ${profile.name} target: ${id}.`);
  return target;
}

export function resolveTrackRoute(route: TrackRoute, output: MIDIOutput | null = null): ResolvedTrackRoute {
  const profileId = route.deviceProfileId ?? null;
  if (!profileId) {
    if (route.outputId !== null && route.channel === null)
      throw new RangeError("MIDI routes require a channel or device profile.");
    return {
      trackId: route.trackId,
      outputId: route.outputId,
      output,
      deviceProfileId: null,
      targetId: null,
      channel: route.channel ?? 0,
    };
  }

  const profile = findProfile(profileId);
  const target = findTarget(profile, route.targetId);
  const channel = route.channel ?? target.channel.default;
  if (!Number.isInteger(channel) || channel < 0 || channel > 15)
    throw new RangeError("MIDI channel must be between 0 and 15.");
  if (!target.channel.configurable && channel !== target.channel.default)
    throw new RangeError(`${profile.name} target ${target.name} requires MIDI channel ${target.channel.default}.`);
  return {
    trackId: route.trackId,
    outputId: route.outputId,
    output,
    deviceProfileId: profile.id,
    targetId: target.id,
    channel,
    noteMap: target.noteMap,
  };
}

const circuitTargetIds: Readonly<Record<string, string>> = {
  synth1: "synth1", synth2: "synth2", midi1: "midi1", midi2: "midi2",
  drum1: "drums", drum2: "drums", drum3: "drums", drum4: "drums",
};

export function resolveLegacyTrackRoute(trackId: string, output: MIDIOutput | null, channel: number): ResolvedTrackRoute {
  const targetId = output?.name?.toLowerCase().includes("circuit tracks")
    ? circuitTargetIds[trackId]
    : undefined;
  return resolveTrackRoute({
    trackId, outputId: output?.id ?? null, channel,
    deviceProfileId: targetId ? circuitTracksProfile.id : null,
    targetId: targetId ?? null,
  }, output);
}

export function resolveConfiguredTrackRoute(trackId: string, output: MIDIOutput | null, channel: number,
  deviceProfileId: string | null | undefined, targetId: string | null | undefined): ResolvedTrackRoute {
  if (!deviceProfileId) return resolveLegacyTrackRoute(trackId, output, channel);
  return resolveTrackRoute({
    trackId, outputId: output?.id ?? null, channel, deviceProfileId, targetId,
  }, output);
}
