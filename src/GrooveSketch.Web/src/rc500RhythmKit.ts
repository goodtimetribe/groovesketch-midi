import type { RoutingDestination } from "./routingProfiles";

/**
 * Kit names and order are documented by BOSS. The representative CC values
 * were established empirically against physical RC-500 hardware; BOSS does
 * not document this CC-value formula.
 */
export const rc500RhythmKits = [
  { id: "studio", name: "Studio", ccValue: 2 },
  { id: "live", name: "Live", ccValue: 8 },
  { id: "light", name: "Light", ccValue: 17 },
  { id: "heavy", name: "Heavy", ccValue: 25 },
  { id: "rock", name: "Rock", ccValue: 34 },
  { id: "metal", name: "Metal", ccValue: 42 },
  { id: "jazz", name: "Jazz", ccValue: 51 },
  { id: "brush", name: "Brush", ccValue: 59 },
  { id: "cajon", name: "Cajon", ccValue: 67 },
  { id: "drum-and-bass", name: "Drum&Bass", ccValue: 76 },
  { id: "r-and-b", name: "R&B", ccValue: 84 },
  { id: "dance", name: "Dance", ccValue: 93 },
  { id: "techno", name: "Techno", ccValue: 101 },
  { id: "dance-beats", name: "Dance Beats", ccValue: 110 },
  { id: "hiphop", name: "HipHop", ccValue: 118 },
  { id: "808-and-909", name: "808+909", ccValue: 125 },
] as const;

export type Rc500RhythmKit = typeof rc500RhythmKits[number]["id"];

export interface Rc500RhythmSettings {
  destination: RoutingDestination;
  controlChannel: number;
  kitControlCc: number;
  kit: Rc500RhythmKit;
}

export interface Rc500RhythmControl {
  output: MIDIOutput;
  channel: number;
  controller: number;
  kit: Rc500RhythmKit;
}

export function defaultRc500RhythmSettings(): Rc500RhythmSettings {
  return {
    destination: { kind: "midi", deviceId: null, deviceName: null, nameContains: "RC-500" },
    controlChannel: 8,
    kitControlCc: 20,
    kit: "studio",
  };
}

export function rc500RhythmKitCcValue(kit: Rc500RhythmKit): number {
  const entry = rc500RhythmKits.find((item) => item.id === kit);
  if (!entry) throw new RangeError(`Unknown RC-500 rhythm kit: ${kit}.`);
  return entry.ccValue;
}

export function validateRc500RhythmSettings(settings: Rc500RhythmSettings): void {
  if (!Number.isInteger(settings.controlChannel) || settings.controlChannel < 1 || settings.controlChannel > 16)
    throw new RangeError("RC-500 control channel must be between 1 and 16.");
  if (!Number.isInteger(settings.kitControlCc)
    || !((settings.kitControlCc >= 1 && settings.kitControlCc <= 31)
      || (settings.kitControlCc >= 64 && settings.kitControlCc <= 95)))
    throw new RangeError("RC-500 KIT control CC must be in the range 1-31 or 64-95.");
  if (!rc500RhythmKits.some((item) => item.id === settings.kit))
    throw new RangeError("RC-500 rhythm kit is invalid.");
  if (!settings.destination || typeof settings.destination !== "object"
    || settings.destination.kind !== "browser" && settings.destination.kind !== "midi")
    throw new RangeError("RC-500 control output is invalid.");
}

export function rc500RhythmKitControl(settings: Rc500RhythmSettings, output: MIDIOutput | null): Rc500RhythmControl | null {
  validateRc500RhythmSettings(settings);
  return output ? {
    output,
    channel: settings.controlChannel,
    controller: settings.kitControlCc,
    kit: settings.kit,
  } : null;
}
