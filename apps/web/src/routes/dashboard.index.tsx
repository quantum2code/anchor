import { Button } from "@anchor/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@anchor/ui/components/card";
import { Input } from "@anchor/ui/components/input";
import { Label } from "@anchor/ui/components/label";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { queryClient, trpc } from "@/utils/trpc";

export const Route = createFileRoute("/dashboard/")({
  component: DashboardIndexRoute,
});

function DashboardIndexRoute() {
  const navigate = useNavigate();
  const { session } = Route.useRouteContext();
  const projectsQuery = useQuery(trpc.listProjects.queryOptions());
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  const createProject = useMutation(
    trpc.createProject.mutationOptions({
      onSuccess: async (project) => {
        await queryClient.invalidateQueries();
        toast.success("Project created");
        setName("");
        setDescription("");
        navigate({
          to: "/dashboard/projects/$projectId",
          params: { projectId: project.id },
          search: {},
        });
      },
      onError: (error) => {
        toast.error(error.message);
      },
    }),
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6">
      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
        <Card className="border border-border/80 bg-card/80">
          <CardHeader>
            <CardTitle>Research Projects</CardTitle>
            <CardDescription>
              Create a workspace, upload source files, and keep every document in one place.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <p className="text-xs uppercase tracking-[0.25em] text-muted-foreground">
              Signed in as {session.data?.user.name}
            </p>
            <div className="rounded-none border border-dashed border-border/70 bg-muted/20 p-4 font-mono text-xs leading-6 text-muted-foreground">
              Task 1 starts here: each project becomes the container for the main document,
              supporting files, and the upcoming marking/tool flows.
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 bg-card/80">
          <CardHeader>
            <CardTitle>Create Project</CardTitle>
            <CardDescription>Start a project, then upload one or more files into it.</CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                createProject.mutate({
                  name,
                  description,
                });
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="project-name">Project name</Label>
                <Input
                  id="project-name"
                  value={name}
                  maxLength={120}
                  placeholder="Q2 market scan"
                  onChange={(event) => setName(event.target.value)}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="project-description">Description</Label>
                <textarea
                  id="project-description"
                  className="min-h-28 w-full rounded-none border border-input bg-transparent px-2.5 py-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                  value={description}
                  maxLength={1000}
                  placeholder="Optional context for what this project is trying to answer."
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>

              <Button
                type="submit"
                disabled={createProject.isPending || name.trim().length === 0}
                className="w-full"
              >
                {createProject.isPending ? "Creating..." : "Create project"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-medium">Your projects</h2>
            <p className="text-xs text-muted-foreground">
              Open a project to upload documents and preview them in tabs.
            </p>
          </div>
        </div>

        {projectsQuery.isLoading ? (
          <Card>
            <CardContent className="py-6 text-muted-foreground">Loading projects...</CardContent>
          </Card>
        ) : projectsQuery.data && projectsQuery.data.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projectsQuery.data.map((project) => (
              <Card key={project.id} className="border border-border/80 bg-card/80">
                <CardHeader>
                  <CardTitle>{project.name}</CardTitle>
                  <CardDescription>
                    {project.description || "No description yet."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-2 text-xs text-muted-foreground">
                  <p>{project.documentCount} file(s)</p>
                  <p>
                    {project.mainDocumentId ? "Main document selected" : "Main document not set yet"}
                  </p>
                </CardContent>
                <CardFooter className="justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Updated recently</span>
                  <Link
                    to="/dashboard/projects/$projectId"
                    params={{ projectId: project.id }}
                    search={{}}
                    className="inline-flex"
                  >
                    <Button variant="outline">Open</Button>
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="border border-dashed border-border/80 bg-muted/10">
            <CardContent className="grid gap-2 py-8 text-center">
              <p className="text-sm font-medium">No projects yet</p>
              <p className="text-xs text-muted-foreground">
                Create one above and we&apos;ll drop you into the workspace to upload files.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </main>
  );
}
