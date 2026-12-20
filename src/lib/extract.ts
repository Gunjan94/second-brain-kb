import { createDocument, LibraryError, MAX_FILE_BYTES, parseTags } from "./library";
import type { DocKind, DocumentRecord } from "./types";

export const ACCEPTED_EXTENSIONS = [".txt", ".md", ".markdown", ".pdf", ".docx"];

function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

function baseName(name: string): string {
  const i = name.lastIndexOf(".");
  return (i > 0 ? name.slice(0, i) : name).replace(/[_-]+/g, " ").trim();
}

function markdownTitle(text: string): string | null {
  const m = /^#[ \t]+(.+?)[ \t]*#*[ \t]*$/m.exec(text);
  return m ? m[1].trim() : null;
}

async function pdfPages(buffer: ArrayBuffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    let text = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      text += item.str;
      text += item.hasEOL ? "\n" : " ";
    }
    pages.push(text.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").trim());
  }
  await doc.destroy();
  return pages;
}

/** Read a file entirely in the browser and return a ready-to-store document. */
export async function ingestFile(file: File, tags: string[] | string = []): Promise<DocumentRecord> {
  if (file.size > MAX_FILE_BYTES) {
    throw new LibraryError(`${file.name} is larger than ${MAX_FILE_BYTES / (1024 * 1024)} MB.`);
  }
  const ext = extensionOf(file.name);
  const tagList = parseTags(tags);
  if (ext === ".txt" || ext === ".md" || ext === ".markdown") {
    const text = await file.text();
    const isMd = ext !== ".txt";
    return createDocument({
      title: (isMd && markdownTitle(text)) || baseName(file.name),
      source: file.name,
      kind: isMd ? "md" : "txt",
      text,
      tags: tagList,
    });
  }
  if (ext === ".pdf") {
    const pages = await pdfPages(await file.arrayBuffer());
    if (pages.join("").trim().length < 20) {
      throw new LibraryError(`${file.name} has no text layer. Scanned PDFs need OCR, which this app does not do.`);
    }
    return createDocument({ title: baseName(file.name), source: file.name, kind: "pdf", text: "", pages, tags: tagList });
  }
  if (ext === ".docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return createDocument({ title: baseName(file.name), source: file.name, kind: "docx" as DocKind, text: result.value, tags: tagList });
  }
  throw new LibraryError(`${file.name}: only TXT, Markdown, PDF and DOCX files are supported (older .doc is not).`);
}
