import React, { useMemo, useState } from 'react';
import {
  Archive,
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CONTENT_TYPES,
  CONTENT_TYPES_BY_KEY,
  type ContentItem,
  type ContentStatus,
  type ContentTypeKey,
} from '../shared/contentTypes';

interface ContentListViewProps {
  posts: ContentItem[];
  loading: boolean;
  seeding: boolean;
  onNewContent: () => void;
  onEditPost: (post: ContentItem) => void;
  onArchivePost: (post: ContentItem) => Promise<void>;
  onRestorePost: (post: ContentItem) => Promise<void>;
  onDeletePost: (post: ContentItem) => Promise<void>;
  onViewPublicPost: (type: ContentTypeKey, slug: string) => void;
  onRunDemoSeed: () => Promise<void>;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function statusLabelClass(status: ContentStatus): { label: string; className: string } {
  switch (status) {
    case 'PUBLISHED':
      return { label: 'Published', className: 'text-emerald-700 font-medium' };
    case 'DRAFT':
      return { label: 'Draft', className: 'text-amber-700 font-medium' };
    case 'ARCHIVED':
      return { label: 'Archived', className: 'text-slate-500 font-medium' };
  }
}

export function ContentListView({
  posts,
  loading,
  seeding,
  onNewContent,
  onEditPost,
  onArchivePost,
  onRestorePost,
  onDeletePost,
  onViewPublicPost,
  onRunDemoSeed,
}: ContentListViewProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | ContentTypeKey>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ContentStatus>('all');
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { total: posts.length, DRAFT: 0, PUBLISHED: 0, ARCHIVED: 0 };
    for (const p of posts) c[p.status] += 1;
    return c;
  }, [posts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((item) => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q)
      );
    });
  }, [posts, typeFilter, statusFilter, search]);

  const handleAction = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id);
    setOpenMenuId(null);
    setConfirmDeleteId(null);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Editorial Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <p className="text-xs text-slate-500">Total entries</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <p className="text-xs text-slate-500">Published (public API)</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono tabular-nums">
            {counts.PUBLISHED}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <p className="text-xs text-slate-500">Drafts in progress</p>
          <p className="text-2xl font-bold text-amber-700 mt-1 font-mono tabular-nums">
            {counts.DRAFT}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg px-5 py-4">
          <p className="text-xs text-slate-500">Archived (HTTP 404)</p>
          <p className="text-2xl font-bold text-slate-600 mt-1 font-mono tabular-nums">
            {counts.ARCHIVED}
          </p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          {/* Interactive Type Segmented Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All types
              </button>
              {CONTENT_TYPES.map((ct) => (
                <button
                  key={ct.key}
                  type="button"
                  onClick={() => setTypeFilter(ct.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    typeFilter === ct.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ct.label}
                </button>
              ))}
            </div>

            {/* Interactive Status Segmented Filter */}
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
              {(['all', 'DRAFT', 'PUBLISHED', 'ARCHIVED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all'
                    ? 'All statuses'
                    : st === 'DRAFT'
                      ? 'Draft'
                      : st === 'PUBLISHED'
                        ? 'Published'
                        : 'Archived'}
                </button>
              ))}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or slug…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        {/* Data Table */}
        {loading ? (
          <div className="divide-y divide-slate-100">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 bg-slate-200 rounded w-1/3" />
                  <div className="h-3 bg-slate-100 rounded w-1/4" />
                </div>
                <div className="h-4 bg-slate-100 rounded w-20" />
                <div className="h-4 bg-slate-100 rounded w-24" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="px-6 py-16 text-center max-w-md mx-auto">
            <h3 className="text-base font-semibold text-slate-900">No content items yet</h3>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Create your first News post, Career opening, Doc guide, or Knowledge Base article — or run the demo seed to publish one example of each content type.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onNewContent}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                New content
              </button>
              <button
                type="button"
                disabled={seeding}
                onClick={() => void onRunDemoSeed()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {seeding ? 'Running demo seed…' : 'Run demo seed'}
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">No entries match the current filters.</p>
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setStatusFilter('all');
                setSearch('');
              }}
              className="mt-3 text-xs font-medium text-blue-700 hover:underline"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 pl-5 pr-4">Title &amp; slug</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Rev</th>
                  <th className="py-3 px-4 text-right">Updated</th>
                  <th className="py-3 pl-4 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((post) => {
                  const st = statusLabelClass(post.status);
                  const typeDef = CONTENT_TYPES_BY_KEY[post.type];
                  const isBusy = busyId === post.id;

                  return (
                    <tr
                      key={post.id}
                      className="hover:bg-slate-50/80 transition-colors group"
                    >
                      <td className="py-3.5 pl-5 pr-4 max-w-md">
                        <button
                          type="button"
                          onClick={() => onEditPost(post)}
                          className="text-left block w-full focus:outline-none"
                        >
                          <p className="font-medium text-slate-900 group-hover:text-blue-700 transition-colors truncate">
                            {post.title || 'Untitled draft'}
                          </p>
                          <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                            /{post.type}/{post.slug || '(no slug yet)'}
                          </p>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                        {typeDef.label}
                      </td>
                      <td className={`py-3.5 px-4 whitespace-nowrap ${st.className}`}>
                        {st.label}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        v{post.version}
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatShortDate(post.updatedAt)}
                      </td>
                      <td className="py-3.5 pl-4 pr-5 text-right whitespace-nowrap relative">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEditPost(post)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setOpenMenuId((cur) => (cur === post.id ? null : post.id))
                              }
                              aria-label="More actions"
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {openMenuId === post.id && (
                              <div className="absolute right-0 mt-1 w-48 bg-white border border-slate-200 rounded-lg shadow-sm py-1 z-20 text-left">
                                {post.status === 'PUBLISHED' && post.slug && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      onViewPublicPost(post.type, post.slug);
                                    }}
                                    className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                                    View on public site
                                  </button>
                                )}

                                {post.status !== 'ARCHIVED' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAction(post.id, () => onArchivePost(post))
                                    }
                                    className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                  >
                                    <Archive className="w-3.5 h-3.5 text-slate-400" />
                                    Archive
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleAction(post.id, () => onRestorePost(post))
                                    }
                                    className="w-full px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                                    Restore to draft
                                  </button>
                                )}

                                {confirmDeleteId === post.id ? (
                                  <div className="px-3 py-2 border-t border-slate-100 bg-red-50/70">
                                    <p className="text-[11px] font-medium text-red-800 mb-1.5">
                                      Delete permanently?
                                    </p>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleAction(post.id, () => onDeletePost(post))
                                        }
                                        className="px-2 py-1 text-[11px] font-medium text-white bg-red-700 hover:bg-red-800 rounded"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(post.id)}
                                    className="w-full px-3.5 py-2 text-xs text-red-700 hover:bg-red-50 flex items-center gap-2 border-t border-slate-100"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
