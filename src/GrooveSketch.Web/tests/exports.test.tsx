// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import extensibleDocument from "../../../tests/fixtures/documents/extensible-tracks-v1.json";
import generatedDocument from "../../../tests/fixtures/documents/generated-v1.json";
import minimalDocument from "../../../tests/fixtures/documents/minimal-v1.json";
import App from "../src/App";
import * as apiModule from "../src/api";
import { initialRequest } from "../src/domain";
import { packageFilename } from "../src/archiveFilename";
import { parsePortableDocument } from "../src/portableDocument";
import { portableDocumentFilename } from "../src/portableDocumentFiles";
import type { PreviewHandle } from "../src/Preview";
import type { Sketch } from "../src/sketch";
import type { GenerationPackage } from "../src/types";

vi.mock("../src/Preview", async () => {
  const { forwardRef, useImperativeHandle } = await import("react");
  return {
    default: forwardRef<PreviewHandle, { sketch?: Sketch | null; pkg: GenerationPackage }>(function MockPreview({ sketch, pkg }, ref) {
      useImperativeHandle(ref, () => ({
        stop() {}, currentSketch: () => sketch ?? null,
        currentBassNotes: () => sketch?.tracks.find((track) => track.role === "bass")?.notes ?? pkg.notes ?? [],
      }), [sketch, pkg]);
      return null;
    }),
  };
});

const pkg: GenerationPackage = {
  version: 1, engineVersion: "1.0.0", seed: 7, notes: [], statistics: null,
  effectiveConfiguration: {
    ...initialRequest, seed: 7, requestedProgression: null,
    progressionId: "x", progressionName: "X", chordSequence: ["i"],
    sections: [{ name: "Section", style: "Acid", bars: 8,
      behavior: { movement: 10, groove: 20, mutation: 30, tension: 40, repetition: 50 } }],
  },
};

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

let container: HTMLDivElement;
let root: Root;
let fetchMock: ReturnType<typeof vi.fn>;

function button(name: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find((item) => item.textContent === name);
  if (!found) throw new Error(`Button not found: ${name}`);
  return found;
}

async function generate() {
  await act(async () => {
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function chooseMenuAction(menuId: string, name: string) {
  const toggle = container.querySelector<HTMLButtonElement>(`[aria-controls="${menuId}"]`)!;
  if (toggle.getAttribute("aria-expanded") !== "true") await act(async () => toggle.click());
  expect(container.querySelector<HTMLElement>(`#${menuId}`)!.hidden).toBe(false);
  await act(async () => button(name).click());
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
}

async function uploadPortableDocument(value: unknown, name = "document.groovesketch.json", raw = false) {
  const input = container.querySelector<HTMLInputElement>('input[accept*=".groovesketch.json"]')!;
  const file = new File([raw ? String(value) : JSON.stringify(value)], name, { type: "application/json" });
  Object.defineProperty(input, "files", { configurable: true, value: [file] });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
}

async function blobText(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function setBassChannel(channel: number) {
  const input = [...container.querySelectorAll("label")].find((label) => label.textContent?.includes("Bass export MIDI channel (1–16)"))!
    .querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(channel));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function setRange(input: HTMLInputElement, value: number) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  fetchMock = vi.fn((path: string) => {
    if (path === "/api/presets") return Promise.resolve(json(["Acid"]));
    if (path === "/api/progressions") return Promise.resolve(json([{ id: "x", name: "X", description: "", chordSequence: ["i"], mood: "", suggestedUse: "" }]));
    if (path === "/api/generate/package") return Promise.resolve(json(pkg));
    throw new Error(`Unexpected request: ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<App />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("MIDI export actions", () => {
  it("shows character overrides and defaults in the collapsed settings and generated request", async () => {
    const character = container.querySelector<HTMLDetailsElement>(".character-module")!;
    expect(character.open).toBe(false);
    await act(async () => character.querySelector("summary")!.click());
    const movement = container.querySelector<HTMLInputElement>('#character-movement')!;
    const groove = container.querySelector<HTMLInputElement>('#character-groove')!;
    expect(movement.getAttribute("aria-valuetext")).toBe("Style default");
    await setRange(movement, 73);
    await setRange(groove, 42);
    expect(movement.getAttribute("aria-valuetext")).toBe("73");
    const humanization = [...container.querySelectorAll("summary")].find((item) => item.textContent?.startsWith("MIDI & humanization"))!;
    expect(humanization.textContent).toContain("Velocity 100");
    expect(humanization.closest("details")?.open).toBe(false);
    const panel = container.querySelector<HTMLDetailsElement>(".settings-panel")!;
    await act(async () => panel.querySelector("summary")!.click());
    const snapshot = panel.querySelector(".settings-snapshot")!;
    expect(character.querySelector("summary")?.textContent).toContain("movement: 73");
    expect(character.querySelector("summary")?.textContent).toContain("groove: 42");
    expect(character.querySelector("summary")?.textContent).toContain("mutation: style default");
    expect(snapshot.textContent).toContain("Unapplied settings");
    await act(async () => panel.querySelector("summary")!.click());
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Use style default for movement"]')!.click());
    expect(movement.getAttribute("aria-valuetext")).toBe("Style default");
    await generate();
    const request = JSON.parse(fetchMock.mock.calls.find(([path]) => path === "/api/generate/package")![1].body);
    expect(request.movement).toBeNull();
    expect(request.groove).toBe(42);
  });

  it("preserves per-section behavior edits alongside global character overrides", async () => {
    await generate();
    const section = [...container.querySelectorAll("details")].find((item) => item.querySelector("summary")?.textContent?.startsWith("Section behavior"))!;
    await setRange(section.querySelector<HTMLInputElement>('input[type="range"]')!, 31);
    await setRange(container.querySelector<HTMLInputElement>('#character-groove')!, 77);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchMock.mockResolvedValueOnce(json(pkg));
    await generate();
    const request = JSON.parse(fetchMock.mock.calls.find(([path]) => path === "/api/package/regenerate")![1].body);
    expect(request.effectiveConfiguration.groove).toBe(77);
    expect(request.effectiveConfiguration.sections[0].behavior).toMatchObject({ movement: 31, groove: 77 });
  });

  it("collapses settings without losing edits", async () => {
    const panel = container.querySelector<HTMLDetailsElement>(".settings-panel")!;
    const summary = panel.querySelector("summary")!;
    const tempo = [...panel.querySelectorAll("label")].find((label) => label.textContent?.startsWith("Tempo"))!.querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(tempo, "145");
      tempo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(panel.open).toBe(true);
    await act(async () => summary.click());
    expect(panel.open).toBe(false);
    await act(async () => summary.click());
    expect(panel.open).toBe(true);
    expect(tempo.value).toBe("145");
  });

  it("collapses Character independently of Settings and retains its values", async () => {
    const settings = container.querySelector<HTMLDetailsElement>(".settings-panel")!;
    const character = container.querySelector<HTMLDetailsElement>(".character-module")!;
    expect(settings.contains(character)).toBe(false);
    expect(character.open).toBe(false);
    await act(async () => character.querySelector("summary")!.click());
    await setRange(character.querySelector<HTMLInputElement>("#character-movement")!, 63);
    await act(async () => settings.querySelector("summary")!.click());
    expect(settings.open).toBe(false);
    expect(character.open).toBe(true);
    await act(async () => character.querySelector("summary")!.click());
    expect(character.querySelector("summary")?.textContent).toContain("movement: 63");
    await act(async () => settings.querySelector("summary")!.click());
    expect(character.open).toBe(false);
    await act(async () => character.querySelector("summary")!.click());
    expect(character.querySelector<HTMLInputElement>("#character-movement")!.value).toBe("63");
  });

  it("keeps tempo and arrangement bar units in their labels", async () => {
    const labels = () => [...container.querySelectorAll(".sound-settings label")];
    expect(labels().find((label) => label.textContent?.startsWith("Tempo"))?.firstChild?.textContent).toBe("Tempo (BPM)");
    const mode = labels().find((label) => label.textContent?.startsWith("Mode"))!.querySelector("select")!;
    await act(async () => { mode.value = "arrangement"; mode.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(labels().find((label) => label.textContent?.startsWith("Bars"))?.firstChild?.textContent).toBe("Bars (per section)");
  });

  it("groups document actions and shows the generated summary in the playback sidebar", async () => {
    const nav = container.querySelector("nav")!;
    expect([...nav.querySelectorAll(".workspace-menu > button")].map((item) => item.textContent)).toEqual([
      "Document ▾", "Share ▾", "MIDI ▾",
    ]);
    for (const [id, names] of [
      ["document-options", ["Export document", "Import document", "Save package", "Load package"]],
      ["share-options", ["Create share code", "Load share code"]],
      ["download-options", ["Download Bass + Chords MIDI", "Download Bass MIDI"]],
    ] as const) {
      const options = nav.querySelector<HTMLElement>(`#${id}`)!;
      expect(options.hidden).toBe(true);
      for (const name of names) expect(options.contains(button(name))).toBe(true);
    }
    expect(nav.querySelectorAll(".primary")).toHaveLength(1);
    expect(nav.querySelector(".primary")?.textContent).toBe("Generate Sketch");
    expect(container.querySelector("h1")?.textContent).toBe("GrooveSketch MIDI");
    expect(button("Save package").disabled).toBe(true);
    await generate();
    expect(button("Save package").disabled).toBe(false);
    expect(button("Create share code").disabled).toBe(false);
    const settings = container.querySelector(".sound-settings")!;
    const summary = container.querySelector("aside .result-summary")!;
    expect(settings.querySelector(".result-summary")).toBeNull();
    expect(summary.closest("details")).toBeNull();
    expect(summary.closest('[aria-live="polite"]')).not.toBeNull();
    expect(container.querySelector(".announcements")?.textContent).not.toContain("Bassline generated.");
    expect(summary.textContent).toContain("Generated bassline:");
    expect(settings.textContent).toContain("SHAPE YOUR SOUND");
    expect(summary.textContent).toContain("X (i) · Seed 7 · Engine 1.0.0");
    const before = summary.textContent;
    await setBassChannel(2);
    expect(summary.textContent).toBe(before);
    expect(container.textContent).toContain("Settings changed.");
    expect(button("Generate Bass Package").form).toBe(container.querySelector("form"));
    const toolbar = container.querySelector('[aria-label="Workspace actions"]')!;
    expect(toolbar.contains(button("Generate Sketch"))).toBe(true);
    expect(toolbar.contains(button("Generate Bass Package"))).toBe(false);
    expect(settings.parentElement?.contains(button("Generate Bass Package"))).toBe(true);
    expect(settings.contains(toolbar)).toBe(false);
    expect(container.querySelector(".creative-bar")).toBeNull();
  });

  it("imports and exports a portable GrooveSketch document through the file controls", async () => {
    const download = vi.spyOn(apiModule, "download").mockImplementation(() => {});

    await uploadPortableDocument(minimalDocument);
    expect(container.querySelector(".announcements")?.textContent).toContain("GrooveSketch document loaded.");
    expect(button("Export document").disabled).toBe(false);

    await chooseMenuAction("document-options", "Export document");

    expect(download).toHaveBeenCalledOnce();
    const [blob, filename] = download.mock.calls[0];
    expect(filename).toMatch(/^groovesketch-document-custom-c-major-120bpm-seed-unknown-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.groovesketch\.json$/);
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blobText(blob))).toMatchObject({
      format: "groovesketch.document",
      version: 1,
      tracks: [],
    });
  });

  it("saves the package with descriptive metadata and a timestamp in its filename", async () => {
    const download = vi.spyOn(apiModule, "download").mockImplementation(() => {});
    await generate();

    await chooseMenuAction("document-options", "Save package");

    expect(download).toHaveBeenCalledOnce();
    const [blob, filename] = download.mock.calls[0];
    expect(filename).toMatch(/^groovesketch-package-acid-a-minor-140bpm-seed-7-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z\.json$/);
    expect(JSON.parse(await blobText(blob))).toEqual(pkg);
  });

  it("imports a saved package via the document control using package replay", async () => {
    const download = vi.spyOn(apiModule, "download").mockImplementation(() => {});
    await generate();
    await chooseMenuAction("document-options", "Save package");
    const [blob, filename] = download.mock.calls[0];
    fetchMock.mockImplementationOnce((path: string) => {
      expect(path).toBe("/api/package/regenerate");
      return Promise.resolve(json(pkg));
    });

    await uploadPortableDocument(await blobText(blob), filename, true);

    expect(fetchMock).toHaveBeenLastCalledWith("/api/package/regenerate", expect.objectContaining({
      body: JSON.stringify(pkg),
    }));
    expect(container.querySelector(".announcements")?.textContent)
      .toContain("Generation package loaded and replayed. Preview tracks and edits are not included.");
  });

  it("keeps the existing sketch when a package replay fails", async () => {
    const download = vi.spyOn(apiModule, "download").mockImplementation(() => {});
    await uploadPortableDocument(extensibleDocument);
    fetchMock.mockResolvedValueOnce(json({ error: "Package is invalid." }, 400));

    await uploadPortableDocument(pkg);

    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Package is invalid.");
    await chooseMenuAction("document-options", "Export document");
    expect(JSON.parse(await blobText(download.mock.calls[0][0])).tracks).toEqual(extensibleDocument.tracks);
  });

  it("sanitizes package filename metadata and distinguishes save times", () => {
    const unusual = {
      ...pkg,
      seed: -42,
      effectiveConfiguration: { ...pkg.effectiveConfiguration, style: "Acid / House", rootNote: "C#", scaleType: "Major Pentatonic" },
    };
    const first = packageFilename(unusual, new Date("2026-12-19T17:00:00.001Z"));
    const second = packageFilename(unusual, new Date("2026-12-19T17:00:00.002Z"));

    expect(first).toBe("groovesketch-package-acid-house-csharp-major-pentatonic-140bpm-seed--42-2026-12-19T17-00-00-001Z.json");
    expect(second).not.toBe(first);
  });

  it("uses document metadata and provenance for descriptive portable filenames", () => {
    const savedAt = new Date("2026-12-19T17:00:00.001Z");
    const generated = parsePortableDocument(generatedDocument);
    generated.musical.key = "C#";
    generated.musical.style = "Acid / House";

    expect(portableDocumentFilename(generated, savedAt))
      .toBe("groovesketch-document-acid-house-csharp-minor-126bpm-seed-12345-2026-12-19T17-00-00-001Z.groovesketch.json");
    const noProvenance = parsePortableDocument(extensibleDocument);
    expect(portableDocumentFilename(noProvenance, savedAt))
      .toBe("groovesketch-document-custom-c-major-110bpm-seed-unknown-2026-12-19T17-00-00-001Z.groovesketch.json");
  });

  it("rejects malformed portable document files without replacing the current sketch", async () => {
    await uploadPortableDocument(minimalDocument);
    const before = container.querySelector(".result-summary")?.textContent;

    await uploadPortableDocument("{ malformed", "broken.groovesketch.json", true);

    expect(container.querySelector(".result-summary")?.textContent).toBe(before);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("not valid JSON");

    await uploadPortableDocument({
      ...minimalDocument,
      tracks: [{ id: "invalid", name: "Invalid", role: null, notes: [
        { midiNote: 128, startBeat: 0, durationBeats: 1, velocity: 100 },
      ] }],
    });

    expect(container.querySelector(".result-summary")?.textContent).toBe(before);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("not a valid GrooveSketch document");
  });

  it.each([
    ["generated", generatedDocument],
    ["extensible tracks", extensibleDocument],
  ] as const)("round-trips the %s fixture through the document file controls", async (_name, source) => {
    const download = vi.spyOn(apiModule, "download").mockImplementation(() => {});

    await uploadPortableDocument(source);
    await chooseMenuAction("document-options", "Export document");

    const firstExport = JSON.parse(await blobText(download.mock.calls[0][0])) as {
      tracks: unknown;
      provenance?: unknown;
    };
    expect(firstExport.tracks).toEqual(source.tracks);
    if ("provenance" in source && source.provenance)
      expect(firstExport.provenance).toMatchObject(source.provenance);
    else
      expect(firstExport.provenance).toBeNull();

    await uploadPortableDocument(firstExport);
    download.mockClear();
    await chooseMenuAction("document-options", "Export document");

    const secondExport = JSON.parse(await blobText(download.mock.calls[0][0])) as {
      tracks: unknown;
      provenance?: unknown;
    };
    expect(secondExport.tracks).toEqual(firstExport.tracks);
    expect(secondExport.provenance).toEqual(firstExport.provenance);
  });

  it("reports wrong-format and unsupported-version imports distinctly", async () => {
    await uploadPortableDocument({ ...minimalDocument, format: "other.document" });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("not a GrooveSketch document");

    await uploadPortableDocument({ ...minimalDocument, version: 2 });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("version is not supported");

    await uploadPortableDocument({ ...pkg, format: "other.document" });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("not a GrooveSketch document");
    expect(fetchMock.mock.calls.some(([path]) => path === "/api/package/regenerate")).toBe(false);
  });

  it.each(["document-options", "share-options", "download-options"])(
    "opens and dismisses %s with Escape and an outside click", async (id) => {
      const toggle = container.querySelector<HTMLButtonElement>(`[aria-controls="${id}"]`)!;
      const options = container.querySelector<HTMLElement>(`#${id}`)!;
      expect(options.hidden).toBe(true);
      await act(async () => toggle.click());
      expect(toggle.getAttribute("aria-expanded")).toBe("true");
      expect(options.hidden).toBe(false);
      await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
      expect(options.hidden).toBe(true);
      expect(document.activeElement).toBe(toggle);
      await act(async () => toggle.click());
      await act(async () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true })));
      expect(options.hidden).toBe(true);
    },
  );

  it("keeps only one workspace menu open and closes it when focus leaves", async () => {
    const documentToggle = container.querySelector<HTMLButtonElement>('[aria-controls="document-options"]')!;
    const shareToggle = container.querySelector<HTMLButtonElement>('[aria-controls="share-options"]')!;
    await act(async () => documentToggle.click());
    await act(async () => shareToggle.click());
    expect(container.querySelector<HTMLElement>("#document-options")!.hidden).toBe(true);
    expect(container.querySelector<HTMLElement>("#share-options")!.hidden).toBe(false);
    await act(async () => { shareToggle.focus(); button("Generate Sketch").focus(); });
    expect(container.querySelector<HTMLElement>("#share-options")!.hidden).toBe(true);
  });

  it("disables both exports until a package is generated", async () => {
    expect(button("Download Bass MIDI").disabled).toBe(true);
    expect(button("Download Bass + Chords MIDI").disabled).toBe(true);
    await generate();
    expect(button("Download Bass MIDI").disabled).toBe(false);
    expect(button("Download Bass + Chords MIDI").disabled).toBe(false);
  });

  it("warns based on the exported channel, not an unapplied channel change", async () => {
    await generate();
    expect(container.textContent).not.toContain("Bass and chords both use MIDI channel 2");
    await setBassChannel(2);
    expect(container.textContent).not.toContain("Bass and chords both use MIDI channel 2");

    const collision = { ...pkg, effectiveConfiguration: { ...pkg.effectiveConfiguration, channel: 1 } };
    fetchMock.mockResolvedValueOnce(json(collision));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await generate();
    expect(container.querySelector(".warning[role='status']")?.textContent).toContain("Bass and chords both use MIDI channel 2");
    expect(button("Download Bass + Chords MIDI").disabled).toBe(false);
    await setBassChannel(1);
    expect(container.textContent).toContain("Bass and chords both use MIDI channel 2");

    fetchMock.mockResolvedValueOnce(new Response("midi", { headers: { "content-type": "audio/midi" } }));
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: vi.fn().mockReturnValue("blob:test") }));
    vi.spyOn(window, "setTimeout").mockImplementation(() => 1);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await chooseMenuAction("download-options", "Download Bass + Chords MIDI");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/package/combined-midi", expect.objectContaining({ body: JSON.stringify(collision) }));
    expect(click).toHaveBeenCalledOnce();
  });

  it("downloads combined MIDI and disables exports while rendering", async () => {
    await generate();
    let resolveResponse!: (response: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveResponse = resolve; }));
    const createUrl = vi.fn().mockReturnValue("blob:test");
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: createUrl }));
    vi.spyOn(window, "setTimeout").mockImplementation(() => 1);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("bassline-and-chords.mid");
      expect(this.href).toBe("blob:test");
    });

    await chooseMenuAction("download-options", "Download Bass + Chords MIDI");
    expect(button("Download Bass MIDI").disabled).toBe(true);
    expect(button("Download Bass + Chords MIDI").disabled).toBe(true);
    expect(container.textContent).toContain("Rendering MIDI");
    expect(fetchMock).toHaveBeenLastCalledWith("/api/package/combined-midi", expect.objectContaining({
      method: "POST", body: JSON.stringify(pkg),
    }));
    await act(async () => resolveResponse(new Response("midi", { headers: { "content-type": "audio/midi" } })));
    expect(createUrl).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("MIDI download started");
    expect(button("Download Bass + Chords MIDI").disabled).toBe(false);
  });

  it("keeps the bass-only download separate", async () => {
    await generate();
    const toggle = container.querySelector<HTMLButtonElement>('[aria-label="MIDI downloads"]')!;
    await act(async () => toggle.click());
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: vi.fn().mockReturnValue("blob:bass") }));
    vi.spyOn(window, "setTimeout").mockImplementation(() => 1);
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("bassline.mid");
    });
    await chooseMenuAction("download-options", "Download Bass MIDI");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(fetchMock.mock.calls.some(([path]) => path === "/api/package/midi")).toBe(false);
    expect(click).toHaveBeenCalledOnce();
  });

  it("shows a combined export failure without downloading", async () => {
    await generate();
    fetchMock.mockResolvedValueOnce(json({ error: "Package is invalid." }, 400));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await chooseMenuAction("download-options", "Download Bass + Chords MIDI");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Package is invalid.");
    expect(click).not.toHaveBeenCalled();
    expect(button("Download Bass + Chords MIDI").disabled).toBe(false);
  });
});
