import firebaseConfig from '../../firebase-applet-config.json';
import {
  CONTENT_TYPES,
  createEmptyTiptapDoc,
  isContentTypeKey,
  SLUG_REGEX,
  type ContentItem,
  type ContentTypeKey,
  type FieldValue,
  type TiptapDoc,
} from '../shared/contentTypes';

export interface PublicApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  durationMs: number;
  data: T;
  source: 'express' | 'firestore-public' | 'local-preview';
}

type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { mapValue: { fields?: Record<string, FirestoreValue> } }
  | { arrayValue: { values?: FirestoreValue[] } };

function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return null;
}

let expressAvailablePromise: Promise<boolean> | null = null;

export function hasExpressBackend(): Promise<boolean> {
  if (!expressAvailablePromise) {
    expressAvailablePromise = (async () => {
      try {
        const resp = await fetch('/health/readiness', { cache: 'no-store' });
        if (!resp.ok) return false;
        const contentType = resp.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) return false;
        const json = (await resp.json()) as { status?: string; service?: string };
        return json.status === 'UP' && json.service === 'atomity-cms';
      } catch {
        return false;
      }
    })();
  }
  return expressAvailablePromise;
}

async function fetchPublishedPostsDirectly(): Promise<ContentItem[]> {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId,
  )}/databases/${encodeURIComponent(databaseId)}/documents:runQuery`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'posts' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'PUBLISHED' },
          },
        },
        limit: 200,
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Public content query failed (HTTP ${response.status}).`);
  }

  const rows = (await response.json()) as Array<{
    document?: { fields?: Record<string, FirestoreValue> };
  }>;

  const items: ContentItem[] = [];
  for (const row of rows) {
    if (!row.document?.fields) continue;
    const raw = decodeFirestoreValue({ mapValue: { fields: row.document.fields } }) as Record<
      string,
      unknown
    >;
    const status = String(raw.status ?? 'DRAFT') as ContentItem['status'];
    if (status !== 'PUBLISHED') continue;
    items.push({
      id: String(raw.id ?? ''),
      type: String(raw.type ?? 'news') as ContentTypeKey,
      title: String(raw.title ?? ''),
      slug: String(raw.slug ?? ''),
      excerpt: String(raw.excerpt ?? ''),
      body: (raw.body as TiptapDoc) ?? createEmptyTiptapDoc(),
      fields: (raw.fields as Record<string, FieldValue>) ?? {},
      status,
      version: Number(raw.version ?? 1),
      authorUid: String(raw.authorUid ?? ''),
      authorName: String(raw.authorName ?? 'Editorial Admin'),
      createdAt: String(raw.createdAt ?? ''),
      updatedAt: String(raw.updatedAt ?? ''),
      publishedAt: raw.publishedAt ? String(raw.publishedAt) : null,
      archivedAt: raw.archivedAt ? String(raw.archivedAt) : null,
    });
  }
  return items;
}

function queryPostsArray(
  targetPath: string,
  allPosts: ContentItem[],
  source: 'firestore-public' | 'local-preview',
  startTime: number,
): PublicApiResponse {
  const url = new URL(targetPath, window.location.origin);
  const pathname = url.pathname;
  const published = allPosts.filter((p) => p.status === 'PUBLISHED');

  if (pathname === '/api/v1/content-types') {
    return {
      ok: true,
      status: 200,
      durationMs: Math.round(performance.now() - startTime),
      data: { contentTypes: CONTENT_TYPES },
      source,
    };
  }

  const slugMatch = /^\/api\/v1\/content\/([^/]+)\/slug\/([^/]+)$/.exec(pathname);
  if (slugMatch) {
    const rawType = decodeURIComponent(slugMatch[1]);
    const rawSlug = decodeURIComponent(slugMatch[2]);

    if (!isContentTypeKey(rawType)) {
      return {
        ok: false,
        status: 400,
        durationMs: Math.round(performance.now() - startTime),
        data: {
          error: `Unknown content type '${rawType}'. Valid types: news, career, docs, kb.`,
        },
        source,
      };
    }

    if (!SLUG_REGEX.test(rawSlug)) {
      return {
        ok: false,
        status: 404,
        durationMs: Math.round(performance.now() - startTime),
        data: { error: 'Published content not found.', type: rawType, slug: rawSlug },
        source,
      };
    }

    const match = published.find((item) => item.type === rawType && item.slug === rawSlug);
    if (!match) {
      return {
        ok: false,
        status: 404,
        durationMs: Math.round(performance.now() - startTime),
        data: { error: 'Published content not found.', type: rawType, slug: rawSlug },
        source,
      };
    }

    return {
      ok: true,
      status: 200,
      durationMs: Math.round(performance.now() - startTime),
      data: {
        id: match.id,
        type: match.type,
        title: match.title,
        slug: match.slug,
        excerpt: match.excerpt,
        body: match.body,
        fields: match.fields,
        authorName: match.authorName,
        publishedAt: match.publishedAt,
        updatedAt: match.updatedAt,
      },
      source,
    };
  }

  const listMatch = /^\/api\/v1\/content\/([^/]+)$/.exec(pathname);
  if (listMatch) {
    const rawType = decodeURIComponent(listMatch[1]);
    if (!isContentTypeKey(rawType)) {
      return {
        ok: false,
        status: 400,
        durationMs: Math.round(performance.now() - startTime),
        data: {
          error: `Unknown content type '${rawType}'. Valid types: news, career, docs, kb.`,
        },
        source,
      };
    }

    const sizeParam = Number(url.searchParams.get('size') ?? 20);
    const pageParam = Number(url.searchParams.get('page') ?? 0);
    const size = Number.isFinite(sizeParam) ? Math.min(Math.max(Math.trunc(sizeParam), 1), 50) : 20;
    const page = Number.isFinite(pageParam) ? Math.max(Math.trunc(pageParam), 0) : 0;
    const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
    const sort = url.searchParams.get('sort') ?? '';

    let filtered = published.filter((item) => item.type === rawType);
    if (search) {
      filtered = filtered.filter(
        (item) =>
          item.title.toLowerCase().includes(search) ||
          item.excerpt.toLowerCase().includes(search) ||
          item.slug.toLowerCase().includes(search),
      );
    }

    if (rawType === 'docs' && sort === 'order') {
      filtered.sort((a, b) => {
        const secA = String(a.fields.section ?? '');
        const secB = String(b.fields.section ?? '');
        if (secA !== secB) return secA.localeCompare(secB);
        const ordA = typeof a.fields.order === 'number' ? a.fields.order : 9999;
        const ordB = typeof b.fields.order === 'number' ? b.fields.order : 9999;
        return ordA - ordB;
      });
    } else {
      filtered.sort((a, b) => {
        const tA = Date.parse(a.publishedAt ?? a.updatedAt) || 0;
        const tB = Date.parse(b.publishedAt ?? b.updatedAt) || 0;
        return tB - tA;
      });
    }

    const total = filtered.length;
    const startIdx = page * size;
    const items = filtered.slice(startIdx, startIdx + size).map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt,
      fields: item.fields,
      authorName: item.authorName,
      publishedAt: item.publishedAt,
      updatedAt: item.updatedAt,
    }));

    return {
      ok: true,
      status: 200,
      durationMs: Math.round(performance.now() - startTime),
      data: { type: rawType, page, size, total, items },
      source,
    };
  }

  return {
    ok: false,
    status: 404,
    durationMs: Math.round(performance.now() - startTime),
    data: { error: 'Endpoint not found.' },
    source,
  };
}

export async function publicApiRequest<T = unknown>(
  targetPath: string,
  localPreviewPosts?: ContentItem[] | null,
): Promise<PublicApiResponse<T>> {
  const cleanPath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  const start = performance.now();

  if (localPreviewPosts) {
    return queryPostsArray(cleanPath, localPreviewPosts, 'local-preview', start) as PublicApiResponse<T>;
  }

  const useExpress = await hasExpressBackend();
  if (useExpress) {
    const resp = await fetch(cleanPath, { cache: 'no-store' });
    const durationMs = Math.round(performance.now() - start);
    const contentType = resp.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const data = (await resp.json()) as T;
      return {
        ok: resp.ok,
        status: resp.status,
        durationMs,
        data,
        source: 'express',
      };
    }
  }

  const published = await fetchPublishedPostsDirectly();
  return queryPostsArray(cleanPath, published, 'firestore-public', start) as PublicApiResponse<T>;
}
