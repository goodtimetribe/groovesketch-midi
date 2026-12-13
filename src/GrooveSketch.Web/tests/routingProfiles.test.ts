import { describe, expect, it } from "vitest";
import {
  defaultRoutingProfiles, deleteProfile, loadRoutingProfiles, putProfile, resolveOutput,
  routingProfilesKey, saveRoutingProfiles, type RoutingProfile,
} from "../src/routingProfiles";
import { defaultRc500RhythmSettings } from "../src/rc500RhythmKit";

class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() { return this.items.size; }
  clear() { this.items.clear(); }
  getItem(key: string) { return this.items.get(key) ?? null; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  removeItem(key: string) { this.items.delete(key); }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe("routing profiles", () => {
  it("creates, updates, deletes, and persists profiles and the active selection", () => {
    const storage = new MemoryStorage();
    const initial = loadRoutingProfiles(storage);
    expect(initial.profiles.map((p) => p.name)).toEqual([
      "Browser Preview", "Circuit Tracks Synth 1", "Circuit Tracks Synth 2",
      "External MIDI Channel 3", "External MIDI Channel 4",
    ]);
    const profile: RoutingProfile = {
      id: "fl", name: " FL Studio ", routing: {
        destination: { kind: "midi", deviceId: "loop", deviceName: "loopMIDI" }, channel: 0, instrument: "bass",
      },
      chordRouting: { destination: { kind: "browser" }, channel: 1, instrument: "bass" },
      drumRouting: { destination: { kind: "browser" }, channel: 9, instrument: "bass" },
    };
    const created = putProfile(initial, profile);
    expect(created.activeId).toBe("fl");
    expect(created.profiles.at(-1)?.name).toBe("FL Studio");
    const updated = putProfile(created, { ...profile, name: "FL Studio",     routing: { ...profile.routing, channel: 2 } });
    expect(updated.profiles.at(-1)?.routing.channel).toBe(2);
    expect(updated.profiles).toHaveLength(6);
    saveRoutingProfiles(storage, updated);
    expect(loadRoutingProfiles(storage)).toEqual(updated);
    const deleted = deleteProfile(loadRoutingProfiles(storage), "fl");
    saveRoutingProfiles(storage, deleted);
    expect(loadRoutingProfiles(storage)).toEqual(deleted);
    expect(deleted.activeId).toBe("browser");
    expect(deleted.profiles).toHaveLength(5);
    expect(() => putProfile(deleted, { ...profile, name: "browser preview" })).toThrow("already exists");
    expect(() => putProfile(deleted, { ...profile, name: "  " })).toThrow("valid profile");
  });

  it("does not silently accept corrupt or unsupported saved profiles", () => {
    const storage = new MemoryStorage();
    storage.setItem(routingProfilesKey, "{");
    expect(() => loadRoutingProfiles(storage)).toThrow();
    storage.setItem(routingProfilesKey, JSON.stringify({ version: 5, activeId: null, profiles: [] }));
    expect(() => loadRoutingProfiles(storage)).toThrow("Invalid routing profiles");
    expect(storage.getItem(routingProfilesKey)).toContain('"version":5');
  });

  it("migrates version 1 profiles without changing bass routes or overwriting storage", () => {
    const storage = new MemoryStorage();
    const routing = { destination: { kind: "midi", deviceId: "device", deviceName: "Circuit" }, channel: 3, instrument: "bass" };
    const saved = JSON.stringify({ version: 1, activeId: "old", profiles: [{ id: "old", name: "Old", routing }] });
    storage.setItem(routingProfilesKey, saved);
    const loaded = loadRoutingProfiles(storage);
    expect(loaded.version).toBe(4);
    expect(loaded.profiles[0].routing).toEqual(routing);
    expect(loaded.profiles[0].chordRouting).toEqual({ destination: { kind: "browser" }, channel: 1, instrument: "bass" });
    expect(loaded.profiles[0].drumRouting).toEqual({ destination: { kind: "browser" }, channel: 9, instrument: "bass" });
    expect(storage.getItem(routingProfilesKey)).toBe(saved);
  });

  it("migrates version 2 chord routes and defaults drums to channel 10", () => {
    const storage = new MemoryStorage();
    const { drumRouting: _drumRouting, ...oldProfile } = defaultRoutingProfiles().profiles[0];
    const saved = JSON.stringify({ version: 2, activeId: oldProfile.id, profiles: [oldProfile] });
    storage.setItem(routingProfilesKey, saved);
    const loaded = loadRoutingProfiles(storage);
    expect(loaded.profiles[0].chordRouting).toEqual(oldProfile.chordRouting);
    expect(loaded.profiles[0].drumRouting.channel).toBe(9);
    expect(storage.getItem(routingProfilesKey)).toBe(saved);
  });

  it("migrates known Circuit Tracks routes to explicit profile targets", () => {
    const storage = new MemoryStorage();
    const saved = JSON.stringify({
      version: 3, activeId: "old", profiles: [{
        id: "old", name: "Old",
        routing: { destination: { kind: "midi", deviceId: "device", deviceName: "Circuit Tracks" }, channel: 0, instrument: "bass" },
        chordRouting: { destination: { kind: "browser" }, channel: 1, instrument: "bass" },
        drumRouting: { destination: { kind: "midi", deviceId: "device", deviceName: "Circuit Tracks" }, channel: 9, instrument: "bass" },
      }],
    });
    storage.setItem(routingProfilesKey, saved);
    const loaded = loadRoutingProfiles(storage);
    expect(loaded.version).toBe(4);
    expect(loaded.profiles[0].routing).toMatchObject({ deviceProfileId: "circuit-tracks", targetId: "synth1" });
    expect(loaded.profiles[0].drumRouting).toMatchObject({ deviceProfileId: "circuit-tracks", targetId: "drums" });
  });

  it("resolves only a unique intended MIDI output and leaves browser routing independent", () => {
    const profiles = defaultRoutingProfiles().profiles;
    const first = { id: "one", name: "Circuit Tracks MIDI" } as MIDIOutput;
    const second = { id: "two", name: "Circuit Tracks MIDI" } as MIDIOutput;
    expect(resolveOutput(profiles[0].routing.destination, [first])).toBeNull();
    expect(resolveOutput(profiles[2].routing.destination, [first])).toBe(first);
    expect(resolveOutput(profiles[2].routing.destination, [first, second])).toBeNull();
    expect(resolveOutput(profiles[3].routing.destination, [first])).toBeNull();
    const saved = { kind: "midi" as const, deviceId: "two", deviceName: "Circuit Tracks MIDI" };
    expect(resolveOutput(saved, [first, second])).toBe(second);
    expect(resolveOutput(saved, [first])).toBe(first);
    expect(resolveOutput(saved, [])).toBeNull();
  });

  it("persists RC-500 performance settings while loading older profiles without them", () => {
    const storage = new MemoryStorage();
    const initial = defaultRoutingProfiles();
    const updated = putProfile(initial, {
      ...initial.profiles[0],
      rc500: { ...defaultRc500RhythmSettings(), kit: "cajon", controlChannel: 7, kitControlCc: 21 },
    });
    saveRoutingProfiles(storage, updated);
    expect(loadRoutingProfiles(storage).profiles[0].rc500).toMatchObject({
      kit: "cajon", controlChannel: 7, kitControlCc: 21,
    });
    const old = JSON.parse(JSON.stringify(updated));
    delete old.profiles[0].rc500;
    storage.setItem(routingProfilesKey, JSON.stringify(old));
    expect(loadRoutingProfiles(storage).profiles[0].rc500).toBeUndefined();
  });
});
