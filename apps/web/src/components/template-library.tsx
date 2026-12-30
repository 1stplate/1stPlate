"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { TemplatePreview } from "@/components/template-preview";
import { Button, ErrorText, Input } from "@/components/ui";
import { api, ok } from "@/lib/api";
import { useRememberedOpen } from "@/lib/collapsed";
import { useProfile } from "@/lib/profile";
import { agoLabel, TEMPLATES_PATH, type TemplateLibrary as Library, type TemplateSummary, templatesKey, useTemplates } from "@/lib/templates";
import { useStartWorkout, WorkoutInProgress } from "@/lib/workouts";

type Folder = Library["folders"][number];

/** Drag data type for a template card; the value is the template id. */
const DRAG_TYPE = "application/x-1stplate-template";
/** Extra drag data type naming the card's folder, readable while dragging (unlike the value). */
const fromType = (folderId: string | null) => `application/x-1stplate-from-${folderId ?? "none"}`;
/** Name of the default section for templates outside any folder. */
const DEFAULT_SECTION = "My Templates";

const menuItem = "block w-full px-3 py-2 text-left text-sm hover:bg-raised disabled:opacity-50";
const iconButton = "flex size-8 items-center justify-center rounded-md text-muted hover:bg-raised hover:text-foreground";

/**
 * Templates grouped in folders, as cards to start, edit, copy, move and
 * delete. `startable: false` hides Start, as while a workout is in progress.
 */
export function TemplateLibrary({ startable = true }: { startable?: boolean }) {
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

  const move = useMutation({
    mutationFn: async ({ id, folderId }: { id: string; folderId: string | null }) =>
      ok(api.templates[":id"].folder.$put({ param: { id }, json: { folderId } })),
    onMutate: async ({ id, folderId }) => {
      await queryClient.cancelQueries({ queryKey: templatesKey, exact: true });
      queryClient.setQueryData<Library>(templatesKey, (old) =>
        old && { ...old, templates: old.templates.map((t) => (t.id === id ? { ...t, folderId } : t)) },
      );
    },
    onSettled: () => void refresh(),
  });

  const reorder = useMutation({
    mutationFn: async (ids: string[]) => ok(api.templates.folders.order.$put({ json: { ids } })),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: templatesKey, exact: true });
      queryClient.setQueryData<Library>(templatesKey, (old) =>
        old && { ...old, folders: ids.flatMap((id) => old.folders.filter((f) => f.id === id)) },
      );
    },
    onSettled: () => void refresh(),
  });
  const order = useMutation({
    mutationFn: async (ids: string[]) => ok(api.templates.order.$put({ json: { ids } })),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: templatesKey, exact: true });
      queryClient.setQueryData<Library>(templatesKey, (old) =>
        old && { ...old, templates: ids.flatMap((id) => old.templates.filter((t) => t.id === id)) },
      );
    },
    onSettled: () => void refresh(),
  });
  /** Put one group's templates in this order. The others keep their places. */
  const orderGroup = (ids: string[]) => {
    const group = new Set(ids);
    let i = 0;
    order.mutate(templates.map((t) => (group.has(t.id) ? ids[i++] : t.id)));
  };
  /** Swap a folder with its neighbour. */
  const shiftFolder = (index: number, by: -1 | 1) => {
    const ids = folders.map((f) => f.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    reorder.mutate(ids);
  };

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
          (move.isError && "Could not move the template. Try again.") ||
          (reorder.isError && "Could not reorder the folders. Try again.") ||
          (order.isError && "Could not reorder the templates. Try again.") ||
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

      {library.isSuccess && (templates.length > 0 || folders.length > 0) && (
        <>
          {folders.map((f, i) => (
            <FolderSection
              key={f.id}
              folder={f}
              onShift={(by) => shiftFolder(i, by)}
              first={i === 0}
              last={i === folders.length - 1}
              folders={folders}
              templates={templates.filter((t) => t.folderId === f.id)}
              starting={start.isPending}
              onStart={startable ? (t) => start.mutate({ templateId: t.id }) : undefined}
              onMove={(id, folderId) => move.mutate({ id, folderId })}
              onOrder={orderGroup}
            />
          ))}
          <FolderSection
            folder={null}
            folders={folders}
            templates={loose}
            starting={start.isPending}
            onStart={startable ? (t) => start.mutate({ templateId: t.id }) : undefined}
            onMove={(id, folderId) => move.mutate({ id, folderId })}
            onOrder={orderGroup}
          />
        </>
      )}
    </section>
  );
}

/** A collapsible group of templates that cards can be dropped on. `folder: null` is the default "My Templates" group. */
function FolderSection({
  folder,
  folders,
  templates,
  starting,
  onStart,
  onMove,
  onOrder,
  onShift,
  first,
  last,
}: {
  folder: Folder | null;
  folders: Folder[];
  templates: TemplateSummary[];
  starting: boolean;
  onStart?: (t: TemplateSummary) => void;
  onMove: (templateId: string, folderId: string | null) => void;
  /** Save a new order for this folder's templates. */
  onOrder: (ids: string[]) => void;
  /** Move the folder up (-1) or down (1) the list. */
  onShift?: (by: -1 | 1) => void;
  first?: boolean;
  last?: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, toggleOpen] = useRememberedOpen(`1stplate.folder-collapsed.${folder?.id ?? "none"}`);

  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(folder?.name ?? "");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dropping, setDropping] = useState(false);
  const folderId = folder?.id ?? null;
  const title = folder?.name ?? DEFAULT_SECTION;
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const rename = useMutation({
    mutationFn: async () => ok(api.templates.folders[":id"].$put({ param: { id: folderId! }, json: { name: name.trim() } })),
    onSuccess: () => {
      setRenaming(false);
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: async () => ok(api.templates.folders[":id"].$delete({ param: { id: folderId! } })),
    onSuccess: () => void refresh(),
  });

  return (
    <div
      className={`-m-2 flex flex-col gap-3 rounded-xl p-2 transition-colors ${dropping ? "bg-accent-soft ring-2 ring-accent" : ""}`}
      onDragOver={(e) => {
        // A card from this folder is reordered by dropping it on another card.
        if (!e.dataTransfer.types.includes(DRAG_TYPE) || e.dataTransfer.types.includes(fromType(folderId))) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        setDropping(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id) return;
        e.preventDefault();
        if (!templates.some((t) => t.id === id)) onMove(id, folderId);
      }}
    >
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
            onClick={toggleOpen}
            className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
          >
            <Icon name="chevron" size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-90" : ""}`} />
            <Icon name="folder" size={17} className="shrink-0 text-muted" />
            <span className="truncate font-semibold">
              {title} ({templates.length})
            </span>
          </button>
        )}
        {folder && !renaming && (
          <Menu open={menu} onOpenChange={setMenu} label={`${folder.name} options`}>
            <button type="button" className={menuItem} onClick={() => (setMenu(false), setRenaming(true))}>
              Rename
            </button>
            {onShift && (
              <>
                <button type="button" className={menuItem} disabled={first} onClick={() => (setMenu(false), onShift(-1))}>
                  Move up
                </button>
                <button type="button" className={menuItem} disabled={last} onClick={() => (setMenu(false), onShift(1))}>
                  Move down
                </button>
              </>
            )}
            <button type="button" className={`${menuItem} text-danger`} onClick={() => (setMenu(false), setConfirmingDelete(true))}>
              Delete folder
            </button>
          </Menu>
        )}
      </div>
      {confirmingDelete && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
          <span className="flex-1">Delete “{title}”? Its templates move to {DEFAULT_SECTION}.</span>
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
            <Link href={`${TEMPLATES_PATH}/new${folderId ? `?folder=${folderId}` : ""}`} className="font-medium text-accent">
              Add a template →
            </Link>
          </p>
        ) : (
          <Grid
            folderId={folderId}
            templates={templates}
            folders={folders}
            starting={starting}
            onStart={onStart}
            onMove={onMove}
            onOrder={onOrder}
          />
        ))}
    </div>
  );
}

/** One folder's cards. Dropping a card from this folder on another card moves it to that card's place. */
function Grid({
  folderId,
  templates,
  folders,
  starting,
  onStart,
  onMove,
  onOrder,
}: {
  folderId: string | null;
  templates: TemplateSummary[];
  folders: Folder[];
  starting: boolean;
  onStart?: (t: TemplateSummary) => void;
  onMove: (templateId: string, folderId: string | null) => void;
  onOrder: (ids: string[]) => void;
}) {
  const [overId, setOverId] = useState<string | null>(null);
  /** Move template `id` to index `to`. */
  const place = (id: string, to: number) => {
    const ids = templates.map((t) => t.id).filter((x) => x !== id);
    ids.splice(to, 0, id);
    onOrder(ids);
  };

  return (
    <ul className="grid gap-3 sm:grid-cols-2" onDragEnd={() => setOverId(null)}>
      {templates.map((t, i) => (
        <li
          key={t.id}
          className={`rounded-xl transition-shadow ${overId === t.id ? "ring-2 ring-accent" : ""}`}
          onDragStart={(e) => e.dataTransfer.setData(fromType(folderId), "")}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(fromType(folderId))) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setOverId(t.id);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverId((o) => (o === t.id ? null : o));
          }}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes(fromType(folderId))) return;
            e.preventDefault();
            e.stopPropagation();
            setOverId(null);
            const id = e.dataTransfer.getData(DRAG_TYPE);
            if (id && id !== t.id) place(id, i);
          }}
        >
          <TemplateCard
            template={t}
            folders={folders}
            starting={starting}
            onStart={onStart && (() => onStart(t))}
            onMove={(f) => onMove(t.id, f)}
            onShift={templates.length > 1 ? (by) => place(t.id, i + by) : undefined}
            first={i === 0}
            last={i === templates.length - 1}
          />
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
  onMove,
  onShift,
  first,
  last,
}: {
  template: TemplateSummary;
  folders: Folder[];
  starting: boolean;
  onStart?: () => void;
  onMove: (folderId: string | null) => void;
  /** Move the template up (-1) or down (1) within its folder. */
  onShift?: (by: -1 | 1) => void;
  first?: boolean;
  last?: boolean;
}) {
  const queryClient = useQueryClient();
  // The profile's time zone decides the day; the device's until it loads.
  const timeZone = useProfile().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [menu, setMenuOpen] = useState(false);
  /** The menu shows the folders to move to instead of the actions. */
  const [moving, setMoving] = useState(false);
  const setMenu = (open: boolean) => {
    setMenuOpen(open);
    setMoving(false);
  };
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey, exact: true });

  const copy = useMutation({
    mutationFn: async () => ok(api.templates[":id"].copy.$post({ param: { id: t.id } })),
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
    <>
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_TYPE, t.id);
          e.dataTransfer.effectAllowed = "move";
          setDragging(true);
        }}
        onDragEnd={() => setDragging(false)}
        // Keyboard and screen reader users have Preview in the menu.
        onClick={(e) => {
          if (!confirmingDelete && !(e.target as Element).closest("a, button, [role=menu]")) setPreviewing(true);
        }}
        className={`flex h-full cursor-pointer flex-col gap-2 rounded-xl border border-line bg-surface p-4 active:cursor-grabbing ${dragging ? "opacity-50" : ""}`}
      >
        <div className="relative flex items-start gap-2">
          {/* Only the name itself is the link; the space beside it opens the preview. */}
          <span className="min-w-0 flex-1 font-semibold">
            <Link href={`${TEMPLATES_PATH}/${t.id}`} draggable={false} className="hover:underline">
              {t.name}
            </Link>
          </span>
          <Menu open={menu} onOpenChange={setMenu} label={`${t.name} options`}>
            {moving ? (
              <>
                <button
                  type="button"
                  autoFocus
                  aria-label="Back"
                  className={`${menuItem} flex items-center gap-2 border-b border-line font-semibold`}
                  onClick={(e) => (e.stopPropagation(), setMoving(false))}
                >
                  <Icon name="chevron" size={14} className="rotate-180 text-muted" />
                  Move to
                </button>
                <div className="max-h-72 overflow-y-auto">
                  {[{ id: null, name: DEFAULT_SECTION }, ...folders]
                    .filter((f) => f.id !== (t.folderId ?? null))
                    .map((f) => (
                      <button key={f.id ?? "none"} type="button" className={menuItem} onClick={() => (setMenu(false), onMove(f.id))}>
                        {f.name}
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <>
                <button type="button" className={menuItem} onClick={() => (setMenu(false), setPreviewing(true))}>
                  Preview
                </button>
                <Link href={`${TEMPLATES_PATH}/${t.id}`} className={menuItem}>
                  Edit
                </Link>
                <button type="button" className={menuItem} disabled={copy.isPending} onClick={() => (setMenu(false), copy.mutate())}>
                  Duplicate
                </button>
                {onShift && (
                  <>
                    <button type="button" className={menuItem} disabled={first} onClick={() => (setMenu(false), onShift(-1))}>
                      Move up
                    </button>
                    <button type="button" className={menuItem} disabled={last} onClick={() => (setMenu(false), onShift(1))}>
                      Move down
                    </button>
                  </>
                )}
                {folders.length > 0 && (
                  <button
                    type="button"
                    aria-haspopup="menu"
                    className={`${menuItem} flex items-center justify-between gap-2`}
                    // Any other choice closes the menu.
                    onClick={(e) => (e.stopPropagation(), setMoving(true))}
                  >
                    Move to
                    <Icon name="chevron" size={14} className="text-muted" />
                  </button>
                )}
                <button type="button" className={`${menuItem} text-danger`} onClick={() => (setMenu(false), setConfirmingDelete(true))}>
                  Delete
                </button>
              </>
            )}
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
                  {agoLabel(t.lastDoneAt, timeZone)}
                </>
              )}
            </span>
            {onStart && (
              <Button type="button" variant="secondary" disabled={starting} onClick={onStart} className="px-3 py-1.5">
                Start
              </Button>
            )}
          </div>
        )}
        <ErrorText>{(copy.isError || remove.isError) && "Could not save that. Try again."}</ErrorText>
      </div>
      {/* Outside the card, so dragging inside it does not drag the card. */}
      {previewing && <TemplatePreview id={t.id} name={t.name} onClose={() => setPreviewing(false)} />}
    </>
  );
}

/** A "…" button with a small dropdown. Tapping outside or choosing an item closes it. */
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
          {/* Any choice closes it, links included: the page stays mounted after navigating away. */}
          <div role="menu" onClick={() => onOpenChange(false)} className="absolute top-9 right-0 z-50 min-w-44 overflow-hidden rounded-lg border border-line bg-surface py-1 shadow-lg">
            {children}
          </div>
        </>
      )}
    </>
  );
}
