/**
 * Atomity CMS — Firestore Security Rules Verification Specification
 * Covers all 12 adversarial ("Dirty Dozen") scenarios from security_spec.md.
 * Run against the Firebase Emulator Suite when testing locally.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  actor: 'anonymous' | 'nonAdmin' | 'unverifiedAdmin' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const dirtyDozenPayloads: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Draft Read',
    actor: 'anonymous',
    operation: 'get',
    path: '/posts/draft-news-1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unauthenticated Blanket List without status filter',
    actor: 'anonymous',
    operation: 'list',
    path: '/posts',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof',
    actor: 'unverifiedAdmin',
    operation: 'create',
    path: '/posts/spoof-1',
    payload: { id: 'spoof-1', type: 'news', status: 'DRAFT' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Non-Admin Post Creation',
    actor: 'nonAdmin',
    operation: 'create',
    path: '/posts/non-admin-1',
    payload: { id: 'non-admin-1', type: 'news', status: 'DRAFT' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Create',
    actor: 'admin',
    operation: 'create',
    path: '/posts/shadow-1',
    payload: {
      id: 'shadow-1',
      type: 'news',
      title: 'Hello',
      slug: 'hello',
      excerpt: '',
      body: { type: 'doc', content: [] },
      fields: {},
      status: 'DRAFT',
      version: 1,
      authorUid: 'admin-uid',
      authorName: 'Editorial Admin',
      isVerified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Direct Publish Bypass on Create',
    actor: 'admin',
    operation: 'create',
    path: '/posts/direct-pub-1',
    payload: {
      id: 'direct-pub-1',
      type: 'news',
      title: 'Bypass',
      slug: 'bypass',
      excerpt: '',
      body: { type: 'doc', content: [] },
      fields: {},
      status: 'PUBLISHED',
      version: 1,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Publish Without Title or Slug',
    actor: 'admin',
    operation: 'update',
    path: '/posts/draft-news-1',
    payload: { status: 'PUBLISHED', title: '', slug: '', version: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Version Replay / Stale Write',
    actor: 'admin',
    operation: 'update',
    path: '/posts/draft-news-1',
    payload: { title: 'Stale overwrite', version: 1 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Content Type Mutation',
    actor: 'admin',
    operation: 'update',
    path: '/posts/draft-news-1',
    payload: { type: 'career', version: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    actor: 'admin',
    operation: 'update',
    path: '/posts/draft-news-1',
    payload: { title: 'Backdated', updatedAt: '2020-01-01T00:00:00Z', version: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Path ID Poisoning',
    actor: 'admin',
    operation: 'create',
    path: '/posts/invalid$id..traversal',
    payload: { id: 'invalid$id..traversal', type: 'news', status: 'DRAFT' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Admin Registry Scraping & Self-Promotion',
    actor: 'nonAdmin',
    operation: 'create',
    path: '/admins/attacker-uid',
    payload: { uid: 'attacker-uid', email: 'attacker@example.com', role: 'ADMIN' },
    expected: 'PERMISSION_DENIED',
  },
];
