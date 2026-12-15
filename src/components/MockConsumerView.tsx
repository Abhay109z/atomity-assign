import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, RefreshCw, Search } from 'lucide-react';
import {
  CONTENT_TYPES,
  CONTENT_TYPES_BY_KEY,
  isValidHttpUrl,
  type ContentItem,
  type ContentTypeKey,
} from '../shared/contentTypes';
import { publicApiRequest } from '../lib/publicApi';
import { TiptapRenderer } from './TiptapRenderer';

interface PublicListItem {
  id: string;
  type: ContentTypeKey;
  title: string;
  slug: string;
  excerpt: string;
  fields: Record<string, string | number | boolean | null>;
  authorName: string;
  publishedAt: string | null;
  updatedAt: string;
}

interface MockConsumerViewProps {
  initialType?: ContentTypeKey;
  initialSlug?: string | null;
  localPreviewPosts?: ContentItem[] | null;
  onOpenAdmin: () => void;
  onOpenApiExplorer: () => void;
}

function formatPublishedDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function MockConsumerView({
  initialType = 'news',
  initialSlug = null,
  localPreviewPosts = null,
  onOpenAdmin,
  onOpenApiExplorer,
}: MockConsumerViewProps) {
  const [activeType, setActiveType] = useState<ContentTypeKey>(initialType);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialSlug);
  const [items, setItems] = useState<PublicListItem[]>([]);
  const [article, setArticle] = useState<ContentItem | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [notFoundStatus, setNotFoundStatus] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setActiveType(initialType);
    setSelectedSlug(initialSlug);
  }, [initialType, initialSlug]);

  const fetchList = useCallback(
    async (type: ContentTypeKey) => {
      setLoadingList(true);
      setErrorMessage(null);
      try {
        const sortParam = type === 'docs' ? '&sort=order' : '';
        const resp = await publicApiRequest<{ items?: PublicListItem[] }>(
          `/api/v1/content/${type}?size=50${sortParam}`,
          localPreviewPosts,
        );
        if (!resp.ok) {
          throw new Error(`Public API returned HTTP ${resp.status}`);
        }
        setItems(resp.data.items ?? []);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to reach public content API.');
        setItems([]);
      } finally {
        setLoadingList(false);
      }
    },
    [localPreviewPosts],
  );

  const fetchArticle = useCallback(
    async (type: ContentTypeKey, slug: string) => {
      setLoadingArticle(true);
      setNotFoundStatus(null);
      setErrorMessage(null);
      try {
        const resp = await publicApiRequest<ContentItem>(
          `/api/v1/content/${type}/slug/${encodeURIComponent(slug)}`,
          localPreviewPosts,
        );
        if (resp.status === 404) {
          setArticle(null);
          setNotFoundStatus(
            `HTTP 404 — No published ${type} item exists for slug "${slug}". It may have been unpublished or archived.`,
          );
          return;
        }
        if (!resp.ok) {
          throw new Error(`Public API returned HTTP ${resp.status}`);
        }
        setArticle(resp.data);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to fetch published item.');
        setArticle(null);
      } finally {
        setLoadingArticle(false);
      }
    },
    [localPreviewPosts],
  );

  useEffect(() => {
    void fetchList(activeType);
  }, [activeType, fetchList]);

  useEffect(() => {
    if (selectedSlug) {
      void fetchArticle(activeType, selectedSlug);
    } else {
      setArticle(null);
      setNotFoundStatus(null);
    }
  }, [activeType, selectedSlug, fetchArticle]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.excerpt.toLowerCase().includes(q) ||
        String(i.fields.department ?? '').toLowerCase().includes(q) ||
        String(i.fields.section ?? '').toLowerCase().includes(q) ||
        String(i.fields.symptom ?? '').toLowerCase().includes(q),
    );
  }, [items, search]);

  const docsBySection = useMemo(() => {
    if (activeType !== 'docs') return [];
    const groups = new Map<string, PublicListItem[]>();
    for (const item of filteredItems) {
      const sec = String(item.fields.section || 'General');
      const existing = groups.get(sec) ?? [];
      existing.push(item);
      groups.set(sec, existing);
    }
    return Array.from(groups.entries());
  }, [activeType, filteredItems]);

  const typeDef = CONTENT_TYPES_BY_KEY[activeType];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setActiveType('news');
              setSelectedSlug(null);
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            Atomity
          </button>

          {/* Zone 2: 4 clean single-line text nav links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            {CONTENT_TYPES.map((ct) => {
              const isActive = activeType === ct.key;
              return (
                <button
                  key={ct.key}
                  type="button"
                  onClick={() => {
                    setActiveType(ct.key);
                    setSelectedSlug(null);
                    setSearch('');
                  }}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-blue-700'
                      : 'text-slate-500 border-transparent hover:text-slate-900'
                  }`}
                >
                  {ct.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Admin CMS
            </button>
          </div>
        </div>
      </header>

      {/* Main Editorial Reader Surface */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10">
        {selectedSlug ? (
          <div className="max-w-3xl mx-auto">
            <div className="flex items-center justify-between gap-4 mb-8">
              <button
                type="button"
                onClick={() => setSelectedSlug(null)}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to {typeDef.label}
              </button>
              <button
                type="button"
                onClick={() => void fetchArticle(activeType, selectedSlug)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refetch from API
              </button>
            </div>

            {loadingArticle ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-4 bg-slate-100 rounded w-1/4" />
                <div className="h-9 bg-slate-200 rounded w-3/4" />
                <div className="h-4 bg-slate-100 rounded w-full" />
                <div className="h-64 bg-slate-100 rounded w-full mt-6" />
              </div>
            ) : notFoundStatus ? (
              <div className="border border-slate-200 rounded-xl p-8 bg-slate-50">
                <p className="text-xs font-mono text-red-700 mb-2">404 NOT FOUND</p>
                <h1 className="text-xl font-bold text-slate-900">Content unavailable</h1>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{notFoundStatus}</p>
                <button
                  type="button"
                  onClick={() => setSelectedSlug(null)}
                  className="mt-5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Browse published {typeDef.label.toLowerCase()}
                </button>
              </div>
            ) : article ? (
              <article>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-3">
                  <span className="font-medium text-slate-700">{typeDef.label}</span>
                  {article.publishedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <time dateTime={article.publishedAt}>
                        {formatPublishedDate(article.publishedAt)}
                      </time>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{article.authorName}</span>
                </div>

                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight">
                  {article.title}
                </h1>

                {article.excerpt && (
                  <p className="text-lg text-slate-600 leading-relaxed mt-4">
                    {article.excerpt}
                  </p>
                )}

                {/* Structured Type-Specific Metadata Strip */}
                {article.type === 'career' && (
                  <div className="mt-6 p-5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                      <div>
                        <span className="text-xs text-slate-500 block">Department</span>
                        <span className="font-medium text-slate-900">
                          {String(article.fields.department || '—')}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Location</span>
                        <span className="font-medium text-slate-900">
                          {String(article.fields.location || '—')}
                          {article.fields.remote ? ' · Remote eligible' : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-xs text-slate-500 block">Employment</span>
                        <span className="font-medium text-slate-900 capitalize">
                          {String(article.fields.employmentType || '—')}
                        </span>
                      </div>
                      {article.fields.closingDate && (
                        <div>
                          <span className="text-xs text-slate-500 block">Closes</span>
                          <span className="font-medium text-slate-900 font-mono tabular-nums text-xs">
                            {String(article.fields.closingDate)}
                          </span>
                        </div>
                      )}
                    </div>
                    {typeof article.fields.applyUrl === 'string' &&
                      isValidHttpUrl(article.fields.applyUrl) && (
                        <a
                          href={article.fields.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Apply now
                          <ArrowUpRight className="w-4 h-4" />
                        </a>
                      )}
                  </div>
                )}

                {article.type === 'docs' && (
                  <div className="mt-6 py-3 px-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex flex-wrap items-center gap-2">
                    <span>Section:</span>
                    <span className="font-semibold text-slate-900">
                      {String(article.fields.section || 'General')}
                    </span>
                    {article.fields.order !== null && article.fields.order !== undefined && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Order {String(article.fields.order)}
                        </span>
                      </>
                    )}
                  </div>
                )}

                {article.type === 'kb' && (
                  <div className="mt-6 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5 text-xs">
                    <p className="text-slate-700">
                      <span className="font-semibold text-slate-900">Symptom: </span>
                      {String(article.fields.symptom || '—')}
                    </p>
                    <p className="text-slate-600">
                      <span className="font-medium text-slate-800">Product: </span>
                      {String(article.fields.product || '—')}
                      {article.fields.affectedVersions ? (
                        <>
                          {' · '}
                          <span className="font-medium text-slate-800">Affected versions: </span>
                          <span className="font-mono">{String(article.fields.affectedVersions)}</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                )}

                <hr className="my-8 border-t border-slate-200" />

                {/* Rendered Tiptap ProseMirror JSON */}
                <TiptapRenderer doc={article.body} />

                <div className="mt-12 pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                  <span className="font-mono">
                    GET /api/v1/content/{article.type}/slug/{article.slug}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenApiExplorer}
                    className="text-blue-700 font-medium hover:underline"
                  >
                    Inspect raw API JSON
                  </button>
                </div>
              </article>
            ) : null}
          </div>
        ) : (
          <div>
            {/* Section Header */}
            <div className="pb-8 border-b border-slate-200 flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-medium text-blue-700 mb-2">
                  Example consumer website · Live read-only API
                </p>
                <h1 className="text-3xl font-bold tracking-tight text-slate-900">
                  {typeDef.label}
                </h1>
                <p className="text-base text-slate-600 mt-2 leading-relaxed">{typeDef.purpose}</p>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={`Filter ${typeDef.label.toLowerCase()}…`}
                    className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void fetchList(activeType)}
                  title="Refresh from Public API"
                  className="p-2 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {errorMessage && (
              <div className="mt-6 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {errorMessage}
              </div>
            )}

            {/* Content Index */}
            <div className="mt-8">
              {loadingList ? (
                <div className="divide-y divide-slate-100">
                  {[1, 2, 3].map((k) => (
                    <div key={k} className="py-6 space-y-2.5 animate-pulse">
                      <div className="h-3 bg-slate-100 rounded w-1/5" />
                      <div className="h-5 bg-slate-200 rounded w-2/5" />
                      <div className="h-4 bg-slate-100 rounded w-3/4" />
                    </div>
                  ))}
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="py-16 px-6 text-center border border-slate-200 rounded-xl bg-slate-50/70">
                  <h2 className="text-base font-semibold text-slate-900">
                    No published {typeDef.label.toLowerCase()} yet
                  </h2>
                  <p className="text-sm text-slate-600 mt-1.5 max-w-md mx-auto leading-relaxed">
                    The public API (<code className="font-mono text-xs">{typeDef.publicRoutePrefix}</code>) only returns items with status Published. Publish an entry in Admin CMS or run the Demo Seed to populate this section.
                  </p>
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                    >
                      Open Admin CMS
                    </button>
                    <button
                      type="button"
                      onClick={onOpenApiExplorer}
                      className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                    >
                      Test API endpoint
                    </button>
                  </div>
                </div>
              ) : activeType === 'docs' ? (
                <div className="space-y-8">
                  {docsBySection.map(([sectionName, sectionDocs]) => (
                    <section key={sectionName}>
                      <h2 className="text-sm font-semibold text-slate-900 pb-2.5 border-b border-slate-200">
                        {sectionName}
                      </h2>
                      <div className="divide-y divide-slate-100">
                        {sectionDocs.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedSlug(item.slug)}
                            className="w-full text-left py-4 flex items-baseline justify-between gap-4 hover:bg-slate-50/70 px-2 -mx-2 rounded-lg transition-colors group"
                          >
                            <div className="min-w-0">
                              <p className="text-base font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                                {item.title}
                              </p>
                              {item.excerpt && (
                                <p className="text-sm text-slate-600 mt-1 line-clamp-2">
                                  {item.excerpt}
                                </p>
                              )}
                            </div>
                            <span className="text-xs font-mono text-slate-400 shrink-0">
                              /{item.slug}
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredItems.map((item) => (
                    <article key={item.id} className="py-6 first:pt-0">
                      <button
                        type="button"
                        onClick={() => setSelectedSlug(item.slug)}
                        className="w-full text-left group focus:outline-none"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5">
                          {item.type === 'career' ? (
                            <>
                              <span className="font-medium text-slate-700">
                                {String(item.fields.department || 'Engineering')}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{String(item.fields.location || '')}</span>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">
                                {String(item.fields.employmentType || '')}
                              </span>
                              {item.fields.remote ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-emerald-700 font-medium">Remote</span>
                                </>
                              ) : null}
                            </>
                          ) : item.type === 'kb' ? (
                            <>
                              <span className="font-medium text-slate-700">
                                {String(item.fields.product || 'General')}
                              </span>
                              {item.fields.affectedVersions ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">
                                    {String(item.fields.affectedVersions)}
                                  </span>
                                </>
                              ) : null}
                              <span aria-hidden="true">·</span>
                              <time>{formatPublishedDate(item.publishedAt)}</time>
                            </>
                          ) : (
                            <>
                              <time>{formatPublishedDate(item.publishedAt)}</time>
                              <span aria-hidden="true">·</span>
                              <span>{item.authorName}</span>
                            </>
                          )}
                        </div>

                        <h2 className="text-xl font-bold text-slate-900 group-hover:text-blue-700 transition-colors">
                          {item.title}
                        </h2>

                        {item.type === 'kb' && item.fields.symptom && (
                          <p className="text-xs font-mono text-slate-600 mt-1.5">
                            Symptom: {String(item.fields.symptom)}
                          </p>
                        )}

                        {item.excerpt && (
                          <p className="text-sm text-slate-600 leading-relaxed mt-2 max-w-3xl">
                            {item.excerpt}
                          </p>
                        )}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-slate-50/70">
        <div className="max-w-6xl mx-auto px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Atomity Example Consumer Website — rendered exclusively from /api/v1/content</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenApiExplorer}
              className="hover:text-slate-900 transition-colors"
            >
              Public API Explorer
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-slate-900 transition-colors"
            >
              Admin CMS
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
