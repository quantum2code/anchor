import { db } from "@anchor/db";
import { document, project } from "@anchor/db/schema";
import { env } from "@anchor/env/server";
import { createClient } from "@supabase/supabase-js";
import { and, desc, eq, inArray } from "drizzle-orm";
import mammoth from "mammoth";
import { z } from "zod";

import { protectedProcedure, publicProcedure, router } from "../index";

const projectInputSchema = z.object({
  name: z.string().trim().min(1, "Project name is required").max(120),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
});

const documentSourceTypeSchema = z.enum(["pdf", "doc", "docx", "txt", "md"]);

const uploadDocumentSchema = z.object({
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  fileSize: z.number().int().nonnegative(),
});

const finalizeUploadedDocumentSchema = uploadDocumentSchema.extend({
  storagePath: z.string().min(1).max(1024),
  textContent: z.string().optional(),
});

const supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

function createId() {
  return crypto.randomUUID();
}

function normalizeOptionalText(value?: string) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function getSourceTypeFromName(name: string) {
  const extension = name.split(".").pop()?.toLowerCase();

  switch (extension) {
    case "pdf":
      return "pdf" as const;
    case "doc":
      return "doc" as const;
    case "docx":
      return "docx" as const;
    case "txt":
      return "txt" as const;
    case "md":
      return "md" as const;
    default:
      return null;
  }
}

function createStoragePath(projectId: string, fileName: string) {
  const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
  return `projects/${projectId}/${crypto.randomUUID()}-${sanitizedFileName}`;
}

async function extractDocumentText({
  sourceType,
  fileBytes,
}: {
  sourceType: z.infer<typeof documentSourceTypeSchema>;
  fileBytes: Uint8Array;
}) {
  if (sourceType === "docx") {
    const result = await mammoth.extractRawText({
      buffer: Buffer.from(fileBytes),
    });

    const extractedText = result.value.trim();
    return extractedText.length > 0 ? extractedText : null;
  }

  return null;
}

async function extractDocumentTextFromStorage(item: {
  sourceType: z.infer<typeof documentSourceTypeSchema>;
  storageBucket: string;
  storagePath: string;
}) {
  if (item.sourceType !== "docx") {
    return null;
  }

  const { data, error } = await supabaseAdmin.storage
    .from(item.storageBucket)
    .download(item.storagePath);

  if (error) {
    throw new Error(error.message);
  }

  return extractDocumentText({
    sourceType: item.sourceType,
    fileBytes: new Uint8Array(await data.arrayBuffer()),
  });
}

async function ensureRenderableDocumentText<T extends typeof document.$inferSelect>(item: T) {
  if (item.sourceType !== "docx" || item.textContent) {
    return item;
  }

  const extractedText = await extractDocumentTextFromStorage({
    sourceType: item.sourceType,
    storageBucket: item.storageBucket,
    storagePath: item.storagePath,
  });

  if (!extractedText) {
    return item;
  }

  await db
    .update(document)
    .set({
      textContent: extractedText,
      updatedAt: new Date(),
    })
    .where(eq(document.id, item.id));

  return {
    ...item,
    textContent: extractedText,
  };
}

async function attachSignedUrl<T extends { storageBucket: string; storagePath: string }>(item: T) {
  const { data, error } = await supabaseAdmin.storage
    .from(item.storageBucket)
    .createSignedUrl(item.storagePath, 60 * 60);

  if (error) {
    throw new Error(error.message);
  }

  return {
    ...item,
    accessUrl: data.signedUrl,
  };
}

async function getOwnedProjectOrThrow(userId: string, projectId: string) {
  const [selectedProject] = await db
    .select()
    .from(project)
    .where(and(eq(project.id, projectId), eq(project.userId, userId)))
    .limit(1);

  if (!selectedProject) {
    throw new Error("Project not found");
  }

  return selectedProject;
}

export const appRouter = router({
  healthCheck: publicProcedure.query(() => {
    return "OK";
  }),
  privateData: protectedProcedure.query(({ ctx }) => {
    return {
      message: "This is private",
      user: ctx.session.user,
    };
  }),
  createProject: protectedProcedure.input(projectInputSchema).mutation(async ({ ctx, input }) => {
    const id = createId();

    await db.insert(project).values({
      id,
      userId: ctx.session.user.id,
      name: input.name.trim(),
      description: normalizeOptionalText(input.description),
    });

    const [createdProject] = await db
      .select()
      .from(project)
      .where(and(eq(project.id, id), eq(project.userId, ctx.session.user.id)))
      .limit(1);

    return createdProject;
  }),
  listProjects: protectedProcedure.query(async ({ ctx }) => {
    const projects = await db
      .select()
      .from(project)
      .where(eq(project.userId, ctx.session.user.id))
      .orderBy(desc(project.updatedAt));

    if (projects.length === 0) {
      return [];
    }

    const projectIds = projects.map((item) => item.id);
    const documents = await db
      .select({
        id: document.id,
        projectId: document.projectId,
      })
      .from(document)
      .where(inArray(document.projectId, projectIds));

    const documentCounts = documents.reduce<Record<string, number>>((acc, item) => {
      acc[item.projectId] = (acc[item.projectId] ?? 0) + 1;
      return acc;
    }, {});

    return projects.map((item) => ({
      ...item,
      documentCount: documentCounts[item.id] ?? 0,
    }));
  }),
  getProjectById: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [selectedProject] = await db
        .select()
        .from(project)
        .where(and(eq(project.id, input.projectId), eq(project.userId, ctx.session.user.id)))
        .limit(1);

      if (!selectedProject) {
        throw new Error("Project not found");
      }

      const documents = await db
        .select()
        .from(document)
        .where(
          and(eq(document.projectId, selectedProject.id), eq(document.userId, ctx.session.user.id)),
        )
        .orderBy(document.createdAt);

      const hydratedDocuments = await Promise.all(documents.map(ensureRenderableDocumentText));

      return {
        ...selectedProject,
        documents: await Promise.all(hydratedDocuments.map(attachSignedUrl)),
      };
    }),
  listProjectDocuments: protectedProcedure
    .input(z.object({ projectId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const documents = await db
        .select()
        .from(document)
        .where(and(eq(document.projectId, input.projectId), eq(document.userId, ctx.session.user.id)))
        .orderBy(document.createdAt);

      const hydratedDocuments = await Promise.all(documents.map(ensureRenderableDocumentText));

      return Promise.all(hydratedDocuments.map(attachSignedUrl));
    }),
  createProjectDocumentUploadUrls: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        files: z.array(uploadDocumentSchema).min(1).max(10),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const selectedProject = await getOwnedProjectOrThrow(ctx.session.user.id, input.projectId);
      const storageBucket = env.SUPABASE_STORAGE_BUCKET;

      return Promise.all(input.files.map(async (file) => {
        const sourceType = getSourceTypeFromName(file.name);
        const validatedSourceType = documentSourceTypeSchema.safeParse(sourceType);

        if (!validatedSourceType.success) {
          throw new Error(`Unsupported file type for ${file.name}`);
        }

        const storagePath = createStoragePath(selectedProject.id, file.name);
        const storageUrl = `${env.SUPABASE_URL}/storage/v1/object/${storageBucket}/${storagePath}`;
        const { data, error } = await supabaseAdmin.storage
          .from(storageBucket)
          .createSignedUploadUrl(storagePath);

        if (error) {
          throw new Error(error.message);
        }

        return {
          name: file.name,
          mimeType: file.mimeType,
          fileSize: file.fileSize,
          sourceType: validatedSourceType.data,
          storageBucket,
          storagePath,
          storageUrl,
          signedUrl: data.signedUrl,
          token: data.token,
        };
      }));
    }),
  completeProjectDocumentUploads: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        files: z.array(finalizeUploadedDocumentSchema).min(1).max(10),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const selectedProject = await getOwnedProjectOrThrow(ctx.session.user.id, input.projectId);
      const storageBucket = env.SUPABASE_STORAGE_BUCKET;

      const documentsToCreate = await Promise.all(input.files.map(async (file) => {
        const sourceType = getSourceTypeFromName(file.name);
        const validatedSourceType = documentSourceTypeSchema.safeParse(sourceType);

        if (!validatedSourceType.success) {
          throw new Error(`Unsupported file type for ${file.name}`);
        }

        if (!file.storagePath.startsWith(`projects/${selectedProject.id}/`)) {
          throw new Error(`Invalid storage path for ${file.name}`);
        }

        const storageUrl = `${env.SUPABASE_URL}/storage/v1/object/${storageBucket}/${file.storagePath}`;
        const extractedTextContent = await extractDocumentTextFromStorage({
          sourceType: validatedSourceType.data,
          storageBucket,
          storagePath: file.storagePath,
        });

        return {
          id: createId(),
          projectId: selectedProject.id,
          userId: ctx.session.user.id,
          title: file.name.replace(/\.[^.]+$/, "") || file.name,
          originalName: file.name,
          sourceType: validatedSourceType.data,
          mimeType: file.mimeType,
          storageBucket,
          storagePath: file.storagePath,
          storageUrl,
          textContent: normalizeOptionalText(file.textContent) ?? extractedTextContent,
          fileSize: file.fileSize,
          status: "ready" as const,
        };
      }));

      await db.insert(document).values(documentsToCreate);

      if (!selectedProject.mainDocumentId && documentsToCreate[0]) {
        await db
          .update(project)
          .set({
            mainDocumentId: documentsToCreate[0].id,
            updatedAt: new Date(),
          })
          .where(eq(project.id, selectedProject.id));
      }

      const uploadedDocuments = await db
        .select()
        .from(document)
        .where(
          and(
            eq(document.projectId, selectedProject.id),
            eq(document.userId, ctx.session.user.id),
            inArray(
              document.id,
              documentsToCreate.map((item) => item.id),
            ),
          ),
        );

      return Promise.all(uploadedDocuments.map(attachSignedUrl));
    }),
  setMainDocument: protectedProcedure
    .input(
      z.object({
        projectId: z.string().uuid(),
        documentId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [selectedDocument] = await db
        .select()
        .from(document)
        .where(
          and(
            eq(document.id, input.documentId),
            eq(document.projectId, input.projectId),
            eq(document.userId, ctx.session.user.id),
          ),
        )
        .limit(1);

      if (!selectedDocument) {
        throw new Error("Document not found");
      }

      await db
        .update(project)
        .set({
          mainDocumentId: selectedDocument.id,
          updatedAt: new Date(),
        })
        .where(and(eq(project.id, input.projectId), eq(project.userId, ctx.session.user.id)));

      return {
        projectId: input.projectId,
        mainDocumentId: selectedDocument.id,
      };
    }),
});
export type AppRouter = typeof appRouter;
