import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import multer from 'multer';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  CONTENT_TYPES,
  isContentTypeKey,
  SLUG_REGEX,
  type ContentItem,
  type ContentTypeKey,
  type FieldValue,
  type TiptapDoc,
} from './src/shared/contentTypes.ts';

dotenv.config();

const PORT = process.env.NGINX_PORT ? 3000 : Number(process.env.PORT) || 3000;
const MEDIA_DIR = path.resolve(process.cwd(), process.env.MEDIA_STORAGE_DIR ?? './data/media');
const BOOTSTRAP_ADMIN_EMAIL = 'abhayk78554@gmail.com';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;

// Ensure local media storage directory exists
fsSync.mkdirSync(MEDIA_DIR, { recursive: true });

// --- Firestore REST API Decoder (read-only public PUBLISHED queries) ---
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

function decodePostDocument(docFields: Record<string, FirestoreValue>): ContentItem {
  const raw = decodeFirestoreValue({ mapValue: { fields: docFields } }) as Record<string, unknown>;
  return {
    id: String(raw.id ?? ''),
    type: String(raw.type ?? 'news') as ContentTypeKey,
    title: String(raw.title ?? ''),
    slug: String(raw.slug ?? ''),
    excerpt: String(raw.excerpt ?? ''),
    body: (raw.body as TiptapDoc) ?? { type: 'doc', content: [] },
    fields: (raw.fields as Record<string, FieldValue>) ?? {},
    status: String(raw.status ?? 'DRAFT') as ContentItem['status'],
    version: Number(raw.version ?? 1),
    authorUid: String(raw.authorUid ?? ''),
    authorName: String(raw.authorName ?? 'Editorial Team'),
    createdAt: String(raw.createdAt ?? ''),
    updatedAt: String(raw.updatedAt ?? ''),
    publishedAt: raw.publishedAt ? String(raw.publishedAt) : null,
    archivedAt: raw.archivedAt ? String(raw.archivedAt) : null,
  };
}

async function queryPublishedPostsFromFirestore(): Promise<ContentItem[]> {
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
    const errBody = await response.text();
    console.error('Firestore public REST query failed:', response.status, errBody);
    throw new Error('Failed to fetch published content');
  }

  const rows = (await response.json()) as Array<{
    document?: { fields?: Record<string, FirestoreValue> };
  }>;

  const items: ContentItem[] = [];
  for (const row of rows) {
    if (row.document?.fields) {
      const decoded = decodePostDocument(row.document.fields);
      // Defense-in-depth: public API strictly returns PUBLISHED items only
      if (decoded.status === 'PUBLISHED') {
        items.push(decoded);
      }
    }
  }
  return items;
}

// --- Verify Admin Firebase ID Token via Identity Toolkit ---
async function verifyAdminBearer(authHeader: string | undefined): Promise<{ uid: string; email: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || user.emailVerified !== true) return null;
    if (user.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) return null;
    return { uid: user.localId, email: user.email };
  } catch (err) {
    console.error('Token verification error:', err);
    return null;
  }
}

// --- Magic Byte Validation for Uploaded Images ---
function matchesImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/gif') {
    return buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer[0] === 0x52 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x46 &&
      buffer[8] === 0x57 &&
      buffer[9] === 0x45 &&
      buffer[10] === 0x42 &&
      buffer[11] === 0x50
    );
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (Object.prototype.hasOwnProperty.call(ALLOWED_MIMES, file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported image type. Allowed: JPEG, PNG, WebP, GIF.'));
    }
  },
});

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  // --- Health Readiness ---
  app.get('/health/readiness', (_req, res) => {
    res.json({
      status: 'UP',
      service: 'atomity-cms',
      timestamp: new Date().toISOString(),
    });
  });

  // --- Public Read-Only API (v1) ---
  app.get('/api/v1/content-types', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({
      contentTypes: CONTENT_TYPES,
    });
  });

  app.get('/api/v1/content/:type', async (req, res) => {
    const rawType = req.params.type;
    if (!isContentTypeKey(rawType)) {
      res.status(400).json({
        error: `Unknown content type '${rawType}'. Valid types: news, career, docs, kb.`,
      });
      return;
    }

    const sizeParam = Number(req.query.size ?? 20);
    const pageParam = Number(req.query.page ?? 0);
    const size = Number.isFinite(sizeParam) ? Math.min(Math.max(Math.trunc(sizeParam), 1), 50) : 20;
    const page = Number.isFinite(pageParam) ? Math.max(Math.trunc(pageParam), 0) : 0;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    try {
      const allPublished = await queryPublishedPostsFromFirestore();
      let filtered = allPublished.filter((item) => item.type === rawType);

      if (search) {
        filtered = filtered.filter(
          (item) =>
            item.title.toLowerCase().includes(search) ||
            item.excerpt.toLowerCase().includes(search) ||
            item.slug.toLowerCase().includes(search),
        );
      }

      // Sort newest publishedAt first (for docs, also honor optional order when sort=order)
      if (rawType === 'docs' && req.query.sort === 'order') {
        filtered.sort((a, b) => {
          const sectionA = String(a.fields.section ?? '');
          const sectionB = String(b.fields.section ?? '');
          if (sectionA !== sectionB) return sectionA.localeCompare(sectionB);
          const orderA = typeof a.fields.order === 'number' ? a.fields.order : 9999;
          const orderB = typeof b.fields.order === 'number' ? b.fields.order : 9999;
          return orderA - orderB;
        });
      } else {
        filtered.sort((a, b) => {
          const timeA = Date.parse(a.publishedAt ?? a.updatedAt) || 0;
          const timeB = Date.parse(b.publishedAt ?? b.updatedAt) || 0;
          return timeB - timeA;
        });
      }

      const total = filtered.length;
      const start = page * size;
      const items = filtered.slice(start, start + size).map((item) => ({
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

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        type: rawType,
        page,
        size,
        total,
        items,
      });
    } catch (error) {
      console.error('Public API list error:', error);
      res.status(500).json({ error: 'Unable to load published content right now.' });
    }
  });

  app.get('/api/v1/content/:type/slug/:slug', async (req, res) => {
    const rawType = req.params.type;
    const rawSlug = req.params.slug;

    if (!isContentTypeKey(rawType)) {
      res.status(400).json({
        error: `Unknown content type '${rawType}'. Valid types: news, career, docs, kb.`,
      });
      return;
    }

    if (!SLUG_REGEX.test(rawSlug)) {
      res.status(404).json({ error: 'Published content not found.' });
      return;
    }

    try {
      const allPublished = await queryPublishedPostsFromFirestore();
      const match = allPublished.find((item) => item.type === rawType && item.slug === rawSlug);

      if (!match) {
        res.status(404).json({
          error: 'Published content not found.',
          type: rawType,
          slug: rawSlug,
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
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
      });
    } catch (error) {
      console.error('Public API slug error:', error);
      res.status(500).json({ error: 'Unable to load published content right now.' });
    }
  });

  // --- Local Filesystem Media Endpoints (Admin Upload & Public Serving) ---
  app.post('/api/v1/media/upload', async (req, res) => {
    const admin = await verifyAdminBearer(req.headers.authorization);
    if (!admin) {
      res.status(401).json({ error: 'Unauthorized: Verified admin sign-in required.' });
      return;
    }

    upload.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const message = uploadErr instanceof Error ? uploadErr.message : 'File upload failed.';
        res.status(400).json({ error: message });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }

      const ext = ALLOWED_MIMES[file.mimetype];
      if (!ext || !matchesImageSignature(file.buffer, file.mimetype)) {
        res.status(400).json({ error: 'File contents do not match a valid image signature.' });
        return;
      }

      const filename = `${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(MEDIA_DIR, filename);

      if (!targetPath.startsWith(MEDIA_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid storage path.' });
        return;
      }

      try {
        await fs.writeFile(targetPath, file.buffer);
        res.status(201).json({
          filename,
          originalName: path.basename(file.originalname).slice(0, 180) || filename,
          url: `/media/${filename}`,
          mimeType: file.mimetype,
          sizeBytes: file.size,
        });
      } catch (err) {
        console.error('Media write error:', err);
        res.status(500).json({ error: 'Failed to store uploaded image.' });
      }
    });
  });

  app.delete('/api/v1/media/:filename', async (req, res) => {
    const admin = await verifyAdminBearer(req.headers.authorization);
    if (!admin) {
      res.status(401).json({ error: 'Unauthorized: Verified admin sign-in required.' });
      return;
    }

    const filename = req.params.filename;
    if (!SAFE_FILENAME_REGEX.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }

    const targetPath = path.resolve(MEDIA_DIR, filename);
    if (!targetPath.startsWith(MEDIA_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid storage path.' });
      return;
    }

    try {
      await fs.unlink(targetPath);
    } catch {
      // File may be a bundled sample asset or already deleted
    }
    res.status(204).end();
  });

  app.get('/media/:filename', async (req, res) => {
    const filename = req.params.filename;
    if (!SAFE_FILENAME_REGEX.test(filename)) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }

    const targetPath = path.resolve(MEDIA_DIR, filename);
    if (!targetPath.startsWith(MEDIA_DIR + path.sep)) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }

    try {
      await fs.access(targetPath);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(targetPath);
    } catch {
      res.status(404).json({ error: 'Media asset not found.' });
    }
  });

  // --- Frontend Serving (Vite Dev Middleware or Production Static Dist) ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atomity CMS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
