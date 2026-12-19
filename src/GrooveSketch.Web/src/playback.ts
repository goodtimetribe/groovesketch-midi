import type { GenerationPackage, NoteData } from "./types";
import { MidiInstrument, sendControlChange, sendProgramChange } from "./midi";
import { drumTrackForNote, hardwareTrackIds, hardwareTracks, melodicTrackIds, type DrumTrackId, type HardwareTrackId, type MelodicTrackId } from "./hardwareTracks";
import { defaultHardwarePatches, isHardwarePatch, type HardwarePatch } from "./hardwarePatches";
import { browserSounds, defaultTrackSounds, type BrowserSound, type BrowserSoundId } from "./trackSounds";
import { resolveLegacyTrackRoute, type ResolvedTrackRoute } from "./midiDeviceProfiles";
import { rc500RhythmKitCcValue, type Rc500RhythmControl } from "./rc500RhythmKit";
import { validateTrackDocuments, type TrackDocuments } from "./trackDocuments";

export type PlaybackState = "stopped" | "playing" | "paused";
type TrackId = string;
const drumTrackIds: DrumTrackId[] = ["drum1", "drum2", "drum3", "drum4"];
const routingIds = ["synth1", "synth2", "midi1", "midi2", "drum1"] as const;
export type TrackRouting = Pick<ResolvedTrackRoute, "output" | "channel" | "noteMap">;

function tracksForDocument(track: { notes: NoteData[] }, runtimeId: string): { track: string; note: NoteData }[] {
  return track.notes.map((note) => ({ track: runtimeId, note }));
}

// The transport owns timing; the instrument only needs a note and an audio time.
export interface PreviewInstrument {
  play(note: NoteData, start: number, duration: number): void;
  silence(): void;
}

class BassInstrument implements PreviewInstrument {
  private voices = new Set<{ oscillator: OscillatorNode; gain: GainNode }>();

  constructor(private context: AudioContext, private output: AudioNode, private sound: BrowserSoundId = "classic") {}

  setSound(sound: BrowserSoundId) {
    this.sound = sound;
  }

  play(note: NoteData, start: number, duration: number) {
    const preset: BrowserSound = browserSounds[this.sound];
    const oscillator = this.context.createOscillator();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    const voice = { oscillator, gain };
    const attack = Math.min(preset.attack, duration / 3);
    const release = Math.min(preset.release, duration / 3);
    const decay = Math.min(preset.decay, duration - attack - release);
    const level = note.velocity / 127 * preset.level;
    oscillator.type = preset.oscillator;
    oscillator.frequency.value = 440 * Math.pow(2, (note.midiNote - 69) / 12);
    filter.type = "lowpass";
    filter.frequency.value = preset.cutoff;
    filter.Q.value = preset.resonance;
    if (preset.filterEnd !== undefined) {
      filter.frequency.setValueAtTime(preset.cutoff, start);
      filter.frequency.linearRampToValueAtTime(preset.filterEnd, start + Math.min(0.18, duration));
    }
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    if (decay > 0) gain.gain.linearRampToValueAtTime(level * preset.sustain, start + attack + decay);
    gain.gain.setValueAtTime(level * preset.sustain, start + duration - release);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    oscillator.connect(filter).connect(gain).connect(this.output);
    this.voices.add(voice);
    oscillator.onended = () => {
      oscillator.disconnect(); filter.disconnect(); gain.disconnect();
      this.voices.delete(voice);
    };
    oscillator.start(start);
    oscillator.stop(start + duration);
  }

  silence() {
    for (const { oscillator, gain } of this.voices) {
      gain.disconnect();
      oscillator.stop();
    }
    this.voices.clear();
  }
}

export class PlaybackTransport {
  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  private instruments: Partial<Record<TrackId, PreviewInstrument>> = {};
  private mutedTracks = new Set<TrackId>();
  private sounds = { ...defaultTrackSounds };
  private patches = { ...defaultHardwarePatches };
  private notes: { track: TrackId; note: NoteData }[] = [];
  private secondsPerBeat = 0;
  private duration = 0;
  private offset = 0;
  private startedAt = 0;
  private nextNote = 0;
  private nextCycle = 0;
  private looping = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private revision = 0;
  private volume = 75;
  private rc500RhythmKit: Rc500RhythmControl | null = null;
  private routes: Record<TrackId, TrackRouting> = {
    synth1: { output: null, channel: hardwareTracks.synth1.defaultChannel, noteMap: undefined },
    synth2: { output: null, channel: hardwareTracks.synth2.defaultChannel, noteMap: undefined },
    midi1: { output: null, channel: hardwareTracks.midi1.defaultChannel, noteMap: undefined },
    midi2: { output: null, channel: hardwareTracks.midi2.defaultChannel, noteMap: undefined },
    drum1: { output: null, channel: hardwareTracks.drum1.defaultChannel, noteMap: undefined },
    drum2: { output: null, channel: hardwareTracks.drum2.defaultChannel, noteMap: undefined },
    drum3: { output: null, channel: hardwareTracks.drum3.defaultChannel, noteMap: undefined },
    drum4: { output: null, channel: hardwareTracks.drum4.defaultChannel, noteMap: undefined },
  };
  private documentHardwareIds: Record<string, string> = {};
  state: PlaybackState = "stopped";

  constructor(private onStateChange: (state: PlaybackState) => void, private onError: (message: string) => void = () => {}) {}

  setDestination(output: MIDIOutput | null) {
    this.setRouting(output, this.routes.synth1.channel);
  }

  setRouting(output: MIDIOutput | null, channel: number) {
    this.setTrackRoutings({
      synth1: { output, channel }, synth2: this.routes.synth2,
      midi1: this.routes.midi1, midi2: this.routes.midi2,       drum1: this.routes.drum1,
    });
  }

  setTrackRoutings(routes: Record<"synth1" | "synth2", TrackRouting> & Partial<Record<"midi1" | "midi2" | "drum1", TrackRouting>>) {
    const legacy = (id: string, route: TrackRouting): TrackRouting =>
      route.noteMap === undefined ? resolveLegacyTrackRoute(id, route.output, route.channel) : route;
    const next = { synth1: legacy("synth1", routes.synth1), synth2: legacy("synth2", routes.synth2),
      midi1: legacy("midi1", routes.midi1 ?? this.routes.midi1),
      midi2: legacy("midi2", routes.midi2 ?? this.routes.midi2),
      drum1: legacy("drum1", routes.drum1 ?? this.routes.drum1) };
    for (const route of Object.values(next)) {
      if (!Number.isInteger(route.channel) || route.channel < 0 || route.channel > 15)
        throw new RangeError("MIDI channel must be between 0 and 15.");
    }

    if (routingIds.some((id, i) => routingIds.slice(i + 1).some((other) =>
      next[id].output && next[id].output === next[other].output && next[id].channel === next[other].channel)))
      throw new Error("Tracks must use different channels on the same MIDI output.");
    if (routingIds.every((id) =>
      this.routes[id].output === next[id].output && this.routes[id].channel === next[id].channel)) return;
    const changedTracks = melodicTrackIds.filter((id) =>
      this.routes[id].output !== next[id].output || this.routes[id].channel !== next[id].channel);
    const playing = this.state === "playing";
    if (playing) this.offset = this.position();
    this.clearScheduled();
    this.routes = {
      ...this.routes,
      synth1: { ...next.synth1 }, synth2: { ...next.synth2 },
      midi1: { ...next.midi1 }, midi2: { ...next.midi2 },
      drum1: { ...next.drum1 }, drum2: { ...next.drum1 }, drum3: { ...next.drum1 }, drum4: { ...next.drum1 },
    };
    this.instruments = {};
    if (playing && this.context) {
      try {
        this.beginPlayback();
      } catch {
        this.clearScheduled();
        this.setState("paused");
        this.onError("Playback failed. Check the output devices and browser audio settings.");
      }
    } else {
      for (const id of changedTracks) this.trySendPatch(id);
    }
  }

  /** Resolves stable document IDs through the current hardware compatibility adapter. */
  setTrackDocuments(tracks: TrackDocuments) {
    validateTrackDocuments(tracks);
    const previousExtraIds = Object.values(this.documentHardwareIds)
      .filter((id) => !hardwareTrackIds.includes(id as HardwareTrackId));
    for (const id of previousExtraIds) delete this.routes[id];
    this.documentHardwareIds = Object.fromEntries(tracks.map((track, index) => [
      track.id, melodicTrackIds[index] ?? `document-track:${index}`,
    ]));
    for (const runtimeId of Object.values(this.documentHardwareIds)) {
      this.routes[runtimeId] ??= { output: null, channel: 0 };
    }
  }

  /** Applies runtime routes by stable document ID; output objects remain runtime-only. */
  setTrackDocumentRoutings(routes: Record<string, TrackRouting>) {
    const mapped: Record<"synth1" | "synth2" | "midi1" | "midi2" | "drum1", TrackRouting> = {
      synth1: this.routes.synth1, synth2: this.routes.synth2, midi1: this.routes.midi1,
      midi2: this.routes.midi2, drum1: this.routes.drum1,
    };
    let extraRouteChanged = false;
    const nextRoutes = { ...this.routes };
    for (const [trackId, route] of Object.entries(routes)) {
      const hardwareId = trackId === "drums" ? "drum1" : this.documentHardwareIds[trackId];
      if (!hardwareId) throw new RangeError(`The track route refers to an unknown track: ${trackId}.`);
      if (hardwareId in mapped) mapped[hardwareId as keyof typeof mapped] = route;
      else {
        extraRouteChanged ||= nextRoutes[hardwareId]?.output !== route.output || nextRoutes[hardwareId]?.channel !== route.channel;
        nextRoutes[hardwareId] = route;
      }
    }
    const activeRoutes = Object.entries(nextRoutes)
      .filter(([id]) => !(["drum2", "drum3", "drum4"] as const).includes(id as "drum2" | "drum3" | "drum4"))
      .map(([, route]) => route);
    if (activeRoutes.some((route, index) => activeRoutes.slice(index + 1)
      .some((other) => route.output && route.output === other.output && route.channel === other.channel)))
      throw new Error("Tracks must use different channels on the same MIDI output.");
    this.setTrackRoutings(mapped);
    for (const [id, route] of Object.entries(nextRoutes)) {
      if (!(id in mapped)) this.routes[id] = route;
    }
    if (extraRouteChanged && this.state === "playing") {
      this.offset = this.position();
      this.clearScheduled();
      try { this.beginPlayback(); }
      catch {
        this.clearScheduled();
        this.setState("paused");
        this.onError("Playback failed. Check the output devices and browser audio settings.");
      }
    }
  }

  setMidiChannel(channel: number) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 15) throw new RangeError("MIDI channel must be between 0 and 15.");
    if ((["synth2", "midi1", "midi2", "drum1"] as const).some((id) => {
      const route = this.routes[id];
      return this.routes.synth1.output && this.routes.synth1.output === route.output && channel === route.channel;
    })) throw new Error("Tracks must use different channels on the same MIDI output.");
    if (this.routes.synth1.channel === channel) return;
    this.routes.synth1.channel = channel;
    const instrument = this.instruments.synth1;
    if (instrument instanceof MidiInstrument) instrument.setChannel(channel);
    this.trySendPatch("synth1");
  }

  load(pkg: GenerationPackage, chordNotes: NoteData[] = [], drumNotes: NoteData[] = [],
    trackNotes?: Record<MelodicTrackId, NoteData[]>) {
    this.stop();
    this.notes = [
      ...(trackNotes
        ? (["synth1", "synth2", "midi1", "midi2"] as const).flatMap((track) => trackNotes[track].map((note) => ({ track, note })))
        : [
          ...(pkg.notes ?? []).map((note) => ({ track: "synth1" as const, note })),
          ...chordNotes.map((note) => ({ track: "synth2" as const, note })),
        ]),
      ...drumNotes.map((note) => ({ track: drumTrackForNote(note.midiNote), note })),
    ].sort((a, b) => a.note.startBeat - b.note.startBeat);
    this.secondsPerBeat = 60 / pkg.effectiveConfiguration.bpm;
    const bars = pkg.effectiveConfiguration.sections.reduce((sum, section) => sum + section.bars, 0);
    const lastNote = this.notes.reduce((end, { note }) => Math.max(end, note.startBeat + note.durationBeats), 0);
    this.duration = Math.max(bars * 4, lastNote) * this.secondsPerBeat;
  }

  loadTracks(pkg: GenerationPackage, drumNotes: NoteData[], tracks: TrackDocuments) {
    this.stop();
    this.setTrackDocuments(tracks);
    this.notes = [
      ...tracks.flatMap((track) => tracksForDocument(track, this.documentHardwareIds[track.id])),
      ...drumNotes.map((note) => ({ track: drumTrackForNote(note.midiNote), note })),
    ].sort((a, b) => a.note.startBeat - b.note.startBeat);
    this.secondsPerBeat = 60 / pkg.effectiveConfiguration.bpm;
    const bars = pkg.effectiveConfiguration.sections.reduce((sum, section) => sum + section.bars, 0);
    const lastNote = this.notes.reduce((end, { note }) => Math.max(end, note.startBeat + note.durationBeats), 0);
    this.duration = Math.max(bars * 4, lastNote) * this.secondsPerBeat;
  }

  setDrumNotes(drumNotes: NoteData[]) {
    const playing = this.state === "playing";
    if (playing) this.offset = this.position();
    this.clearScheduled();
    this.notes = [
      ...this.notes.filter(({ track }) => !drumTrackIds.some((id) => id === track)),
      ...drumNotes.map((note) => ({ track: drumTrackForNote(note.midiNote), note })),
    ].sort((a, b) => a.note.startBeat - b.note.startBeat);
    if (playing && this.context) {
      try {
        this.beginPlayback();
      } catch {
        this.clearScheduled();
        this.setState("paused");
        this.onError("Playback failed. Check the output devices and browser audio settings.");
      }
    }
  }

  setTrackEnabled(track: HardwareTrackId | string, enabled: boolean) {
    const targets: readonly TrackId[] = track === "drums" ? drumTrackIds : [this.documentHardwareIds[track] ?? track];
    this.setRuntimeTracksEnabled(targets, enabled);
  }

  setDocumentTrackEnabled(trackId: string, enabled: boolean) {
    const runtimeId = this.documentHardwareIds[trackId];
    if (!runtimeId) throw new RangeError(`Unknown document track: ${trackId}.`);
    this.setRuntimeTracksEnabled([runtimeId], enabled);
  }

  private setRuntimeTracksEnabled(targets: readonly TrackId[], enabled: boolean) {
    if (targets.every((id) => this.mutedTracks.has(id) === !enabled)) return;
    const playing = this.state === "playing";
    if (playing) {
      this.offset = this.position();
      this.clearScheduled();
    }
    for (const id of targets) {
      if (enabled) this.mutedTracks.delete(id);
      else this.mutedTracks.add(id);
    }
    if (playing && this.context) {
      try {
        this.beginPlayback();
      } catch {
        this.clearScheduled();
        this.setState("paused");
        this.onError("Playback failed. Check the output devices and browser audio settings.");
      }
    }
  }

  setTrackSound(track: MelodicTrackId, sound: BrowserSoundId) {
    this.sounds[track] = sound;
    const instrument = this.instruments[track];
    if (instrument instanceof BassInstrument) instrument.setSound(sound);
  }

  setTrackPatch(track: MelodicTrackId, patch: HardwarePatch) {
    if (!isHardwarePatch(patch)) throw new RangeError("MIDI program must be between 0 and 127.");
    if (this.patches[track] === patch) return;
    this.patches[track] = patch;
    if (this.state === "playing") this.trySendPatch(track);
  }

  setRc500RhythmKit(control: Rc500RhythmControl | null) {
    this.rc500RhythmKit = control;
    if (this.state === "playing" && control) {
      try { this.sendRc500RhythmKit(control); }
      catch { this.onError("RC-500 rhythm kit control failed. Check the control output and channel."); }
    }
  }

  private sendPatch(track: MelodicTrackId) {
    const patch = this.patches[track];
    const { output, channel } = this.routes[track];
    if (patch === null || !output) return;
    sendProgramChange(output, channel, patch);
  }

  private trySendPatch(track: MelodicTrackId) {
    try { this.sendPatch(track); }
    catch { this.onError("MIDI program change failed. Check the output device and try again."); }
  }

  setVolume(volume: number) {
    this.volume = volume;
    if (this.output && this.context) this.output.gain.setValueAtTime(volume / 100, this.context.currentTime);
  }

  setLoop(enabled: boolean) {
    if (this.looping === enabled) return;
    if (!enabled && this.state === "playing") {
      this.offset = this.position();
      this.clearScheduled();
      this.looping = false;
      try {
        this.beginPlayback();
      } catch {
        this.clearScheduled();
        this.setState("paused");
        this.onError("Playback failed. Check the output devices and browser audio settings.");
      }
      return;
    }
    this.looping = enabled;
    if (enabled && this.state === "playing") this.schedule();
  }

  get beat() {
    if (!this.secondsPerBeat) return 0;
    return this.position() / this.secondsPerBeat;
  }

  private position() {
    if (this.state !== "playing" || !this.context) return this.offset;
    const elapsed = this.offset + this.context.currentTime - this.startedAt;
    return this.looping && this.duration ? elapsed % this.duration : Math.min(this.duration, elapsed);
  }

  async play() {
    if (this.state === "playing" || !this.duration) return;
    const revision = ++this.revision;
    if (!this.context) {
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = this.volume / 100;
      this.output.connect(this.context.destination);
    }
    await this.context.resume();
    if (revision !== this.revision) return;
    if (Object.values(this.routes).some(({ output }) => output && output.state !== "connected")) {
      throw new Error("MIDI output disconnected.");
    }
    try {
      this.beginPlayback();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  private beginPlayback() {
    if (!this.context || !this.output) throw new Error("Audio context is unavailable.");
    if (Object.values(this.routes).some(({ output }) => output && output.state !== "connected"))
      throw new Error("MIDI output disconnected.");
    this.instruments = {};
    const activeIds = [...new Set([...this.notes.map(({ track }) => track), ...drumTrackIds])];
    for (const id of activeIds) {
      const { output, channel } = this.routes[id] ?? { output: null, channel: 0 };
      this.instruments[id] = output
        ? new MidiInstrument(output, this.context, channel)
        : new BassInstrument(this.context, this.output, id === "drum1" || !melodicTrackIds.includes(id as MelodicTrackId)
          ? "classic" : this.sounds[id as MelodicTrackId]);
    }
    for (const id of drumTrackIds) this.instruments[id] = this.instruments.drum1;
    for (const id of melodicTrackIds) if (this.instruments[id]) this.sendPatch(id);
    if (this.rc500RhythmKit) this.sendRc500RhythmKit(this.rc500RhythmKit);
    this.startedAt = this.context.currentTime;
    this.nextNote = 0;
    this.nextCycle = 0;
    while (this.nextNote < this.notes.length && this.notes[this.nextNote].note.startBeat * this.secondsPerBeat < this.offset) {
      const { track, note } = this.notes[this.nextNote++];
      const remaining = (note.startBeat + note.durationBeats) * this.secondsPerBeat - this.offset;
      if (remaining > 0 && !this.mutedTracks.has(track)) this.instruments[track]!.play(this.playbackNote(track, note), this.startedAt, remaining);
    }

    this.setState("playing");
    this.timer = setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  private sendRc500RhythmKit(control: Rc500RhythmControl) {
    sendControlChange(control.output, control.channel, control.controller, rc500RhythmKitCcValue(control.kit));
  }

  pause() {
    if (this.state !== "playing") {
      ++this.revision;
      return;
    }
    this.offset = this.position();
    this.clearScheduled();
    this.setState("paused");
  }

  stop() {
    this.clearScheduled();
    this.offset = 0;
    this.setState("stopped");
  }

  async restart() {
    this.stop();
    await this.play();
  }

  dispose() {
    this.stop();
    if (this.context) void this.context.close();
    this.context = null;
  }

  private clearScheduled() {
    ++this.revision;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const outputs = new Set(Object.keys(this.instruments)
      .filter((id) => this.instruments[id] instanceof MidiInstrument)
      .map((id) => this.routes[id]?.output)
      .filter((output): output is MIDIOutput => output !== null));
    for (const output of outputs) {
      try { output.clear(); }
      catch { this.onError("MIDI output could not be cleared. Check the device connection."); }
    }
    for (const instrument of new Set(Object.values(this.instruments)
      .filter((value): value is PreviewInstrument => value !== undefined))) {
      try {
        if (instrument instanceof MidiInstrument) instrument.silence(false);
        else instrument.silence();
      } catch {
        this.onError(instrument instanceof MidiInstrument
          ? "MIDI output could not be silenced. Check the device connection."
          : "Audio preview could not be silenced.");
      }
    }
    this.instruments = {};
  }

  private setState(state: PlaybackState) {
    this.state = state;
    this.onStateChange(state);
  }

  private schedule() {
    if (!this.context || this.state !== "playing") return;
    try {
      this.scheduleNotes();
    } catch {
      this.pause();
      this.onError(Object.values(this.routes).some(({ output }) => output)
        ? "MIDI playback failed. Check the output device and try again."
        : "Audio preview failed. Check your browser audio settings and try again.");
    }
  }

  private scheduleNotes() {
    if (!this.context) return;
    const elapsed = this.offset + this.context.currentTime - this.startedAt;
    if (!this.looping && elapsed >= this.duration) {
      this.stop();
      return;
    }
    if (!this.notes.length) return;
    if (this.looping && this.nextCycle < Math.floor(elapsed / this.duration)) {
      this.nextCycle = Math.floor(elapsed / this.duration);
      this.nextNote = 0;
    }
    const horizon = elapsed + 0.15;
    while (true) {
      if (this.nextNote >= this.notes.length) {
        if (!this.looping || (this.nextCycle + 1) * this.duration >= horizon) return;
        this.nextCycle++;
        this.nextNote = 0;
      }
      const noteStart = this.nextCycle * this.duration + this.notes[this.nextNote].note.startBeat * this.secondsPerBeat;
      if (noteStart >= horizon) return;
      const { track, note } = this.notes[this.nextNote++];
      const remaining = noteStart + note.durationBeats * this.secondsPerBeat - Math.max(elapsed, noteStart);
      if (remaining > 0 && !this.mutedTracks.has(track)) this.instruments[track]!.play(this.playbackNote(track, note),
        this.context.currentTime + Math.max(0, noteStart - elapsed), remaining);
    }
  }

  private playbackNote(track: TrackId, note: NoteData): NoteData {
    const mappedNote = this.routes[track].noteMap?.[note.midiNote];
    return mappedNote === undefined ? note : { ...note, midiNote: mappedNote };
  }
}
