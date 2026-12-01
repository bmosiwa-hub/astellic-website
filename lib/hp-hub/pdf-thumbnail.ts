"use client";

/**
 * Draws the first page of a PDF in the browser (Mozilla PDF.js) and returns a
 * small JPEG data URL for use as the document's cover thumbnail.
 */
const WIDTH = 360;

let workerSet = false;

export async function renderPdfThumbnail(data: ArrayBuffer | Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  if (!workerSet) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    workerSet = true;
  }
  const task = pdfjs.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data) });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: WIDTH / base.width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas isn't available.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    await task.destroy();
  }
}
