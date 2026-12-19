import type { GenerationPackage } from "./types";

function filenamePart(value: unknown): string {
  if (typeof value !== "string") return "unknown";
  return value.toLowerCase().replace(/#/g, "sharp")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 32).replace(/-+$/g, "") || "unknown";
}

interface ArchiveMetadata {
  style: string | null | undefined;
  key: string | null | undefined;
  scale: string | null | undefined;
  bpm: number | null | undefined;
  seed: number | null | undefined;
}

export function archiveFilename(kind: "package" | "document", metadata: ArchiveMetadata, savedAt = new Date()): string {
  const { style, key, scale, bpm, seed } = metadata;
  const tempo = typeof bpm === "number" && Number.isFinite(bpm) ? String(bpm).replace(".", "-") : "unknown";
  const timestamp = savedAt.toISOString().replace(/[:.]/g, "-");
  const seedPart = typeof seed === "number" && Number.isInteger(seed) ? seed : "unknown";
  const extension = kind === "document" ? ".groovesketch.json" : ".json";
  return `groovesketch-${kind}-${filenamePart(style)}-${filenamePart(key)}-${filenamePart(scale)}-${tempo}bpm-seed-${seedPart}-${timestamp}${extension}`;
}

export function packageFilename(pkg: GenerationPackage, savedAt = new Date()): string {
  const { style, rootNote, scaleType, bpm } = pkg.effectiveConfiguration;
  return archiveFilename("package", { style, key: rootNote, scale: scaleType, bpm, seed: pkg.seed }, savedAt);
}
