import { archiveFilename } from "./archiveFilename";
import type { GrooveSketchDocumentV1 } from "./portableDocument";

const maximumPortableDocumentBytes = 50 * 1024 * 1024;

export function portableDocumentFilename(document: GrooveSketchDocumentV1, savedAt = new Date()): string {
  const { style, key, scale, tempoBpm } = document.musical;
  return archiveFilename("document", { style, key, scale, bpm: tempoBpm, seed: document.provenance?.seed }, savedAt);
}

export async function readPortableDocumentFile(file: File): Promise<unknown> {
  if (file.size > maximumPortableDocumentBytes)
    throw new Error("The selected GrooveSketch document exceeds the 50 MB import limit.");
  let text: string;
  try {
    text = typeof file.text === "function"
      ? await file.text()
      : await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(file);
      });
  } catch {
    throw new Error("Unable to read the selected file.");
  }
  try { return JSON.parse(text) as unknown; }
  catch { throw new Error("The selected file is not valid JSON."); }
}
