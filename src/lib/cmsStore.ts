import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import {
  createEmptyTiptapDoc,
  sanitizePostFields,
  slugify,
  validateForPublish,
  type ContentItem,
  type ContentTypeKey,
  type FieldValue,
  type MediaAsset,
  type TiptapDoc,
  type ValidationIssue,
} from '../shared/contentTypes';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from './firebase';
import { hasExpressBackend, publicApiRequest } from './publicApi';

export class VersionConflictError extends Error {
  public readonly serverVersion: number;
  public readonly serverPost: ContentItem;

  constructor(serverVersion: number, serverPost: ContentItem) {
    super(
      `Version conflict: this item was updated to v${serverVersion} by another session. Reload the latest version before saving to avoid overwriting changes.`,
    );
    this.name = 'VersionConflictError';
    this.serverVersion = serverVersion;
    this.serverPost = serverPost;
  }
}

export class PublishValidationError extends Error {
  public readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super('This item is missing required details before it can be published.');
    this.name = 'PublishValidationError';
    this.issues = issues;
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function toNullableIsoString(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  return toIsoString(val);
}

function mapDocToContentItem(data: Record<string, unknown>): ContentItem {
  return {
    id: String(data.id ?? ''),
    type: String(data.type ?? 'news') as ContentTypeKey,
    title: String(data.title ?? ''),
    slug: String(data.slug ?? ''),
    excerpt: String(data.excerpt ?? ''),
    body: (data.body as TiptapDoc) ?? createEmptyTiptapDoc(),
    fields: (data.fields as Record<string, FieldValue>) ?? {},
    status: String(data.status ?? 'DRAFT') as ContentItem['status'],
    version: Number(data.version ?? 1),
    authorUid: String(data.authorUid ?? ''),
    authorName: String(data.authorName ?? 'Editorial Admin'),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    publishedAt: toNullableIsoString(data.publishedAt),
    archivedAt: toNullableIsoString(data.archivedAt),
  };
}

function mapDocToMediaAsset(data: Record<string, unknown>): MediaAsset {
  return {
    id: String(data.id ?? ''),
    filename: String(data.filename ?? ''),
    originalName: String(data.originalName ?? ''),
    url: String(data.url ?? ''),
    mimeType: String(data.mimeType ?? 'image/jpeg') as MediaAsset['mimeType'],
    sizeBytes: Number(data.sizeBytes ?? 0),
    alt: String(data.alt ?? ''),
    caption: String(data.caption ?? ''),
    visibility: 'PUBLIC',
    uploadedByUid: String(data.uploadedByUid ?? ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function generateId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${random}`;
}

export function isUserAdmin(user: User | null): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export async function ensureAdminRecord(user: User): Promise<void> {
  if (!isUserAdmin(user)) return;
  const path = `admins/${user.uid}`;
  try {
    const ref = doc(db, 'admins', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email ?? ADMIN_EMAIL,
        displayName: (user.displayName ?? 'Editorial Admin').slice(0, 120),
        role: 'ADMIN',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listAllPosts(): Promise<ContentItem[]> {
  const path = 'posts';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    const items = snap.docs.map((d) => mapDocToContentItem(d.data()));
    items.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getPostById(postId: string): Promise<ContentItem | null> {
  const path = `posts/${postId}`;
  try {
    const snap = await getDoc(doc(db, 'posts', postId));
    if (!snap.exists()) return null;
    return mapDocToContentItem(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function isSlugAvailable(
  type: ContentTypeKey,
  slug: string,
  excludePostId?: string,
): Promise<boolean> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return true;
  const path = 'posts';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('slug', '==', cleanSlug), limit(20)),
    );
    return !snap.docs.some((d) => {
      const data = d.data();
      return data.type === type && d.id !== excludePostId;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface PostEditableInput {
  title: string;
  slug: string;
  excerpt: string;
  body: TiptapDoc;
  fields: Record<string, FieldValue>;
  authorName?: string;
}

export async function createDraftPost(params: {
  id?: string;
  type: ContentTypeKey;
  user: User;
  title?: string;
  slug?: string;
  excerpt?: string;
  body?: TiptapDoc;
  fields?: Record<string, unknown>;
}): Promise<ContentItem> {
  const id = params.id ?? generateId(params.type);
  const path = `posts/${id}`;
  const cleanSlug = params.slug ? slugify(params.slug) : '';
  const cleanFields = sanitizePostFields(params.type, params.fields ?? {});

  const payload = {
    id,
    type: params.type,
    title: (params.title ?? '').slice(0, 240),
    slug: cleanSlug.slice(0, 160),
    excerpt: (params.excerpt ?? '').slice(0, 600),
    body: params.body ?? createEmptyTiptapDoc(),
    fields: cleanFields,
    status: 'DRAFT' as const,
    version: 1,
    authorUid: params.user.uid,
    authorName: (params.user.displayName ?? 'Editorial Admin').slice(0, 120),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: null,
    archivedAt: null,
  };

  try {
    await setDoc(doc(db, 'posts', id), payload);
    const created = await getDoc(doc(db, 'posts', id));
    return mapDocToContentItem(created.data() ?? payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveDraftPost(
  postId: string,
  expectedVersion: number,
  type: ContentTypeKey,
  input: PostEditableInput,
): Promise<ContentItem> {
  const cleanSlug = input.slug.trim() ? slugify(input.slug) : '';
  if (cleanSlug) {
    const unique = await isSlugAvailable(type, cleanSlug, postId);
    if (!unique) {
      throw new PublishValidationError([
        {
          field: 'slug',
          label: 'Slug',
          message: `Another ${type} item already uses the slug "${cleanSlug}". Slugs must be unique within a content type.`,
        },
      ]);
    }
  }

  const path = `posts/${postId}`;
  const ref = doc(db, 'posts', postId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('This content item no longer exists.');
      }
      const current = mapDocToContentItem(snap.data());
      if (current.version !== expectedVersion) {
        throw new VersionConflictError(current.version, current);
      }
      tx.update(ref, {
        title: input.title.slice(0, 240),
        slug: cleanSlug.slice(0, 160),
        excerpt: input.excerpt.slice(0, 600),
        body: input.body,
        fields: sanitizePostFields(type, input.fields),
        authorName: (input.authorName ?? current.authorName).slice(0, 120),
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });
    });

    const updated = await getDoc(ref);
    return mapDocToContentItem(updated.data()!);
  } catch (error) {
    if (error instanceof VersionConflictError || error instanceof PublishValidationError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishPost(
  postId: string,
  expectedVersion: number,
  type: ContentTypeKey,
  input: PostEditableInput,
): Promise<ContentItem> {
  const cleanSlug = slugify(input.slug || input.title);
  const cleanFields = sanitizePostFields(type, input.fields);

  const issues = validateForPublish({
    type,
    title: input.title,
    slug: cleanSlug,
    body: input.body,
    fields: cleanFields,
  });

  if (cleanSlug) {
    const unique = await isSlugAvailable(type, cleanSlug, postId);
    if (!unique) {
      issues.push({
        field: 'slug',
        label: 'Slug',
        message: `Another ${type} item already uses the slug "${cleanSlug}". Choose a unique slug.`,
      });
    }
  }

  if (issues.length > 0) {
    throw new PublishValidationError(issues);
  }

  const path = `posts/${postId}`;
  const ref = doc(db, 'posts', postId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        throw new Error('This content item no longer exists.');
      }
      const current = mapDocToContentItem(snap.data());
      if (current.version !== expectedVersion) {
        throw new VersionConflictError(current.version, current);
      }

      if (current.status === 'PUBLISHED') {
        tx.update(ref, {
          title: input.title.trim().slice(0, 240),
          slug: cleanSlug.slice(0, 160),
          excerpt: input.excerpt.trim().slice(0, 600),
          body: input.body,
          fields: cleanFields,
          authorName: (input.authorName ?? current.authorName).slice(0, 120),
          version: current.version + 1,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.update(ref, {
          title: input.title.trim().slice(0, 240),
          slug: cleanSlug.slice(0, 160),
          excerpt: input.excerpt.trim().slice(0, 600),
          body: input.body,
          fields: cleanFields,
          authorName: (input.authorName ?? current.authorName).slice(0, 120),
          status: 'PUBLISHED',
          publishedAt: serverTimestamp(),
          version: current.version + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });

    const updated = await getDoc(ref);
    return mapDocToContentItem(updated.data()!);
  } catch (error) {
    if (error instanceof VersionConflictError || error instanceof PublishValidationError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function unpublishPost(postId: string, expectedVersion: number): Promise<ContentItem> {
  const path = `posts/${postId}`;
  const ref = doc(db, 'posts', postId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('This content item no longer exists.');
      const current = mapDocToContentItem(snap.data());
      if (current.version !== expectedVersion) {
        throw new VersionConflictError(current.version, current);
      }
      tx.update(ref, {
        status: 'DRAFT',
        publishedAt: null,
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });
    });
    const updated = await getDoc(ref);
    return mapDocToContentItem(updated.data()!);
  } catch (error) {
    if (error instanceof VersionConflictError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function archivePost(postId: string, expectedVersion: number): Promise<ContentItem> {
  const path = `posts/${postId}`;
  const ref = doc(db, 'posts', postId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('This content item no longer exists.');
      const current = mapDocToContentItem(snap.data());
      if (current.version !== expectedVersion) {
        throw new VersionConflictError(current.version, current);
      }
      tx.update(ref, {
        status: 'ARCHIVED',
        archivedAt: serverTimestamp(),
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });
    });
    const updated = await getDoc(ref);
    return mapDocToContentItem(updated.data()!);
  } catch (error) {
    if (error instanceof VersionConflictError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreArchivedPost(
  postId: string,
  expectedVersion: number,
): Promise<ContentItem> {
  const path = `posts/${postId}`;
  const ref = doc(db, 'posts', postId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('This content item no longer exists.');
      const current = mapDocToContentItem(snap.data());
      if (current.version !== expectedVersion) {
        throw new VersionConflictError(current.version, current);
      }
      tx.update(ref, {
        status: 'DRAFT',
        archivedAt: null,
        publishedAt: null,
        version: current.version + 1,
        updatedAt: serverTimestamp(),
      });
    });
    const updated = await getDoc(ref);
    return mapDocToContentItem(updated.data()!);
  } catch (error) {
    if (error instanceof VersionConflictError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePost(postId: string): Promise<void> {
  const path = `posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Media Library Operations ---
export async function listMediaAssets(): Promise<MediaAsset[]> {
  const path = 'media';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('visibility', '==', 'PUBLIC'), limit(100)),
    );
    const assets = snap.docs.map((d) => mapDocToMediaAsset(d.data()));
    assets.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return assets;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function uploadMediaAsset(
  file: File,
  alt: string,
  caption: string,
  user: User,
): Promise<MediaAsset> {
  const backendAvailable = await hasExpressBackend();
  if (!backendAvailable) {
    throw new Error(
      'Direct local-disk image upload requires the full-stack Node server. Open the development server URL or use the Media Library seed images.',
    );
  }
  const idToken = await user.getIdToken();
  const form = new FormData();
  form.append('file', file);

  const response = await fetch('/api/v1/media/upload', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
    body: form,
  });

  if (!response.ok) {
    const err = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? 'Failed to upload image file.');
  }

  const uploaded = (await response.json()) as {
    filename: string;
    originalName: string;
    url: string;
    mimeType: MediaAsset['mimeType'];
    sizeBytes: number;
  };

  const id = generateId('media');
  const path = `media/${id}`;
  const docPayload = {
    id,
    filename: uploaded.filename,
    originalName: uploaded.originalName.slice(0, 200),
    url: uploaded.url,
    mimeType: uploaded.mimeType,
    sizeBytes: uploaded.sizeBytes,
    alt: alt.trim().slice(0, 300),
    caption: caption.trim().slice(0, 400),
    visibility: 'PUBLIC' as const,
    uploadedByUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'media', id), docPayload);
    const snap = await getDoc(doc(db, 'media', id));
    return mapDocToMediaAsset(snap.data()!);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMediaMetadata(
  mediaId: string,
  updates: { alt: string; caption: string },
): Promise<void> {
  const path = `media/${mediaId}`;
  try {
    await updateDoc(doc(db, 'media', mediaId), {
      alt: updates.alt.trim().slice(0, 300),
      caption: updates.caption.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMediaAsset(asset: MediaAsset, user: User): Promise<void> {
  if (asset.url.startsWith('/media/')) {
    const idToken = await user.getIdToken();
    await fetch(`/api/v1/media/${encodeURIComponent(asset.filename)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  }
  const path = `media/${asset.id}`;
  try {
    await deleteDoc(doc(db, 'media', asset.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- End-to-End Demo Seed & Verification Flow (mirrors make demo / seed.mjs) ---
export interface DemoStepResult {
  id: string;
  label: string;
  detail: string;
  status: 'passed' | 'running' | 'failed';
  httpStatus?: number;
}

const SAMPLE_MEDIA_SEEDS = [
  {
    id: 'media-studio-campus',
    filename: 'media_architecture_campus_1797338112084.jpg',
    originalName: 'atomity-engineering-studio.jpg',
    url: '/src/assets/images/media_architecture_campus_1797338112084.jpg',
    mimeType: 'image/jpeg' as const,
    sizeBytes: 318420,
    alt: 'Minimalist Scandinavian software engineering studio with oak desks and daylight windows',
    caption: 'Atomity engineering workspace in Stockholm',
  },
  {
    id: 'media-engineering-team',
    filename: 'media_engineering_team_1797338111930.jpg',
    originalName: 'systems-architecture-review.jpg',
    url: '/src/assets/images/media_engineering_team_1797338111930.jpg',
    mimeType: 'image/jpeg' as const,
    sizeBytes: 274110,
    alt: 'Two software engineers reviewing distributed systems architecture diagrams at a sunlit desk',
    caption: 'Weekly API design review with the platform team',
  },
  {
    id: 'media-datacenter-hardware',
    filename: 'media_datacenter_hardware_1797338112541.jpg',
    originalName: 'modular-server-rack.jpg',
    url: '/src/assets/images/media_datacenter_hardware_1797338112541.jpg',
    mimeType: 'image/jpeg' as const,
    sizeBytes: 295840,
    alt: 'Anodized aluminum server rack modules and structured cabling in clean data center',
    caption: 'Dedicated read-replica topology for high-throughput public content APIs',
  },
  {
    id: 'media-diagnostics-desk',
    filename: 'media_diagnostics_desk_1797338112359.jpg',
    originalName: 'api-diagnostics-notebook.jpg',
    url: '/src/assets/images/media_diagnostics_desk_1797338112359.jpg',
    mimeType: 'image/jpeg' as const,
    sizeBytes: 241920,
    alt: 'Clean developer workstation with mechanical keyboard and API endpoint notes in a grid notebook',
    caption: 'Local endpoint troubleshooting checklist',
  },
];

export async function runDemoSeedFlow(
  user: User,
  onProgress: (steps: DemoStepResult[]) => void,
): Promise<DemoStepResult[]> {
  const steps: DemoStepResult[] = [];
  const pushStep = (step: DemoStepResult) => {
    const idx = steps.findIndex((s) => s.id === step.id);
    if (idx >= 0) steps[idx] = step;
    else steps.push(step);
    onProgress([...steps]);
  };

  // Step 1: Seed 4 editorial media assets idempotently
  pushStep({
    id: 'media',
    label: 'Seed media library assets',
    detail: 'Registering 4 studio photographs in /media for rich-text insertion.',
    status: 'running',
  });
  for (const item of SAMPLE_MEDIA_SEEDS) {
    const ref = doc(db, 'media', item.id);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...item,
        visibility: 'PUBLIC',
        uploadedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }
  pushStep({
    id: 'media',
    label: 'Seed media library assets',
    detail: '4 editorial images available in the media library.',
    status: 'passed',
  });

  // Step 2: Create a temporary draft and prove it returns 404 on the public API
  const probeId = 'demo-probe-draft';
  const probeSlug = 'unlisted-draft-verification';
  pushStep({
    id: 'draft-hidden',
    label: 'Prove drafts are hidden from public API',
    detail: `Creating draft "${probeSlug}" and requesting GET /api/v1/content/news/slug/${probeSlug}.`,
    status: 'running',
  });
  const existingProbe = await getDoc(doc(db, 'posts', probeId));
  if (existingProbe.exists()) {
    await deleteDoc(doc(db, 'posts', probeId));
  }
  await createDraftPost({
    id: probeId,
    type: 'news',
    user,
    title: 'Unlisted Draft Verification',
    slug: probeSlug,
    excerpt: 'This draft verifies that unpublished content never leaks to the public read API.',
    body: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Draft content remains private until explicitly published.' }],
        },
      ],
    },
  });

  const draftResp = await publicApiRequest(`/api/v1/content/news/slug/${probeSlug}`);
  if (draftResp.status !== 404) {
    pushStep({
      id: 'draft-hidden',
      label: 'Prove drafts are hidden from public API',
      detail: `Expected HTTP 404 for draft, received HTTP ${draftResp.status}.`,
      status: 'failed',
      httpStatus: draftResp.status,
    });
    return steps;
  }
  await deleteDoc(doc(db, 'posts', probeId));
  pushStep({
    id: 'draft-hidden',
    label: 'Prove drafts are hidden from public API',
    detail: `GET /api/v1/content/news/slug/${probeSlug} returned HTTP 404 as required.`,
    status: 'passed',
    httpStatus: 404,
  });

  // Step 3: Prove an incomplete career opening is refused by publish validation
  pushStep({
    id: 'career-validation',
    label: 'Verify incomplete career is refused on publish',
    detail: 'Validating a career draft missing department, location, employmentType, and applyUrl.',
    status: 'running',
  });
  const missingIssues = validateForPublish({
    type: 'career',
    title: 'Incomplete Role Opening',
    slug: 'incomplete-role-opening',
    body: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Role summary text.' }] }],
    },
    fields: { department: '', location: '', employmentType: '', applyUrl: '' },
  });
  if (missingIssues.length < 4) {
    pushStep({
      id: 'career-validation',
      label: 'Verify incomplete career is refused on publish',
      detail: 'Validation did not flag all 4 required career fields.',
      status: 'failed',
    });
    return steps;
  }
  pushStep({
    id: 'career-validation',
    label: 'Verify incomplete career is refused on publish',
    detail: `Refused with ${missingIssues.length} explicit field messages: ${missingIssues.map((i) => i.label).join(', ')}.`,
    status: 'passed',
  });

  // Step 4: Create & publish one representative item of each of the 4 content types
  pushStep({
    id: 'publish-all',
    label: 'Publish all four content types',
    detail: 'Creating and publishing News, Career, Documentation, and Knowledge Base entries.',
    status: 'running',
  });

  const demoEntries: Array<{
    id: string;
    type: ContentTypeKey;
    title: string;
    slug: string;
    excerpt: string;
    fields: Record<string, FieldValue>;
    body: TiptapDoc;
  }> = [
    {
      id: 'demo-news-launch',
      type: 'news',
      title: 'Introducing Atomity CMS for product-adjacent content',
      slug: 'introducing-atomity-cms',
      excerpt:
        'One headless editorial model for announcements, open roles, technical guides, and troubleshooting playbooks — consumed through a clean read-only JSON API.',
      fields: {},
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Product teams maintain four distinct editorial streams alongside the core application: release announcements, career openings, onboarding guides, and knowledge-base troubleshooting notes. Atomity CMS unifies all four behind one disciplined content lifecycle.',
              },
            ],
          },
          {
            type: 'image',
            attrs: {
              src: '/src/assets/images/media_architecture_campus_1797338112084.jpg',
              alt: 'Minimalist Scandinavian software engineering studio with oak desks and daylight windows',
            },
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Decoupled by design' }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Clicking Publish updates the record status in the database without triggering deploys, webhooks, or fragile cache invalidations. Downstream websites pull Tiptap ProseMirror JSON whenever they want and render it in their own design system.',
              },
            ],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Guided fields and explicit publish validation for every content type.' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Optimistic version locking prevents silent overwrites across browser tabs.' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Unpublishing or archiving immediately returns HTTP 404 on the public API.' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      id: 'demo-career-platform-eng',
      type: 'career',
      title: 'Senior Backend Systems Engineer',
      slug: 'senior-backend-systems-engineer',
      excerpt:
        'Design resilient read-only content APIs, strict schema migrations, and clean contributor tooling for open-source infrastructure.',
      fields: {
        department: 'Platform Engineering',
        location: 'Stockholm, Sweden',
        employmentType: 'full-time',
        applyUrl: 'https://careers.atomity.example/apply/senior-backend-systems-engineer',
        closingDate: '2027-02-28',
        remote: true,
      },
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'We are looking for a systems-minded backend engineer to strengthen Atomity’s open-source API surface, query performance, and schema governance.',
              },
            ],
          },
          {
            type: 'image',
            attrs: {
              src: '/src/assets/images/media_engineering_team_1797338111930.jpg',
              alt: 'Two software engineers reviewing distributed systems architecture diagrams at a sunlit desk',
            },
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'What you will work on' }],
          },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Evolve the shared content-type registry and server-side validation pipeline.' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Maintain fast, predictable pagination and filtering across public read endpoints.' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Review contributor pull requests and write clear architectural documentation.' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    {
      id: 'demo-docs-public-api',
      type: 'docs',
      title: 'Consuming the Public Read-Only Content API',
      slug: 'consuming-public-content-api',
      excerpt:
        'Fetch published items by type or slug, inspect type descriptors, and safely render Tiptap ProseMirror JSON on any consumer website.',
      fields: {
        section: 'Getting Started',
        order: 1,
      },
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Atomity CMS exposes three read-only endpoints under /api/v1. Draft and archived items are strictly filtered out at both the API and database security-rule layers.',
              },
            ],
          },
          {
            type: 'image',
            attrs: {
              src: '/src/assets/images/media_datacenter_hardware_1797338112541.jpg',
              alt: 'Anodized aluminum server rack modules and structured cabling in clean data center',
            },
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Core endpoints' }],
          },
          {
            type: 'codeBlock',
            attrs: { language: 'bash' },
            content: [
              {
                type: 'text',
                text: 'curl -s /api/v1/content-types\ncurl -s "/api/v1/content/career?size=10"\ncurl -s /api/v1/content/news/slug/introducing-atomity-cms',
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Each single-item response includes a structured ProseMirror JSON document in the body property. Walk the node tree in your framework to render headings, lists, links, code blocks, and images without raw HTML injection.',
              },
            ],
          },
        ],
      },
    },
    {
      id: 'demo-kb-404-draft',
      type: 'kb',
      title: 'Published slug returns HTTP 404 on the public API',
      slug: 'slug-returns-404-public-api',
      excerpt:
        'Step-by-step diagnostic checklist when a newly edited post returns 404 Not Found from /api/v1/content/{type}/slug/{slug}.',
      fields: {
        symptom: 'GET /api/v1/content/{type}/slug/{slug} returns HTTP 404 Not Found',
        product: 'Public Content API',
        affectedVersions: '1.0.x – 1.2.x',
      },
      body: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'The public API only ever exposes items whose status is PUBLISHED. If a consumer receives HTTP 404 for an existing record, verify its lifecycle state and content-type prefix.',
              },
            ],
          },
          {
            type: 'image',
            attrs: {
              src: '/src/assets/images/media_diagnostics_desk_1797338112359.jpg',
              alt: 'Clean developer workstation with mechanical keyboard and API endpoint notes in a grid notebook',
            },
          },
          {
            type: 'heading',
            attrs: { level: 2 },
            content: [{ type: 'text', text: 'Resolution steps' }],
          },
          {
            type: 'orderedList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Confirm the item status in Admin UI is Published (not Draft or Archived).' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Check that the URL path matches the item content type (news, career, docs, or kb).' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Verify the exact lowercase kebab-case slug in the editor details bar.' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  ];

  for (const entry of demoEntries) {
    const existing = await getPostById(entry.id);
    if (!existing) {
      const draft = await createDraftPost({
        id: entry.id,
        type: entry.type,
        user,
        title: entry.title,
        slug: entry.slug,
        excerpt: entry.excerpt,
        body: entry.body,
        fields: entry.fields,
      });
      await publishPost(draft.id, draft.version, draft.type, {
        title: entry.title,
        slug: entry.slug,
        excerpt: entry.excerpt,
        body: entry.body,
        fields: entry.fields,
      });
    } else if (existing.status === 'DRAFT') {
      await publishPost(existing.id, existing.version, existing.type, {
        title: entry.title,
        slug: entry.slug,
        excerpt: entry.excerpt,
        body: entry.body,
        fields: entry.fields,
      });
    }
  }

  pushStep({
    id: 'publish-all',
    label: 'Publish all four content types',
    detail: 'All 4 entries (news, career, docs, kb) are live with status PUBLISHED.',
    status: 'passed',
  });

  // Step 5: Read them back through the real Public Read-Only API
  pushStep({
    id: 'verify-public-api',
    label: 'Read published content via Public API',
    detail: 'Querying /api/v1/content-types, /api/v1/content/career?size=10, and /api/v1/content/news/slug/introducing-atomity-cms.',
    status: 'running',
  });

  const [typesRes, careerRes, newsSlugRes] = await Promise.all([
    publicApiRequest('/api/v1/content-types'),
    publicApiRequest<{ total?: number }>('/api/v1/content/career?size=10'),
    publicApiRequest<{ title?: string }>('/api/v1/content/news/slug/introducing-atomity-cms'),
  ]);

  if (!typesRes.ok || !careerRes.ok || !newsSlugRes.ok) {
    pushStep({
      id: 'verify-public-api',
      label: 'Read published content via Public API',
      detail: `Public API verification returned status codes: ${typesRes.status}, ${careerRes.status}, ${newsSlugRes.status}.`,
      status: 'failed',
      httpStatus: newsSlugRes.status,
    });
    return steps;
  }

  const careerJson = careerRes.data;
  const newsJson = newsSlugRes.data;

  pushStep({
    id: 'verify-public-api',
    label: 'Read published content via Public API',
    detail: `HTTP 200 OK across all 3 endpoints — ${careerJson.total ?? 0} published career(s), fetched "${newsJson.title ?? ''}".`,
    status: 'passed',
    httpStatus: 200,
  });

  return steps;
}
