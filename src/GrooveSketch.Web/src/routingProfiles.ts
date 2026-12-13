import { hardwareTracks } from "./hardwareTracks";
import { defaultRc500RhythmSettings, type Rc500RhythmSettings, validateRc500RhythmSettings } from "./rc500RhythmKit";

export type RoutingDestination =
  | { kind: "browser" }
  | { kind: "midi"; deviceId: string | null; deviceName: string | null; nameContains?: string };

export interface Routing {
  destination: RoutingDestination;
  channel: number;
  instrument: "bass";
  deviceProfileId?: string | null;
  targetId?: string | null;
}

export interface RoutingProfile {
  id: string;
  name: string;
  routing: Routing;
  chordRouting: Routing;
  drumRouting: Routing;
  rc500?: Rc500RhythmSettings;
}

export interface RoutingProfiles {
  version: 4;
  activeId: string | null;
  profiles: RoutingProfile[];
}

export const routingProfilesKey = "bassline-routing-profiles";

const browser = (): Routing => ({ destination: { kind: "browser" }, channel: hardwareTracks.synth1.defaultChannel, instrument: "bass" });
const chordBrowser = (): Routing => ({ ...browser(), channel: hardwareTracks.synth2.defaultChannel });
const drumBrowser = (): Routing => ({ ...browser(), channel: hardwareTracks.drum1.defaultChannel });
const rc500 = (): Rc500RhythmSettings => defaultRc500RhythmSettings();
const midi = (channel: number, nameContains?: string, deviceProfileId?: string, targetId?: string): Routing => ({
  destination: { kind: "midi", deviceId: null, deviceName: null, ...(nameContains ? { nameContains } : {}) },
  channel, instrument: "bass", deviceProfileId: deviceProfileId ?? null, targetId: targetId ?? null,
});

export function defaultRoutingProfiles(): RoutingProfiles {
  return {
    version: 4, activeId: "browser",
    profiles: [
      { id: "browser", name: "Browser Preview", routing: browser(), chordRouting: chordBrowser(), drumRouting: drumBrowser(), rc500: rc500() },
      { id: "circuit-1", name: "Circuit Tracks Synth 1", routing: midi(0, "Circuit Tracks", "circuit-tracks", "synth1"), chordRouting: chordBrowser(), drumRouting: drumBrowser(), rc500: rc500() },
      { id: "circuit-2", name: "Circuit Tracks Synth 2", routing: midi(1, "Circuit Tracks", "circuit-tracks", "synth2"), chordRouting: chordBrowser(), drumRouting: drumBrowser(), rc500: rc500() },
      { id: "midi-3", name: "External MIDI Channel 3", routing: midi(2), chordRouting: chordBrowser(), drumRouting: drumBrowser(), rc500: rc500() },
      { id: "midi-4", name: "External MIDI Channel 4", routing: midi(3), chordRouting: chordBrowser(), drumRouting: drumBrowser(), rc500: rc500() },
    ],
  };
}

function isRouting(value: unknown): value is Routing {
  if (!value || typeof value !== "object") return false;
  const r = value as Partial<Routing>;
  if (typeof r.channel !== "number" || !Number.isInteger(r.channel) || r.channel < 0 || r.channel > 15 || r.instrument !== "bass"
    || !r.destination || typeof r.destination !== "object") return false;
  const d = r.destination;
  return (r.deviceProfileId === undefined || r.deviceProfileId === null || typeof r.deviceProfileId === "string")
    && (r.targetId === undefined || r.targetId === null || typeof r.targetId === "string")
    && (d.kind === "browser" || (d.kind === "midi"
    && (d.deviceId === null || typeof d.deviceId === "string")
    && (d.deviceName === null || typeof d.deviceName === "string")
    && (d.nameContains === undefined || typeof d.nameContains === "string")));
}

function isLegacyProfile(value: unknown): value is Omit<RoutingProfile, "chordRouting" | "drumRouting"> {
  if (!value || typeof value !== "object") return false;
  const p = value as Partial<RoutingProfile>;
  return typeof p.id === "string" && !!p.id && typeof p.name === "string" && !!p.name.trim()
    && isRouting(p.routing);
}

function isChordProfile(value: unknown): value is Omit<RoutingProfile, "drumRouting"> {
  return isLegacyProfile(value) && "chordRouting" in value && isRouting(value.chordRouting);
}

function isProfile(value: unknown): value is RoutingProfile {
  if (!isChordProfile(value) || !("drumRouting" in value) || !isRouting(value.drumRouting)) return false;
  const profile = value as Partial<RoutingProfile>;
  return profile.rc500 === undefined || !!profile.rc500 && isRc500RhythmSettings(profile.rc500);
}

function isRc500RhythmSettings(value: unknown): value is Rc500RhythmSettings {
  if (!value || typeof value !== "object") return false;
  const settings = value as Partial<Rc500RhythmSettings>;
  try {
    validateRc500RhythmSettings(settings as Rc500RhythmSettings);
    return true;
  } catch {
    return false;
  }
}

export function loadRoutingProfiles(storage: Storage): RoutingProfiles {
  const saved = storage.getItem(routingProfilesKey);
  if (saved === null) return defaultRoutingProfiles();
  const value: unknown = JSON.parse(saved);
  if (!value || typeof value !== "object") throw new Error("Invalid routing profiles.");
  const data = value as { version?: number; activeId?: unknown; profiles?: unknown };
  if ((data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== 4) || !Array.isArray(data.profiles))
    throw new Error("Invalid routing profiles.");
  const profiles: RoutingProfile[] = data.profiles.map((profile: unknown) => {
    const migrated = data.version === 1 && isLegacyProfile(profile)
      ? { ...profile, chordRouting: chordBrowser(), drumRouting: drumBrowser() }
      : data.version === 2 && isChordProfile(profile)
        ? { ...profile, drumRouting: drumBrowser() }
        : profile;
    if ((data.version === 1 || data.version === 2 || data.version === 3) && isProfile(migrated))
      return migrateKnownDeviceTargets(migrated);
    if (data.version === 4 && isProfile(migrated)) return migrated;
    throw new Error("Invalid routing profiles.");
  });
  if (new Set(profiles.map((profile) => profile.id)).size !== profiles.length
    || !(data.activeId === null || typeof data.activeId === "string" && profiles.some((p) => p.id === data.activeId)))
    throw new Error("Invalid routing profiles.");
  return { version: 4, activeId: data.activeId, profiles };
}

function migrateKnownDeviceTargets(profile: RoutingProfile): RoutingProfile {
  const migrate = (route: Routing, targetId: string | null): Routing =>
    route.deviceProfileId || route.targetId || route.destination.kind !== "midi"
      ? route
      : [route.destination.nameContains, route.destination.deviceName]
          .some((value) => value?.toLowerCase().includes("circuit tracks"))
        ? { ...route, deviceProfileId: "circuit-tracks", targetId }
        : route;
  return {
    ...profile,
    routing: migrate(profile.routing, "synth1"),
    chordRouting: migrate(profile.chordRouting, "synth2"),
    drumRouting: migrate(profile.drumRouting, "drums"),
  };
}

export function saveRoutingProfiles(storage: Storage, profiles: RoutingProfiles): void {
  storage.setItem(routingProfilesKey, JSON.stringify(profiles));
}

export function putProfile(data: RoutingProfiles, profile: RoutingProfile): RoutingProfiles {
  if (!isProfile(profile)) throw new Error("Enter a valid profile name and routing.");
  const name = profile.name.trim();
  if (data.profiles.some((p) => p.id !== profile.id && p.name.toLowerCase() === name.toLowerCase()))
    throw new Error("A profile with that name already exists.");
  const exists = data.profiles.some((p) => p.id === profile.id);
  return { ...data, activeId: profile.id, profiles: exists
    ? data.profiles.map((p) => p.id === profile.id ? { ...profile, name } : p)
    : [...data.profiles, { ...profile, name }] };
}

export function deleteProfile(data: RoutingProfiles, id: string): RoutingProfiles {
  const profiles = data.profiles.filter((p) => p.id !== id);
  return { ...data, profiles, activeId: data.activeId === id ? profiles[0]?.id ?? null : data.activeId };
}

export function resolveOutput(destination: RoutingDestination, outputs: MIDIOutput[]): MIDIOutput | null {
  if (destination.kind === "browser") return null;
  const byId = outputs.find((output) => destination.deviceId && output.id === destination.deviceId);
  if (byId) return byId;
  const matches = outputs.filter((output) => destination.deviceName
    ? output.name === destination.deviceName
    : destination.nameContains && output.name?.toLowerCase().includes(destination.nameContains.toLowerCase()));
  return matches.length === 1 ? matches[0] : null;
}
