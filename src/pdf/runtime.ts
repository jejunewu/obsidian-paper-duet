import type * as PdfJs from "pdfjs-dist";
import { bundledBytes, bundledPdfWorker } from "../bundled-assets";

let loaded: Promise<typeof PdfJs> | undefined;
let workerUrl: string | undefined;
let sharedWorker: PdfJs.PDFWorker | undefined;

export function disposePdfRuntime(readers: Promise<void>[]): void {
  const worker = sharedWorker;
  const url = workerUrl;
  sharedWorker = undefined;
  workerUrl = undefined;
  loaded = undefined;
  void Promise.allSettled(readers).then(() => {
    worker?.destroy();
    if (url) URL.revokeObjectURL(url);
  });
}

export function pdfRuntime(): Promise<typeof PdfJs> {
  loaded ??= import("pdfjs-dist");
  return loaded;
}

class BundledCMapReader {
  async fetch({ name }: { name: string }) {
    return { cMapData: bundledBytes(`cmaps/${name}.bcmap`), isCompressed: true };
  }
}

class BundledStandardFontReader {
  async fetch({ filename }: { filename: string }) {
    return bundledBytes(`standard_fonts/${filename}`);
  }
}

export async function openPdf(bytes: Uint8Array): Promise<PdfJs.PDFDocumentProxy> {
  const runtime = pdfRuntime();
  const pdfjs = await runtime;
  if (runtime !== loaded) throw new Error("PDF 阅读器已关闭");
  workerUrl ??= URL.createObjectURL(
    new Blob([bundledPdfWorker()], { type: "text/javascript" }),
  );
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  // The runtime owns the worker, so closing one PDF leaves other pages and tabs available.
  sharedWorker ??= new pdfjs.PDFWorker();
  return pdfjs.getDocument({
    worker: sharedWorker,
    data: new Uint8Array(bytes),
    CMapReaderFactory: BundledCMapReader,
    StandardFontDataFactory: BundledStandardFontReader,
    useWorkerFetch: false,
    isEvalSupported: false,
  }).promise;
}
