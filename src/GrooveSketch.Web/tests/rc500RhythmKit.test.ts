import { describe, expect, it } from "vitest";
import {
  defaultRc500RhythmSettings, rc500RhythmKitCcValue, rc500RhythmKitControl, rc500RhythmKits, validateRc500RhythmSettings,
} from "../src/rc500RhythmKit";

describe("RC-500 rhythm kit control", () => {
  it("represents the documented sixteen-kit order", () => {
    expect(rc500RhythmKits.map((kit) => kit.name)).toEqual([
      "Studio", "Live", "Light", "Heavy", "Rock", "Metal", "Jazz", "Brush",
      "Cajon", "Drum&Bass", "R&B", "Dance", "Techno", "Dance Beats", "HipHop", "808+909",
    ]);
  });

  it("maps every kit to its empirically verified representative CC value", () => {
    expect(rc500RhythmKits.map((kit) => kit.ccValue)).toEqual([
      2, 8, 17, 25, 34, 42, 51, 59, 67, 76, 84, 93, 101, 110, 118, 125,
    ]);
    expect(rc500RhythmKitCcValue("studio")).toBe(2);
    expect(rc500RhythmKitCcValue("cajon")).toBe(67);
    expect(rc500RhythmKitCcValue("drum-and-bass")).toBe(76);
    expect(rc500RhythmKitCcValue("808-and-909")).toBe(125);
  });

  it("validates configurable control settings without assuming the note channel", () => {
    const settings = defaultRc500RhythmSettings();
    expect(settings.controlChannel).toBe(8);
    expect(settings.kitControlCc).toBe(20);
    validateRc500RhythmSettings({ ...settings, controlChannel: 1, kitControlCc: 1 });
    validateRc500RhythmSettings({ ...settings, controlChannel: 16, kitControlCc: 95 });
    expect(() => validateRc500RhythmSettings({ ...settings, controlChannel: 0 })).toThrow();
    expect(() => validateRc500RhythmSettings({ ...settings, controlChannel: 17 })).toThrow();
    expect(() => validateRc500RhythmSettings({ ...settings, kitControlCc: 32 })).toThrow();
    expect(() => validateRc500RhythmSettings({ ...settings, kitControlCc: 63 })).toThrow();
    expect(() => validateRc500RhythmSettings({ ...settings, kitControlCc: 96 })).toThrow();
    expect(rc500RhythmKitControl(settings, null)).toBeNull();
  });
});
