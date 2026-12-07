import { gunzipSync } from "node:zlib";

declare const PAPER_DUET_RESOURCES: Readonly<Record<string, string>>;
declare const PAPER_DUET_PDF_WORKER: string;
declare const PAPER_DUET_TRANSLATION_BRIDGE: string;

export function bundledPdfWorker(): string {
  return PAPER_DUET_PDF_WORKER;
}

export function bundledTranslationBridge(): string {
  return PAPER_DUET_TRANSLATION_BRIDGE;
}

export function bundledBytes(name: string): Uint8Array<ArrayBuffer> {
  const encoded = Object.prototype.hasOwnProperty.call(PAPER_DUET_RESOURCES, name)
    ? PAPER_DUET_RESOURCES[name] : undefined;
  if (!encoded) throw new Error(`Missing bundled resource: ${name}`);
  return Uint8Array.from(gunzipSync(Buffer.from(encoded, "base64")));
}
