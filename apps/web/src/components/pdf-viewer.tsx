import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist/build/pdf.mjs";

GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

type PdfViewerProps = {
  fileUrl: string;
  title: string;
};

type PdfStatus =
  | { kind: "loading" }
  | { kind: "ready"; pageCount: number }
  | { kind: "error"; message: string };

export function PdfViewer({ fileUrl, title }: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<PdfStatus>({ kind: "loading" });

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    const target = container;

    let isCancelled = false;
    const loadingTask = getDocument(fileUrl);

    async function renderPdf() {
      try {
        setStatus({ kind: "loading" });
        const pdf = await loadingTask.promise;

        if (isCancelled) {
          return;
        }

        const renderWidth = Math.max(target.clientWidth - 32, 320);
        target.innerHTML = "";

        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = renderWidth / baseViewport.width;
          const viewport = page.getViewport({ scale });

          const pageShell = document.createElement("section");
          pageShell.className = "grid gap-2";

          const pageLabel = document.createElement("div");
          pageLabel.className =
            "text-[11px] uppercase tracking-[0.24em] text-muted-foreground";
          pageLabel.textContent = `Page ${pageNumber}`;

          const canvas = document.createElement("canvas");
          canvas.className = "w-full border border-border/80 bg-white shadow-sm";

          const context = canvas.getContext("2d");

          if (!context) {
            throw new Error("Canvas context not available");
          }

          const outputScale = window.devicePixelRatio || 1;
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;

          context.setTransform(outputScale, 0, 0, outputScale, 0, 0);

          await page.render({
            canvasContext: context,
            viewport,
          }).promise;

          if (isCancelled) {
            return;
          }

          pageShell.append(pageLabel, canvas);
          target.append(pageShell);
        }

        setStatus({ kind: "ready", pageCount: pdf.numPages });
      } catch (error) {
        if (isCancelled) {
          return;
        }

        const message = error instanceof Error ? error.message : "Failed to render PDF";
        setStatus({ kind: "error", message });
      }
    }

    void renderPdf();

    return () => {
      isCancelled = true;
      loadingTask.destroy();
    };
  }, [fileUrl]);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-border/80 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
        <span className="truncate">{title}</span>
        <span>
          {status.kind === "ready"
            ? `${status.pageCount} page(s)`
            : status.kind === "loading"
              ? "Rendering with PDF.js..."
              : "Render failed"}
        </span>
      </div>

      {status.kind === "loading" ? (
        <div className="grid min-h-[50vh] place-items-center border border-border/80 bg-muted/10">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" />
            Rendering PDF pages...
          </div>
        </div>
      ) : null}

      {status.kind === "error" ? (
        <div className="grid min-h-[30vh] place-items-center border border-destructive/30 bg-destructive/5 px-4 text-center text-xs text-destructive">
          <p>{status.message}</p>
        </div>
      ) : null}

      <div
        ref={containerRef}
        className={`grid gap-6 overflow-auto bg-zinc-100/70 p-4 ${
          status.kind === "loading" ? "hidden" : ""
        }`}
      />
    </div>
  );
}
