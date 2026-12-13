import { afterEach, describe, expect, it, vi } from "vitest";
import { createControlChangeMessage, MidiDevices, sendControlChange } from "../src/midi";

class Access extends EventTarget {
  outputs = new Map<string, { id: string; state: string }>();
}

afterEach(() => vi.unstubAllGlobals());

describe("MIDI device discovery", () => {
  it("requests access, refreshes connected outputs, and follows device changes", async () => {
    const access = new Access();
    const output = { id: "circuit", state: "connected" };
    access.outputs.set(output.id, output);
    access.outputs.set("offline", { id: "offline", state: "disconnected" });
    const request = vi.fn().mockResolvedValue(access);
    vi.stubGlobal("navigator", { requestMIDIAccess: request });
    const changes = vi.fn();
    const devices = new MidiDevices(changes);
    await devices.refresh();
    expect(request).toHaveBeenCalledTimes(1);
    expect(changes).toHaveBeenLastCalledWith([output]);
    output.state = "disconnected";
    access.dispatchEvent(new Event("statechange"));
    expect(changes).toHaveBeenLastCalledWith([]);
    await devices.refresh();
    expect(request).toHaveBeenCalledTimes(1);
    devices.dispose();
    access.dispatchEvent(new Event("statechange"));
    expect(changes).toHaveBeenCalledTimes(3);
  });

  describe("MIDI Control Change diagnostics", () => {
    it.each([
      [1, [0xb0, 20, 0]],
      [16, [0xbf, 20, 127]],
    ])("creates the correct status byte for channel %s", (channel, expected) => {
      expect(createControlChangeMessage(channel, 20, channel === 1 ? 0 : 127)).toEqual(expected);
    });

    it("creates the RC-500 experiment messages without encoding device behavior", () => {
      expect(createControlChangeMessage(8, 20, 0)).toEqual([0xb7, 20, 0]);
      expect(createControlChangeMessage(8, 20, 127)).toEqual([0xb7, 20, 127]);
    });

    it("accepts minimum and maximum valid controller and value fields", () => {
      expect(createControlChangeMessage(1, 0, 0)).toEqual([0xb0, 0, 0]);
      expect(createControlChangeMessage(16, 127, 127)).toEqual([0xbf, 127, 127]);
    });

    it.each([
      [0, 20, 0, "channel"],
      [17, 20, 0, "channel"],
      [8.5, 20, 0, "channel"],
      [8, -1, 0, "CC number"],
      [8, 128, 0, "CC number"],
      [8, 20.5, 0, "CC number"],
      [8, 20, -1, "CC value"],
      [8, 20, 128, "CC value"],
      [8, 20, 0.5, "CC value"],
    ])("rejects invalid %s input", (channel, controller, value) => {
      expect(() => createControlChangeMessage(channel, controller, value)).toThrow();
    });

    it("sends a validated message through a connected output", () => {
      const output = { state: "connected", send: vi.fn() } as unknown as MIDIOutput;
      sendControlChange(output, 8, 20, 127);
      expect(output.send).toHaveBeenCalledWith([0xb7, 20, 127]);
    });

    it("reports unavailable outputs without sending or touching note state", () => {
      const note = { midiNote: 60, velocity: 100, startBeat: 0, durationBeats: 1 };
      expect(() => sendControlChange(null, 8, 20, 127)).toThrow(/unavailable/);
      expect(note).toEqual({ midiNote: 60, velocity: 100, startBeat: 0, durationBeats: 1 });
      const output = { state: "disconnected", send: vi.fn() } as unknown as MIDIOutput;
      expect(() => sendControlChange(output, 8, 20, 127)).toThrow(/disconnected/);
      expect(output.send).not.toHaveBeenCalled();
    });
  });

  it("reports unsupported browsers and denied permission", async () => {
    vi.stubGlobal("navigator", {});
    const devices = new MidiDevices(() => {});
    await expect(devices.refresh()).rejects.toThrow("not supported");
    vi.stubGlobal("navigator", { requestMIDIAccess: vi.fn().mockRejectedValue(new Error("denied")) });
    await expect(devices.refresh()).rejects.toThrow("denied or unavailable");
  });

  it("does not subscribe or report devices after disposal during a permission request", async () => {
    let resolve!: (access: Access) => void;
    vi.stubGlobal("navigator", { requestMIDIAccess: () => new Promise<Access>((done) => { resolve = done; }) });
    const changes = vi.fn();
    const devices = new MidiDevices(changes);
    const pending = devices.refresh();
    devices.dispose();
    const access = new Access();
    resolve(access);
    await pending;
    access.dispatchEvent(new Event("statechange"));
    expect(changes).not.toHaveBeenCalled();
  });
});
