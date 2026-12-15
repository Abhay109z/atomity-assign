# Atomity CMS — Security Specification (Phase 0)

## 1. Data Invariants

1. **Public Read Boundary (Draft & Archive Protection)**: Unauthenticated and non-admin callers may ONLY read `/posts/{postId}` documents where `status == 'PUBLISHED'`. Drafts (`DRAFT`) and archived items (`ARCHIVED`) are invisible to public `get` and `list` queries.
2. **Single-Admin Write Authority**: Only a verified administrator (`request.auth.token.email_verified == true` matching the bootstrapped admin or registered in `/admins/{uid}`) may create, update, publish, unpublish, archive, or delete `/posts` and `/media`.
3. **Strict Lifecycle & Optimistic Concurrency**:
   - New posts must start with `status == 'DRAFT'`, `version == 1`, `publishedAt == null`, `archivedAt == null`, `createdAt == request.time`, and `updatedAt == request.time`.
   - Every update must increment `version` by exactly `+1`, preserve immutable fields (`id`, `type`, `authorUid`, `createdAt`), and set `updatedAt == request.time`.
   - Publishing requires a non-empty `title`, a valid kebab-case `slug`, and `publishedAt == request.time`.
   - Archiving requires `archivedAt == request.time`; restoring from `ARCHIVED` is restricted to admin and resets `status` to `DRAFT` with `archivedAt == null`.
4. **PII Isolation**: Public `/posts` documents never store user email addresses; administrator emails reside exclusively in `/admins/{adminId}` with owner/admin-only read access.
5. **Path & Payload Hygiene**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every string enforces explicit `.size()` bounds, no shadow/unknown keys are allowed on create or update (`hasOnly`), and media uploads restrict MIME types to safe image formats (`image/jpeg`, `image/png`, `image/webp`, `image/gif`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Draft Read**: Anonymous client attempts `get(/posts/draft-1)` where `status == 'DRAFT'` -> `PERMISSION_DENIED`.
2. **Unauthenticated Blanket List**: Anonymous client queries `collection('posts')` without `where('status', '==', 'PUBLISHED')` -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: Authenticated user with matching email but `email_verified: false` attempts to create a post -> `PERMISSION_DENIED`.
4. **Non-Admin Post Creation**: Standard signed-in user attempts to create `/posts/p1` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Create**: Admin creates a post with extra ghost field `isFeatured: true` -> `PERMISSION_DENIED`.
6. **Direct Publish Bypass on Create**: Admin tries to create a post directly with `status: 'PUBLISHED'` instead of starting as `DRAFT` -> `PERMISSION_DENIED`.
7. **Publish Without Title or Slug**: Admin updates a draft to `status: 'PUBLISHED'` with `title: ""` or `slug: ""` -> `PERMISSION_DENIED`.
8. **Version Skipping / Replay Attack**: Admin updates a post with `version: existing.version` (stale write) or `version: existing.version + 5` -> `PERMISSION_DENIED`.
9. **Immutable Field Mutation**: Admin attempts to mutate `type` (`'news'` -> `'career'`) or `createdAt` during an update -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Admin submits `updatedAt` with a backdated client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
11. **Path ID Poisoning**: Admin attempts to create `/posts/../../evil$id` or a 200-char document ID -> `PERMISSION_DENIED`.
12. **PII Admin Registry Scraping & Self-Promotion**: Non-admin attempts to read `/admins/otherUid` or create `/admins/myUid` with `role: 'ADMIN'` -> `PERMISSION_DENIED`.
