import type { ContentItem, MediaAsset } from './contentTypes';

const BASE_DATE = '2026-12-10T09:30:00.000Z';

export const STARTER_MEDIA_ASSETS: MediaAsset[] = [
  {
    id: 'media-studio-campus',
    filename: 'media_architecture_campus_1797338112084.jpg',
    originalName: 'atomity-engineering-studio.jpg',
    url: '/src/assets/images/media_architecture_campus_1797338112084.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 318420,
    alt: 'Minimalist Scandinavian software engineering studio with oak desks and daylight windows',
    caption: 'Atomity engineering workspace in Stockholm',
    visibility: 'PUBLIC',
    uploadedByUid: 'starter',
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
  },
  {
    id: 'media-engineering-team',
    filename: 'media_engineering_team_1797338111930.jpg',
    originalName: 'systems-architecture-review.jpg',
    url: '/src/assets/images/media_engineering_team_1797338111930.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 274110,
    alt: 'Two software engineers reviewing distributed systems architecture diagrams at a sunlit desk',
    caption: 'Weekly API design review with the platform team',
    visibility: 'PUBLIC',
    uploadedByUid: 'starter',
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
  },
  {
    id: 'media-datacenter-hardware',
    filename: 'media_datacenter_hardware_1797338112541.jpg',
    originalName: 'modular-server-rack.jpg',
    url: '/src/assets/images/media_datacenter_hardware_1797338112541.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 295840,
    alt: 'Anodized aluminum server rack modules and structured cabling in clean data center',
    caption: 'Dedicated read-replica topology for high-throughput public content APIs',
    visibility: 'PUBLIC',
    uploadedByUid: 'starter',
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
  },
  {
    id: 'media-diagnostics-desk',
    filename: 'media_diagnostics_desk_1797338112359.jpg',
    originalName: 'api-diagnostics-notebook.jpg',
    url: '/src/assets/images/media_diagnostics_desk_1797338112359.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 241920,
    alt: 'Clean developer workstation with mechanical keyboard and API endpoint notes in a grid notebook',
    caption: 'Local endpoint troubleshooting checklist',
    visibility: 'PUBLIC',
    uploadedByUid: 'starter',
    createdAt: BASE_DATE,
    updatedAt: BASE_DATE,
  },
];

export const STARTER_POSTS: ContentItem[] = [
  {
    id: 'demo-news-launch',
    type: 'news',
    title: 'Introducing Atomity CMS for product-adjacent content',
    slug: 'introducing-atomity-cms',
    excerpt:
      'One headless editorial model for announcements, open roles, technical guides, and troubleshooting playbooks — consumed through a clean read-only JSON API.',
    fields: {},
    status: 'PUBLISHED',
    version: 2,
    authorUid: 'starter',
    authorName: 'Editorial Team',
    createdAt: '2026-12-10T09:30:00.000Z',
    updatedAt: '2026-12-14T11:15:00.000Z',
    publishedAt: '2026-12-14T11:15:00.000Z',
    archivedAt: null,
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
      'Design resilient read-only content APIs, strict schema validation, and clean contributor tooling for open-source infrastructure.',
    fields: {
      department: 'Platform Engineering',
      location: 'Stockholm, Sweden',
      employmentType: 'full-time',
      applyUrl: 'https://careers.atomity.example/apply/senior-backend-systems-engineer',
      closingDate: '2027-02-28',
      remote: true,
    },
    status: 'PUBLISHED',
    version: 2,
    authorUid: 'starter',
    authorName: 'Platform Hiring',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-14T10:40:00.000Z',
    publishedAt: '2026-12-14T10:40:00.000Z',
    archivedAt: null,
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
    status: 'PUBLISHED',
    version: 2,
    authorUid: 'starter',
    authorName: 'Developer Docs',
    createdAt: '2026-12-12T08:15:00.000Z',
    updatedAt: '2026-12-14T09:20:00.000Z',
    publishedAt: '2026-12-14T09:20:00.000Z',
    archivedAt: null,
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
    status: 'PUBLISHED',
    version: 2,
    authorUid: 'starter',
    authorName: 'Support Engineering',
    createdAt: '2026-12-13T14:20:00.000Z',
    updatedAt: '2026-12-14T08:50:00.000Z',
    publishedAt: '2026-12-14T08:50:00.000Z',
    archivedAt: null,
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
  {
    id: 'demo-career-draft-incomplete',
    type: 'career',
    title: 'Frontend Documentation Intern (Summer)',
    slug: 'frontend-documentation-intern',
    excerpt:
      'Draft opening demonstrating guided publish validation — click Publish to see missing required fields explained clearly.',
    fields: {
      department: 'Developer Experience',
      location: '',
      employmentType: 'intern',
      applyUrl: '',
      closingDate: '',
      remote: true,
    },
    status: 'DRAFT',
    version: 1,
    authorUid: 'starter',
    authorName: 'Editorial Team',
    createdAt: '2026-12-14T15:00:00.000Z',
    updatedAt: '2026-12-14T15:00:00.000Z',
    publishedAt: null,
    archivedAt: null,
    body: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'This draft is intentionally missing its Location and Application URL fields. Try clicking Publish to verify how Atomity CMS explains every missing requirement instead of failing silently.',
            },
          ],
        },
      ],
    },
  },
];
