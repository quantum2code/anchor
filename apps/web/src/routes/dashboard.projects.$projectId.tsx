import { Button } from "@anchor/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@anchor/ui/components/card";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileUp, Files, NotebookPen, Star } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { PdfViewer } from "@/components/pdf-viewer";
import { supabase } from "@/utils/supabase";
import { queryClient, trpc } from "@/utils/trpc";

export const Route = createFileRoute("/dashboard/projects/$projectId")({
  validateSearch: (search: Record<string, unknown>) => ({
    documentId:
      typeof search.documentId === "string" ? search.documentId : undefined,
  }),
  component: ProjectWorkspaceRoute,
});

type ProjectDocument = {
  id: string;
  title: string;
  originalName: string;
  sourceType: "pdf" | "doc" | "docx" | "txt" | "md";
  mimeType: string;
  textContent: string | null;
  storageBucket: string;
  storagePath: string;
  storageUrl: string;
  accessUrl: string;
  fileSize: number;
  createdAt: string;
};

const acceptedExtensions = new Set(["pdf", "doc", "docx", "txt", "md"]);

function ProjectWorkspaceRoute() {
  const navigate = useNavigate();
  const { projectId } = Route.useParams();
  const search = Route.useSearch();
  const projectQuery = useQuery(
    trpc.getProjectById.queryOptions({ projectId }),
  );

  const completeUploadedDocuments = useMutation(
    trpc.completeProjectDocumentUploads.mutationOptions({
      onSuccess: async (documents) => {
        const activeDocumentId = documents[0]?.id;
        await queryClient.invalidateQueries();
        toast.success(`${documents.length} file(s) uploaded`);

        if (activeDocumentId) {
          navigate({
            to: "/dashboard/projects/$projectId",
            params: { projectId },
            search: { documentId: activeDocumentId },
          });
        }
      },
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  );
  const createUploadUrls = useMutation(
    trpc.createProjectDocumentUploadUrls.mutationOptions({
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  );

  const setMainDocument = useMutation(
    trpc.setMainDocument.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries();
        toast.success("Main document updated");
      },
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  );

  if (projectQuery.isLoading) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <Card>
          <CardContent className="py-6 text-muted-foreground">
            Loading workspace...
          </CardContent>
        </Card>
      </main>
    );
  }

  if (!projectQuery.data) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6">
        <Card>
          <CardContent className="py-6 text-muted-foreground">
            Project not found.
          </CardContent>
        </Card>
      </main>
    );
  }

  const activeDocument =
    projectQuery.data.documents.find(
      (document) => document.id === search.documentId,
    ) ??
    projectQuery.data.documents[0] ??
    null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card className="border border-border/80 bg-card/80">
          <CardHeader>
            <CardTitle>{projectQuery.data.name}</CardTitle>
            <CardDescription>
              {projectQuery.data.description ||
                "Upload files to start shaping this research workspace."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 border border-border/70 px-2 py-1">
              <Files className="size-3.5" />
              {projectQuery.data.documents.length} file(s)
            </span>
            <span className="inline-flex items-center gap-2 border border-border/70 px-2 py-1">
              <Star className="size-3.5" />
              {projectQuery.data.mainDocumentId
                ? "Main document selected"
                : "No main document yet"}
            </span>
          </CardContent>
        </Card>

        <UploadPanel
          isUploading={
            createUploadUrls.isPending || completeUploadedDocuments.isPending
          }
          onUpload={async (files) => {
            const payload = await Promise.all(files.map(readFileForUpload));
            const uploadTargets = await createUploadUrls.mutateAsync({
              projectId,
              files: payload.map((file) => ({
                name: file.name,
                mimeType: file.mimeType,
                fileSize: file.fileSize,
              })),
            });

            await Promise.all(
              payload.map(async (file, index) => {
                const target = uploadTargets[index];

                if (!target) {
                  throw new Error(`Missing upload target for ${file.name}`);
                }

                const { error } = await supabase.storage
                  .from(target.storageBucket)
                  .uploadToSignedUrl(target.storagePath, target.token, file.file, {
                    contentType: file.mimeType,
                    upsert: false,
                  });

                if (error) {
                  throw new Error(error.message);
                }
              }),
            );

            await completeUploadedDocuments.mutateAsync({
              projectId,
              files: payload.map((file, index) => ({
                name: file.name,
                mimeType: file.mimeType,
                fileSize: file.fileSize,
                storagePath: uploadTargets[index]?.storagePath ?? "",
                textContent: file.textContent,
              })),
            });
          }}
        />
      </section>

      {projectQuery.data.documents.length === 0 ? (
        <Card className="border border-dashed border-border/80 bg-muted/10">
          <CardContent className="grid place-items-center gap-2 py-16 text-center">
            <FileUp className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">No files in this project yet</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Upload PDF, DOC, DOCX, TXT, or MD files. Each file will appear in
              its own tab inside the workspace.
            </p>
          </CardContent>
        </Card>
      ) : (
        <section className="grid gap-4">
          <DocumentTabs
            documents={projectQuery.data.documents}
            activeDocumentId={activeDocument?.id}
            mainDocumentId={projectQuery.data.mainDocumentId}
            onSelect={(documentId) => {
              navigate({
                to: "/dashboard/projects/$projectId",
                params: { projectId },
                search: { documentId },
              });
            }}
            onSetMain={(documentId) => {
              setMainDocument.mutate({
                projectId,
                documentId,
              });
            }}
          />

          {activeDocument ? (
            <DocumentViewer document={activeDocument} />
          ) : (
            <Card>
              <CardContent className="py-6 text-muted-foreground">
                Select a document tab.
              </CardContent>
            </Card>
          )}
        </section>
      )}
    </main>
  );
}

function UploadPanel({
  isUploading,
  onUpload,
}: {
  isUploading: boolean;
  onUpload: (files: File[]) => Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Card className="border border-border/80 bg-card/80">
      <CardHeader>
        <CardTitle>Upload Files</CardTitle>
        <CardDescription>
          First scaffold supports PDF, DOC, DOCX, TXT, and MD files in one
          multi-upload action.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="grid gap-3 border border-dashed border-border/80 bg-muted/10 p-4 text-xs text-muted-foreground">
          <span>Select one or more files</span>
          <input
            ref={inputRef}
            className="hidden"
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.txt,.md"
            onChange={async (event) => {
              const selectedFiles = Array.from(event.target.files ?? []);
              const invalidFiles = selectedFiles.filter(
                (file) => !isAcceptedFile(file.name),
              );

              if (invalidFiles.length > 0) {
                toast.error(
                  `Unsupported files: ${invalidFiles.map((file) => file.name).join(", ")}`,
                );
                event.target.value = "";
                return;
              }

              if (selectedFiles.length > 0) {
                try {
                  await onUpload(selectedFiles);
                } catch (error) {
                  const message =
                    error instanceof Error ? error.message : "Upload failed";
                  toast.error(message);
                }
              }

              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={isUploading}
            onClick={() => inputRef.current?.click()}
          >
            {isUploading ? "Uploading..." : "Choose files"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function DocumentTabs({
  documents,
  activeDocumentId,
  mainDocumentId,
  onSelect,
  onSetMain,
}: {
  documents: ProjectDocument[];
  activeDocumentId?: string;
  mainDocumentId: string | null;
  onSelect: (documentId: string) => void;
  onSetMain: (documentId: string) => void;
}) {
  return (
    <div className="overflow-x-auto border border-border/80 bg-card/70">
      <div className="flex min-w-max gap-2 p-2">
        {documents.map((document) => {
          const isActive = document.id === activeDocumentId;
          const isMain = document.id === mainDocumentId;

          return (
            <div
              key={document.id}
              className={`grid min-w-56 gap-2 border px-3 py-2 text-left ${
                isActive ? "border-foreground bg-muted/40" : "border-border/70"
              }`}
            >
              <button
                type="button"
                className="grid gap-1 text-left"
                onClick={() => onSelect(document.id)}
              >
                <span className="truncate text-xs font-medium">
                  {document.originalName}
                </span>
                <span className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                  {document.sourceType}
                </span>
              </button>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">
                  {formatBytes(document.fileSize)}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant={isMain ? "default" : "outline"}
                  onClick={() => onSetMain(document.id)}
                >
                  {isMain ? "Main" : "Set main"}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DocumentViewer({ document }: { document: ProjectDocument }) {
  if (document.sourceType === "pdf") {
    return (
      <Card className="min-h-[70vh] border border-border/80 bg-card/80">
        <CardHeader>
          <CardTitle>PDF Viewer</CardTitle>
          <CardDescription>{document.originalName}</CardDescription>
        </CardHeader>
        <CardContent className="h-full min-h-[60vh]">
          <PdfViewer
            fileUrl={document.accessUrl}
            title={document.originalName}
          />
        </CardContent>
      </Card>
    );
  }

  if (
    document.sourceType === "txt" ||
    document.sourceType === "md" ||
    ((document.sourceType === "docx" || document.sourceType === "doc") &&
      Boolean(document.textContent))
  ) {
    const lines = (document.textContent ?? "").split(/\r?\n/);
    const viewerLabel =
      document.sourceType === "docx" || document.sourceType === "doc"
        ? "DOCX Viewer"
        : "Text Viewer";

    return (
      <Card className="border border-border/80 bg-card/80">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <NotebookPen className="size-4" />
            {viewerLabel}
          </CardTitle>
          <CardDescription>{document.originalName}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid max-h-[60vh] overflow-auto border border-border/80 bg-zinc-950/95 p-4 font-mono text-xs text-zinc-100">
            {lines.map((line, index) => (
              <div
                key={`${document.id}-${index}`}
                className="grid grid-cols-[48px_1fr] gap-4"
              >
                <span className="select-none text-right text-zinc-500">
                  {index + 1}
                </span>
                <span className="whitespace-pre-wrap break-words">
                  {line || " "}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border border-border/80 bg-card/80">
      <CardHeader>
        <CardTitle>Document Viewer</CardTitle>
        <CardDescription>{document.originalName}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 text-xs text-muted-foreground">
        <p>
          Legacy `.doc` files still do not have a parser in place yet. DOCX
          files should render through extracted text after re-upload.
        </p>
        <div className="grid gap-2 border border-border/70 bg-muted/20 p-4 font-mono">
          <span>Type: {document.sourceType.toUpperCase()}</span>
          <span>MIME: {document.mimeType}</span>
          <span>Size: {formatBytes(document.fileSize)}</span>
          <span>Bucket: {document.storageBucket}</span>
          <span className="break-all">Path: {document.storagePath}</span>
          <span>
            {document.textContent
              ? "Extracted text available"
              : "Binary document stored"}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

async function readFileForUpload(file: File) {
  const sourceType = getSourceType(file.name);
  const textContent =
    sourceType === "txt" || sourceType === "md"
      ? await readFileAsText(file)
      : undefined;

  return {
    file,
    name: file.name,
    mimeType: file.type || "application/octet-stream",
    fileSize: file.size,
    textContent,
  };
}

function getSourceType(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase();

  switch (extension) {
    case "pdf":
    case "doc":
    case "docx":
    case "txt":
    case "md":
      return extension;
    default:
      return null;
  }
}

function isAcceptedFile(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase();
  return extension ? acceptedExtensions.has(extension) : false;
}

function readFileAsText(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(file);
  });
}

function formatBytes(value: number) {
  if (value < 1024) {
    return `${value} B`;
  }

  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
