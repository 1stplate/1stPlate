"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, ErrorText, Input } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { agoLabel, TEMPLATES_PATH, type TemplateLibrary as Library, type TemplateSummary, templatesKey, useTemplates } from "@/lib/templates";
import { useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

type Folder = Library["folders"][number];

const menuItem = "block w-full px-3 py-2 text-left text-sm hover:bg-raised disabled:opacity-50";
const iconButton = "flex size-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-foreground";

/** Templates grouped in folders, as cards to start, edit, copy, move and delete. */
export function TemplateLibrary() {
  const library = useTemplates();
  const queryClient = useQueryClient();
  const start = useStartWorkout();
  const [addingFolder, setAddingFolder] = useState(false);
  const [folderName, setFolderName] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const addFolder = useMutation({
    mutationFn: async (name: string) => (await ok(api.templates.folders.$post({ json: { name } }))).json(),
    onSuccess: () => {
      setFolderName("");
      setAddingFolder(false);
      void refresh();
    },
  });

  const folders = library.data?.folders ?? [];
  const templates = library.data?.templates ?? [];
  const loose = templates.filter((t) => !t.folderId || !folders.some((f) => f.id === t.folderId));

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">Templates</h2>
        <span className="flex gap-2">
          <Link
            href={`${TEMPLATES_PATH}/new`}
            className="flex min-h-9 items-center gap-1 rounded-lg bg-accent-soft px-3 text-sm font-semibold text-accent hover:opacity-90"
          >
            <Icon name="plus" size={15} strokeWidth={2} />
            Template
          </Link>
          <button
            type="button"
            onClick={() => setAddingFolder((a) => !a)}
            className="flex min-h-9 items-center gap-1 rounded-lg border border-line px-3 text-sm font-medium hover:bg-raised"
          >
            <Icon name="plus" size={15} strokeWidth={2} />
            Folder
          </button>
        </span>
      </div>

      {addingFolder && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (folderName.trim()) addFolder.mutate(folderName.trim());
          }}
        >
          <Input
            autoFocus
            aria-label="Folder name"
            placeholder="Folder name, e.g. Upper / Lower"
            maxLength={80}
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
          />
          <Button type="submit" disabled={addFolder.isPending || !folderName.trim()}>
            Add
          </Button>
          <Button type="button" variant="secondary" onClick={() => setAddingFolder(false)}>
            Cancel
          </Button>
        </form>
      )}

      <ErrorText>
        {(library.isError && "Could not load templates.") ||
          (addFolder.isError && "Could not add the folder.") ||
          (start.isError &&
            (start.error instanceof WorkoutInProgress
              ? "A workout is already in progress."
              : "Could not start the workout. Try again."))}
      </ErrorText>
      {library.isPending && <p className="text-sm text-muted">Loading templates…</p>}
      {library.isSuccess && templates.length === 0 && folders.length === 0 && (
        <p className="text-sm text-muted">
          No templates yet. A template is a workout you repeat, like “Upper A”, ready to start in one tap.
        </p>
      )}

      {folders.map((f) => (
        <FolderSection
          key={f.id}
          folder={f}
          folders={folders}
          templates={templates.filter((t) => t.folderId === f.id)}
          starting={start.isPending}
          onStart={(t) => start.mutate({ templateId: t.id })}
        />
      ))}
      {loose.length > 0 && (
        <div className="flex flex-col gap-3">
          {folders.length > 0 && <h3 className="font-semibold">Not in a folder ({loose.length})</h3>}
          <Grid templates={loose} folders={folders} starting={start.isPending} onStart={(t) => start.mutate({ templateId: t.id })} />
        </div>
      )}
    </section>
  );
}

function FolderSection({
  folder,
  folders,
  templates,
  starting,
  onStart,
}: {
  folder: Folder;
  folders: Folder[];
  templates: TemplateSummary[];
  starting: boolean;
  onStart: (t: TemplateSummary) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(folder.name);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const rename = useMutation({
    mutationFn: async () => ok(api.templates.folders[":id"].$put({ param: { id: folder.id }, json: { name: name.trim() } })),
    onSuccess: () => {
      setRenaming(false);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: async () => ok(api.templates.folders[":id"].$delete({ param: { id: folder.id } })),
    onSuccess: () => void refresh(),
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="relative flex items-center gap-2">
        {renaming ? (
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) rename.mutate();
            }}
          >
            <Input autoFocus aria-label="Folder name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" disabled={rename.isPending || !name.trim()}>
              Save
            </Button>
            <Button type="button" variant="secondary" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
          >
            <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
            <Icon name="folder" size={17} className="shrink-0 text-muted" />
            <span className="truncate font-semibold">
              {folder.name} ({templates.length})
            </span>
          </button>
        )}
        {!renaming && (
          <Menu open={menu} onOpenChange={setMenu} label={`${folder.name} options`}>
            <button type="button" className={menuItem} onClick={() => (setMenu(false), setRenaming(true))}>
              Rename
            </button>
            <button type="button" className={`${menuItem} text-danger`} onClick={() => (setMenu(false), setConfirmingDelete(true))}>
              Delete folder
            </button>
          </Menu>
        )}
      </div>
      {confirmingDelete && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
          <span className="flex-1">Delete “{folder.name}”? Its templates stay, out of any folder.</span>
          <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
            Yes, delete
          </Button>
          <Button type="button" variant="secondary" onClick={() => setConfirmingDelete(false)}>
            Keep
          </Button>
        </div>
      )}
      <ErrorText>{(rename.isError || remove.isError) && "Could not save that. Try again."}</ErrorText>
      {open &&
        (templates.length === 0 ? (
          <p className="text-sm text-muted">
            Empty.{" "}
            <Link href={`${TEMPLATES_PATH}/new?folder=${folder.id}`} className="font-medium text-accent">
              Add a template →
            </Link>
          </p>
        ) : (
          <Grid templates={templates} folders={folders} starting={starting} onStart={onStart} />
        ))}
    </div>
  );
}

function Grid({
  templates,
  folders,
  starting,
  onStart,
}: {
  templates: TemplateSummary[];
  folders: Folder[];
  starting: boolean;
  onStart: (t: TemplateSummary) => void;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {templates.map((t) => (
        <li key={t.id}>
          <TemplateCard template={t} folders={folders} starting={starting} onStart={() => onStart(t)} />
        </li>
      ))}
    </ul>
  );
}

function TemplateCard({
  template: t,
  folders,
  starting,
  onStart,
}: {
  template: TemplateSummary;
  folders: Folder[];
  starting: boolean;
  onStart: () => void;
}) {
  const queryClient = useQueryClient();
  const [menu, setMenu] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const copy = useMutation({
    mutationFn: async () => ok(api.templates[":id"].copy.$post({ param: { id: t.id } })),
    onSuccess: () => void refresh(),
  });
  const moveTo = useMutation({
    mutationFn: async (folderId: string | null) => ok(api.templates[":id"].folder.$put({ param: { id: t.id }, json: { folderId } })),
    onSuccess: () => void refresh(),
  });
  const remove = useMutation({
    mutationFn: async () => ok(api.templates[":id"].$delete({ param: { id: t.id } })),
    onSuccess: () => {
      void refresh();
      void queryClient.invalidateQueries({ queryKey: ["routines"] });
    },
  });

  return (
    <div className="flex h-full flex-col gap-2 rounded-xl border border-line bg-surface p-4">
      <div className="relative flex items-start gap-2">
        <Link href={`${TEMPLATES_PATH}/${t.id}`} className="min-w-0 flex-1 font-semibold hover:underline">
          {t.name}
        </Link>
        <Menu open={menu} onOpenChange={setMenu} label={`${t.name} options`}>
          <Link href={`${TEMPLATES_PATH}/${t.id}`} className={menuItem}>
            Edit
          </Link>
          <button type="button" className={menuItem} disabled={copy.isPending} onClick={() => (setMenu(false), copy.mutate())}>
            Duplicate
          </button>
          {folders.length > 0 && (
            <>
              <span className="label block px-3 pt-2 pb-1">Move to</span>
              {[{ id: null, name: "No folder" }, ...folders]
                .filter((f) => f.id !== (t.folderId ?? null))
                .map((f) => (
                  <button
                    key={f.id ?? "none"}
                    type="button"
                    className={menuItem}
                    onClick={() => (setMenu(false), moveTo.mutate(f.id))}
                  >
                    {f.name}
                  </button>
                ))}
            </>
          )}
          <button type="button" className={`${menuItem} text-danger`} onClick={() => (setMenu(false), setConfirmingDelete(true))}>
            Delete
          </button>
        </Menu>
      </div>
      <p className="line-clamp-3 flex-1 text-sm text-muted">
        {t.exercises.length === 0 ? "No exercises yet" : t.exercises.join(", ")}
      </p>
      {confirmingDelete ? (
        <div className="flex flex-col gap-2 text-sm">
          <span>Delete “{t.name}”? Routines that include it will lose it.</span>
          <span className="flex gap-2">
            <Button type="button" variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Yes, delete
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirmingDelete(false)}>
              Keep
            </Button>
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs text-muted">
            {t.lastDoneAt && (
              <>
                <Icon name="clock" size={13} />
                {agoLabel(t.lastDoneAt)}
              </>
            )}
          </span>
          <Button type="button" variant="secondary" disabled={starting} onClick={onStart} className="px-3 py-1.5">
            Start
          </Button>
        </div>
      )}
      <ErrorText>{(copy.isError || moveTo.isError || remove.isError) && "Could not save that. Try again."}</ErrorText>
    </div>
  );
}

/** A "…" button with a small dropdown. Tapping outside closes it. */
function Menu({
  open,
  onOpenChange,
  label,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => onOpenChange(!open)} className={iconButton}>
        <Icon name="more" size={18} />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => onOpenChange(false)} />
          <div role="menu" className="absolute top-9 right-0 z-50 min-w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
            {children}
          </div>
        </>
      )}
    </>
  );
}
