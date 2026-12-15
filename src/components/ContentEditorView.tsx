import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CONTENT_TYPES_BY_KEY,
  sanitizePostFields,
  slugify,
  validateForPublish,
  type ContentItem,
  type ContentTypeKey,
  type FieldDefinition,
  type FieldValue,
  type MediaAsset,
  type TiptapDoc,
  type ValidationIssue,
} from '../shared/contentTypes';
import {
  archivePost,
  deletePost,
  getPostById,
  publishPost,
  PublishValidationError,
  restoreArchivedPost,
  saveDraftPost,
  unpublishPost,
  VersionConflictError,
} from '../lib/cmsStore';
import { TiptapEditor } from './TiptapEditor';
import { TiptapRenderer } from './TiptapRenderer';
import { MediaPickerModal } from './MediaPickerModal';

interface ContentEditorViewProps {
  initialPost: ContentItem;
  mediaAssets: MediaAsset[];
  user: User | null;
  localMode?: boolean;
  existingPosts?: ContentItem[];
  onBack: () => void;
  onPostUpdated: (post: ContentItem) => void;
  onPostDeleted: (postId: string) => void;
  onMediaUploaded: (asset: MediaAsset) => void;
  onViewPublicPost: (type: ContentTypeKey, slug: string) => void;
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function ContentEditorView({
  initialPost,
  mediaAssets,
  user,
  localMode = false,
  existingPosts = [],
  onBack,
  onPostUpdated,
  onPostDeleted,
  onMediaUploaded,
  onViewPublicPost,
}: ContentEditorViewProps) {
  const [serverPost, setServerPost] = useState<ContentItem>(initialPost);
  const [title, setTitle] = useState(initialPost.title);
  const [slug, setSlug] = useState(initialPost.slug);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(initialPost.slug));
  const [excerpt, setExcerpt] = useState(initialPost.excerpt);
  const [body, setBody] = useState<TiptapDoc>(initialPost.body);
  const [fields, setFields] = useState<Record<string, FieldValue>>(initialPost.fields ?? {});
  const [editorRevisionKey, setEditorRevisionKey] = useState(`${initialPost.id}-v${initialPost.version}`);

  const [editorMode, setEditorMode] = useState<'write' | 'preview' | 'json'>('write');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [validationIssues, setValidationIssues] = useState<ValidationIssue[]>([]);
  const [conflictState, setConflictState] = useState<{ serverVersion: number; latestPost: ContentItem } | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [leaveGuardOpen, setLeaveGuardOpen] = useState(false);
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [pendingImageInsert, setPendingImageInsert] = useState<{ url: string; alt: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const typeDef = CONTENT_TYPES_BY_KEY[serverPost.type];
  const isArchived = serverPost.status === 'ARCHIVED';

  const isDirty = useMemo(() => {
    return (
      title !== serverPost.title ||
      slug !== serverPost.slug ||
      excerpt !== serverPost.excerpt ||
      JSON.stringify(body) !== JSON.stringify(serverPost.body) ||
      JSON.stringify(fields) !== JSON.stringify(serverPost.fields ?? {})
    );
  }, [title, slug, excerpt, body, fields, serverPost]);

  // Warn browser tab unload when unsaved changes exist
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const syncFromServerPost = useCallback((next: ContentItem) => {
    setServerPost(next);
    setTitle(next.title);
    setSlug(next.slug);
    setSlugManuallyEdited(Boolean(next.slug));
    setExcerpt(next.excerpt);
    setBody(next.body);
    setFields(next.fields ?? {});
    setEditorRevisionKey(`${next.id}-v${next.version}-${Date.now()}`);
    setValidationIssues([]);
    setConflictState(null);
    onPostUpdated(next);
  }, [onPostUpdated]);

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (!slugManuallyEdited) {
      setSlug(slugify(nextTitle));
    }
  };

  const handleFieldChange = (name: string, value: FieldValue) => {
    setFields((prev) => ({ ...prev, [name]: value }));
    setValidationIssues((prev) => prev.filter((issue) => issue.field !== name));
  };

  const handleError = (err: unknown) => {
    if (err instanceof PublishValidationError) {
      setValidationIssues(err.issues);
      setFeedback({
        kind: 'error',
        text: `Cannot publish yet: ${err.issues.length} requirement${err.issues.length === 1 ? '' : 's'} need attention below.`,
      });
      return;
    }
    if (err instanceof VersionConflictError) {
      setConflictState({
        serverVersion: err.serverVersion,
        latestPost: err.serverPost,
      });
      setFeedback({
        kind: 'error',
        text: err.message,
      });
      return;
    }
    setFeedback({
      kind: 'error',
      text: err instanceof Error ? err.message : 'Operation failed.',
    });
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setFeedback(null);
    setValidationIssues([]);
    try {
      if (localMode) {
        const cleanSlug = slug.trim() ? slugify(slug) : '';
        if (
          cleanSlug &&
          existingPosts.some(
            (p) => p.type === serverPost.type && p.slug === cleanSlug && p.id !== serverPost.id,
          )
        ) {
          throw new Error(`Slug "${cleanSlug}" is already used by another ${serverPost.type} item.`);
        }
        const now = new Date().toISOString();
        const updated: ContentItem = {
          ...serverPost,
          title: title.trim(),
          slug: cleanSlug,
          excerpt: excerpt.trim(),
          body,
          fields: sanitizePostFields(serverPost.type, fields),
          version: serverPost.version + 1,
          updatedAt: now,
        };
        syncFromServerPost(updated);
        setFeedback({ kind: 'success', text: `Draft saved (v${updated.version}).` });
        return;
      }

      const updated = await saveDraftPost(serverPost.id, serverPost.version, serverPost.type, {
        title,
        slug,
        excerpt,
        body,
        fields,
      });
      syncFromServerPost(updated);
      setFeedback({ kind: 'success', text: `Draft saved (v${updated.version}).` });
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handlePublishOrUpdate = async () => {
    setSaving(true);
    setFeedback(null);
    setValidationIssues([]);
    try {
      if (localMode) {
        const cleanSlug = slugify(slug || title);
        const cleanFields = sanitizePostFields(serverPost.type, fields);
        const issues = validateForPublish({
          type: serverPost.type,
          title: title.trim(),
          slug: cleanSlug,
          body,
          fields: cleanFields,
        });
        if (
          cleanSlug &&
          existingPosts.some(
            (p) => p.type === serverPost.type && p.slug === cleanSlug && p.id !== serverPost.id,
          )
        ) {
          issues.push({
            field: 'slug',
            label: 'Slug',
            message: `Slug "${cleanSlug}" is already used by another ${serverPost.type} item.`,
          });
        }
        if (issues.length > 0) {
          throw new PublishValidationError(issues);
        }
        const now = new Date().toISOString();
        const updated: ContentItem = {
          ...serverPost,
          title: title.trim(),
          slug: cleanSlug,
          excerpt: excerpt.trim(),
          body,
          fields: cleanFields,
          status: 'PUBLISHED',
          version: serverPost.version + 1,
          updatedAt: now,
          publishedAt: serverPost.publishedAt ?? now,
          archivedAt: null,
        };
        syncFromServerPost(updated);
        setFeedback({
          kind: 'success',
          text:
            serverPost.status === 'PUBLISHED'
              ? `Published item updated (v${updated.version}). Changes are immediately live on the public API.`
              : `Published (v${updated.version}). Now live at /api/v1/content/${updated.type}/slug/${updated.slug}.`,
        });
        return;
      }

      const updated = await publishPost(serverPost.id, serverPost.version, serverPost.type, {
        title,
        slug: slug || slugify(title),
        excerpt,
        body,
        fields,
      });
      syncFromServerPost(updated);
      setFeedback({
        kind: 'success',
        text:
          serverPost.status === 'PUBLISHED'
            ? `Published item updated (v${updated.version}). Changes are immediately live on the public API.`
            : `Published (v${updated.version}). Now live at /api/v1/content/${updated.type}/slug/${updated.slug}.`,
      });
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleUnpublish = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = localMode
        ? {
            ...serverPost,
            status: 'DRAFT' as const,
            version: serverPost.version + 1,
            updatedAt: new Date().toISOString(),
          }
        : await unpublishPost(serverPost.id, serverPost.version);
      syncFromServerPost(updated);
      setFeedback({
        kind: 'success',
        text: 'Unpublished back to draft. The public API now returns HTTP 404 for this slug.',
      });
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    setMenuOpen(false);
    setSaving(true);
    setFeedback(null);
    try {
      const now = new Date().toISOString();
      const updated = localMode
        ? {
            ...serverPost,
            status: 'ARCHIVED' as const,
            version: serverPost.version + 1,
            updatedAt: now,
            archivedAt: now,
          }
        : await archivePost(serverPost.id, serverPost.version);
      syncFromServerPost(updated);
      setFeedback({
        kind: 'success',
        text: 'Item archived. Public API requests now return HTTP 404.',
      });
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const updated = localMode
        ? {
            ...serverPost,
            status: 'DRAFT' as const,
            version: serverPost.version + 1,
            updatedAt: new Date().toISOString(),
            archivedAt: null,
          }
        : await restoreArchivedPost(serverPost.id, serverPost.version);
      syncFromServerPost(updated);
      setFeedback({
        kind: 'success',
        text: 'Restored to draft. Review fields and click Publish when ready.',
      });
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    try {
      if (!localMode) {
        await deletePost(serverPost.id);
      }
      onPostDeleted(serverPost.id);
    } catch (err) {
      handleError(err);
      setSaving(false);
    }
  };

  const handleReloadLatest = async () => {
    setSaving(true);
    try {
      if (localMode) {
        const match = existingPosts.find((p) => p.id === serverPost.id) ?? serverPost;
        syncFromServerPost(match);
        setFeedback({ kind: 'success', text: `Reloaded latest revision (v${match.version}).` });
        return;
      }
      const fresh = await getPostById(serverPost.id);
      if (fresh) {
        syncFromServerPost(fresh);
        setFeedback({ kind: 'success', text: `Reloaded latest server revision (v${fresh.version}).` });
      }
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPublicUrl = async () => {
    if (!serverPost.slug) return;
    const url = `${window.location.origin}/api/v1/content/${serverPost.type}/slug/${serverPost.slug}`;
    await navigator.clipboard.writeText(url);
    setCopiedUrl(true);
    setMenuOpen(false);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleRequestBack = () => {
    if (isDirty) {
      setLeaveGuardOpen(true);
    } else {
      onBack();
    }
  };

  const issueByField = useMemo(() => {
    const map: Record<string, string> = {};
    for (const issue of validationIssues) {
      map[issue.field] = issue.message;
    }
    return map;
  }, [validationIssues]);

  const renderFieldInput = (field: FieldDefinition) => {
    const val = fields[field.name];
    const errMsg = issueByField[field.name];
    const baseInput = `w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none transition-colors disabled:bg-slate-50 disabled:text-slate-500 ${
      errMsg ? 'border-red-500 focus:border-red-600' : 'border-slate-200 focus:border-blue-600'
    }`;

    if (field.kind === 'boolean') {
      const checked = Boolean(val);
      return (
        <div className="flex items-center justify-between gap-4 pt-1">
          <span className="text-xs text-slate-600">{field.helpText}</span>
          <div className="inline-flex p-0.5 bg-slate-100 rounded-md shrink-0">
            <button
              type="button"
              disabled={isArchived}
              onClick={() => handleFieldChange(field.name, true)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                checked ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Yes
            </button>
            <button
              type="button"
              disabled={isArchived}
              onClick={() => handleFieldChange(field.name, false)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                !checked ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              No
            </button>
          </div>
        </div>
      );
    }

    if (field.kind === 'select') {
      return (
        <select
          id={`field-${field.name}`}
          disabled={isArchived}
          value={typeof val === 'string' ? val : ''}
          onChange={(e) => handleFieldChange(field.name, e.target.value)}
          className={baseInput}
        >
          <option value="">Select {field.label.toLowerCase()}…</option>
          {field.options?.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      );
    }

    if (field.kind === 'number') {
      return (
        <input
          id={`field-${field.name}`}
          type="number"
          disabled={isArchived}
          value={val === null || val === undefined ? '' : String(val)}
          onChange={(e) =>
            handleFieldChange(field.name, e.target.value === '' ? null : Number(e.target.value))
          }
          placeholder={field.placeholder}
          className={`${baseInput} font-mono tabular-nums`}
        />
      );
    }

    return (
      <input
        id={`field-${field.name}`}
        type={field.kind === 'date' ? 'date' : field.kind === 'url' ? 'url' : 'text'}
        disabled={isArchived}
        value={typeof val === 'string' ? val : ''}
        onChange={(e) => handleFieldChange(field.name, e.target.value)}
        placeholder={field.placeholder}
        className={baseInput}
      />
    );
  };

  return (
    <div className="space-y-5">
      {/* Sticky Contextual Editor Header */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleRequestBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Content
          </button>
          <span className="text-slate-300" aria-hidden="true">/</span>
          <span className="text-sm text-slate-600 whitespace-nowrap shrink-0">{typeDef.label}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span
            className={`text-xs font-medium whitespace-nowrap shrink-0 ${
              serverPost.status === 'PUBLISHED'
                ? 'text-emerald-700'
                : serverPost.status === 'DRAFT'
                  ? 'text-amber-700'
                  : 'text-slate-500'
            }`}
          >
            {serverPost.status === 'PUBLISHED'
              ? 'Published'
              : serverPost.status === 'DRAFT'
                ? 'Draft'
                : 'Archived'}
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <span className="text-xs font-mono tabular-nums text-slate-500 hidden sm:inline whitespace-nowrap shrink-0">
            v{serverPost.version}
          </span>
          {isDirty && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs text-amber-700 font-medium whitespace-nowrap shrink-0">
                Unsaved changes
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {serverPost.status === 'DRAFT' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveDraft()}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Save draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handlePublishOrUpdate()}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {saving ? 'Publishing…' : 'Publish'}
              </button>
            </>
          )}

          {serverPost.status === 'PUBLISHED' && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleUnpublish()}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                Unpublish
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handlePublishOrUpdate()}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {saving ? 'Updating…' : 'Update'}
              </button>
            </>
          )}

          {serverPost.status === 'ARCHIVED' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleRestore()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              Restore to draft
            </button>
          )}

          {/* Overflow Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="More item actions"
              className="p-2 text-slate-600 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-lg shadow-sm py-1 z-30">
                {serverPost.status === 'PUBLISHED' && serverPost.slug && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onViewPublicPost(serverPost.type, serverPost.slug);
                      }}
                      className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      View on public website
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPublicUrl()}
                      className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                    >
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                      Copy public API URL
                    </button>
                  </>
                )}

                {serverPost.status !== 'ARCHIVED' && (
                  <button
                    type="button"
                    onClick={() => void handleArchive()}
                    className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                  >
                    <Archive className="w-3.5 h-3.5 text-slate-400" />
                    Archive item
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setConfirmDeleteOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-xs text-red-700 hover:bg-red-50 flex items-center gap-2 border-t border-slate-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete permanently
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Feedback / Version Conflict Banners */}
      {copiedUrl && (
        <div className="px-4 py-3 bg-slate-900 text-white text-xs rounded-lg flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          Copied public API endpoint URL to clipboard.
        </div>
      )}

      {conflictState && (
        <div className="px-5 py-4 bg-amber-50 border border-amber-300 rounded-lg flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-950">
                Version conflict detected (server is at v{conflictState.serverVersion})
              </p>
              <p className="text-xs text-amber-900 mt-0.5">
                Another session modified this item after you opened v{serverPost.version}. Reload the latest revision so nothing is silently overwritten.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleReloadLatest()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload latest (v{conflictState.serverVersion})
          </button>
        </div>
      )}

      {feedback && !conflictState && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-start gap-2.5 ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.kind === 'success' ? (
            <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {validationIssues.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-5 py-4">
          <p className="text-sm font-semibold text-red-900 mb-2">
            Missing or invalid fields required to publish
          </p>
          <ul className="space-y-1.5 text-xs text-red-800 list-disc pl-5">
            {validationIssues.map((issue) => (
              <li key={`${issue.field}-${issue.message}`}>
                <span className="font-semibold">{issue.label}:</span> {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Main 2-Column Editorial Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Left: Core Fields + Tiptap Editor */}
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          {/* Title */}
          <div>
            <label htmlFor="post-title" className="block text-xs font-medium text-slate-600 mb-1.5">
              Title <span className="text-slate-400">· Required to publish</span>
            </label>
            <input
              id="post-title"
              type="text"
              disabled={isArchived}
              value={title}
              onChange={(e) => {
                handleTitleChange(e.target.value);
                setValidationIssues((prev) => prev.filter((i) => i.field !== 'title'));
              }}
              placeholder={`Enter ${typeDef.singularLabel.toLowerCase()} title…`}
              className={`w-full px-3.5 py-2.5 text-lg font-semibold text-slate-900 bg-white border rounded-lg focus:outline-none transition-colors disabled:bg-slate-50 ${
                issueByField.title
                  ? 'border-red-500 focus:border-red-600'
                  : 'border-slate-200 focus:border-blue-600'
              }`}
            />
            {issueByField.title && (
              <p className="text-xs text-red-700 mt-1">{issueByField.title}</p>
            )}
          </div>

          {/* Slug */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="post-slug" className="text-xs font-medium text-slate-600">
                Slug <span className="text-slate-400">· Unique within {typeDef.label}</span>
              </label>
              {!isArchived && (
                <button
                  type="button"
                  onClick={() => {
                    setSlug(slugify(title));
                    setSlugManuallyEdited(false);
                  }}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Generate from title
                </button>
              )}
            </div>
            <div className="flex items-center border rounded-lg overflow-hidden bg-white focus-within:border-blue-600 border-slate-200">
              <span className="px-3 py-2 text-xs font-mono text-slate-500 bg-slate-50 border-r border-slate-200 shrink-0">
                /api/v1/content/{serverPost.type}/slug/
              </span>
              <input
                id="post-slug"
                type="text"
                disabled={isArchived}
                value={slug}
                onChange={(e) => {
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                  setSlugManuallyEdited(true);
                  setValidationIssues((prev) => prev.filter((i) => i.field !== 'slug'));
                }}
                placeholder="my-first-post"
                className="flex-1 min-w-0 px-3 py-2 text-sm font-mono text-slate-900 bg-white focus:outline-none disabled:bg-slate-50"
              />
            </div>
            {issueByField.slug && (
              <p className="text-xs text-red-700 mt-1">{issueByField.slug}</p>
            )}
          </div>

          {/* Excerpt */}
          <div>
            <label htmlFor="post-excerpt" className="block text-xs font-medium text-slate-600 mb-1.5">
              Excerpt <span className="text-slate-400">· Summary returned in public list endpoints</span>
            </label>
            <textarea
              id="post-excerpt"
              rows={2}
              disabled={isArchived}
              value={excerpt}
              onChange={(e) => setExcerpt(e.target.value)}
              placeholder="Write a concise one- or two-sentence summary…"
              className="w-full px-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 resize-y disabled:bg-slate-50"
            />
          </div>

          {/* Body Editor with Write / Preview / ProseMirror JSON Switch */}
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-xs font-medium text-slate-600">
                Body <span className="text-slate-400">· Tiptap ProseMirror JSON</span>
              </span>
              <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    ['write', 'Write'],
                    ['preview', 'Preview'],
                    ['json', 'ProseMirror JSON'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setEditorMode(mode)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      editorMode === mode
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {editorMode === 'write' && (
              <TiptapEditor
                value={body}
                editorKey={editorRevisionKey}
                readOnly={isArchived}
                onChange={(nextDoc) => {
                  setBody(nextDoc);
                  setValidationIssues((prev) => prev.filter((i) => i.field !== 'body'));
                }}
                onOpenMediaPicker={() => setMediaPickerOpen(true)}
                pendingImageInsert={pendingImageInsert}
                onImageInserted={() => setPendingImageInsert(null)}
              />
            )}

            {editorMode === 'preview' && (
              <div className="border border-slate-200 rounded-lg bg-white p-6 min-h-[380px]">
                <h1 className="text-2xl font-bold text-slate-900 mb-3">
                  {title || 'Untitled draft'}
                </h1>
                {excerpt && (
                  <p className="text-base text-slate-600 leading-relaxed pb-5 mb-6 border-b border-slate-200">
                    {excerpt}
                  </p>
                )}
                <TiptapRenderer doc={body} />
              </div>
            )}

            {editorMode === 'json' && (
              <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed overflow-auto max-h-[460px]">
                <code>{JSON.stringify(body, null, 2)}</code>
              </pre>
            )}

            {issueByField.body && (
              <p className="text-xs text-red-700 mt-1.5">{issueByField.body}</p>
            )}
          </div>
        </div>

        {/* Right: Guided Details Panel generated from ContentType schema */}
        <aside className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-sm font-semibold text-slate-900">{typeDef.label} details</h2>
              <p className="text-xs text-slate-500 mt-0.5">{typeDef.purpose}</p>
            </div>

            {typeDef.fields.length === 0 ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                News posts require no additional structured fields beyond title, unique slug, and rich-text body.
              </p>
            ) : (
              <div className="space-y-4">
                {typeDef.fields.map((field) => (
                  <div key={field.name}>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <label
                        htmlFor={`field-${field.name}`}
                        className="text-xs font-medium text-slate-700"
                      >
                        {field.label}
                      </label>
                      <span
                        className={`text-[11px] ${
                          field.required ? 'text-blue-700 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {field.required ? 'Required to publish' : 'Optional'}
                      </span>
                    </div>
                    {renderFieldInput(field)}
                    {field.kind !== 'boolean' && field.helpText && !issueByField[field.name] && (
                      <p className="text-[11px] text-slate-500 mt-1">{field.helpText}</p>
                    )}
                    {issueByField[field.name] && (
                      <p className="text-[11px] text-red-700 mt-1">{issueByField[field.name]}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Document Lifecycle & Metadata */}
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-xs font-semibold text-slate-900 pb-3 border-b border-slate-100">
              Publication metadata
            </h3>
            <dl className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Destination hint</dt>
                <dd className="text-slate-800 font-medium text-right">{typeDef.destinationHint}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Revision</dt>
                <dd className="font-mono tabular-nums text-slate-800">v{serverPost.version}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Created</dt>
                <dd className="tabular-nums text-slate-700">{formatTimestamp(serverPost.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Last updated</dt>
                <dd className="tabular-nums text-slate-700">{formatTimestamp(serverPost.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">Published at</dt>
                <dd className="tabular-nums text-slate-700">{formatTimestamp(serverPost.publishedAt)}</dd>
              </div>
              {serverPost.archivedAt && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Archived at</dt>
                  <dd className="tabular-nums text-slate-700">{formatTimestamp(serverPost.archivedAt)}</dd>
                </div>
              )}
            </dl>
          </div>
        </aside>
      </div>

      {/* Media Picker Modal */}
      <MediaPickerModal
        isOpen={mediaPickerOpen}
        assets={mediaAssets}
        user={user}
        onClose={() => setMediaPickerOpen(false)}
        onSelect={(asset) => {
          setPendingImageInsert({ url: asset.url, alt: asset.alt || asset.originalName });
          setMediaPickerOpen(false);
        }}
        onAssetUploaded={onMediaUploaded}
      />

      {/* Unsaved Changes Guard Modal */}
      {leaveGuardOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-slate-900">Unsaved changes</h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              You have edits that have not been saved yet. Discard your unsaved changes and return to the content list?
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setLeaveGuardOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeaveGuardOpen(false);
                  onBack();
                }}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors"
              >
                Discard changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanent Delete Confirmation Modal */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <h3 className="text-base font-semibold text-slate-900">Delete content item</h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              This permanently deletes &ldquo;{title || 'Untitled draft'}&rdquo;. If you want to hide it from the public API while preserving history, archive it instead.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="px-4 py-2 text-sm font-medium text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors disabled:opacity-50"
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
