export type ContentTypeKey = 'news' | 'career' | 'docs' | 'kb';

export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type FieldKind = 'text' | 'url' | 'date' | 'number' | 'boolean' | 'select';

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDefinition {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: FieldOption[];
  maxLength?: number;
}

export interface ContentTypeDefinition {
  key: ContentTypeKey;
  label: string;
  singularLabel: string;
  purpose: string;
  destinationHint: string;
  publicRoutePrefix: string;
  fields: FieldDefinition[];
}

export interface TiptapMark {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
}

export interface TiptapNode {
  type: string;
  attrs?: Record<string, string | number | boolean | null>;
  content?: TiptapNode[];
  marks?: TiptapMark[];
  text?: string;
}

export interface TiptapDoc {
  type: 'doc';
  content?: TiptapNode[];
}

export type FieldValue = string | number | boolean | null;

export interface ContentItem {
  id: string;
  type: ContentTypeKey;
  title: string;
  slug: string;
  excerpt: string;
  body: TiptapDoc;
  fields: Record<string, FieldValue>;
  status: ContentStatus;
  version: number;
  authorUid: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  archivedAt: string | null;
}

export interface MediaAsset {
  id: string;
  filename: string;
  originalName: string;
  url: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  sizeBytes: number;
  alt: string;
  caption: string;
  visibility: 'PUBLIC';
  uploadedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ValidationIssue {
  field: string;
  label: string;
  message: string;
}

export const CONTENT_TYPES: ContentTypeDefinition[] = [
  {
    key: 'news',
    label: 'News',
    singularLabel: 'News post',
    purpose: 'Announcements, product milestones, and release updates',
    destinationHint: 'Product Newsroom (/news)',
    publicRoutePrefix: '/api/v1/content/news',
    fields: [],
  },
  {
    key: 'career',
    label: 'Careers',
    singularLabel: 'Career opening',
    purpose: 'Job openings, engineering roles, and internships',
    destinationHint: 'Careers Portal (/careers)',
    publicRoutePrefix: '/api/v1/content/career',
    fields: [
      {
        name: 'department',
        label: 'Department',
        kind: 'text',
        required: true,
        placeholder: 'Platform Engineering',
        helpText: 'Team or organizational group for this opening.',
        maxLength: 100,
      },
      {
        name: 'location',
        label: 'Location',
        kind: 'text',
        required: true,
        placeholder: 'Stockholm, SE / Remote EU',
        helpText: 'Primary office city or regional timezone.',
        maxLength: 120,
      },
      {
        name: 'employmentType',
        label: 'Employment type',
        kind: 'select',
        required: true,
        options: [
          { value: 'full-time', label: 'Full-time' },
          { value: 'part-time', label: 'Part-time' },
          { value: 'intern', label: 'Intern' },
          { value: 'contract', label: 'Contract' },
        ],
        helpText: 'Contract classification shown on the careers page.',
      },
      {
        name: 'applyUrl',
        label: 'Application URL',
        kind: 'url',
        required: true,
        placeholder: 'https://careers.atomity.example/apply/backend-engineer',
        helpText: 'External ATS or application link (https://).',
        maxLength: 400,
      },
      {
        name: 'closingDate',
        label: 'Closing date',
        kind: 'date',
        required: false,
        helpText: 'Optional application deadline.',
      },
      {
        name: 'remote',
        label: 'Remote eligible',
        kind: 'boolean',
        required: false,
        helpText: 'Indicate whether remote work is supported for this role.',
      },
    ],
  },
  {
    key: 'docs',
    label: 'Documentation',
    singularLabel: 'Doc guide',
    purpose: 'Guides, API references, and onboarding documentation',
    destinationHint: 'Documentation Hub (/docs)',
    publicRoutePrefix: '/api/v1/content/docs',
    fields: [
      {
        name: 'section',
        label: 'Section',
        kind: 'text',
        required: true,
        placeholder: 'Getting Started',
        helpText: 'Navigation group in the documentation sidebar.',
        maxLength: 100,
      },
      {
        name: 'order',
        label: 'Sort order',
        kind: 'number',
        required: false,
        placeholder: '10',
        helpText: 'Optional numeric rank within the section (lower appears first).',
      },
    ],
  },
  {
    key: 'kb',
    label: 'Knowledge Base',
    singularLabel: 'KB article',
    purpose: 'Troubleshooting playbooks and operational knowledge-base articles',
    destinationHint: 'Help Center (/kb)',
    publicRoutePrefix: '/api/v1/content/kb',
    fields: [
      {
        name: 'symptom',
        label: 'Symptom',
        kind: 'text',
        required: true,
        placeholder: 'HTTP 404 returned for newly created post',
        helpText: 'Observable error message or behavior users search for.',
        maxLength: 200,
      },
      {
        name: 'product',
        label: 'Product area',
        kind: 'text',
        required: true,
        placeholder: 'Public Content API',
        helpText: 'Subsystem or product component affected.',
        maxLength: 100,
      },
      {
        name: 'affectedVersions',
        label: 'Affected versions',
        kind: 'text',
        required: false,
        placeholder: '1.0.x – 1.4.2',
        helpText: 'Optional version range where this issue applies.',
        maxLength: 100,
      },
    ],
  },
];

export const CONTENT_TYPES_BY_KEY: Record<ContentTypeKey, ContentTypeDefinition> = {
  news: CONTENT_TYPES[0],
  career: CONTENT_TYPES[1],
  docs: CONTENT_TYPES[2],
  kb: CONTENT_TYPES[3],
};

export function isContentTypeKey(value: string): value is ContentTypeKey {
  return value === 'news' || value === 'career' || value === 'docs' || value === 'kb';
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 140);
}

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractPlainTextFromTiptap(node: TiptapNode | TiptapDoc | null | undefined): string {
  if (!node) return '';
  if ('text' in node && typeof node.text === 'string') {
    return node.text;
  }
  if (Array.isArray(node.content)) {
    return node.content.map((child) => extractPlainTextFromTiptap(child)).join(' ').trim();
  }
  return '';
}

export function hasMeaningfulBodyContent(body: TiptapDoc | null | undefined): boolean {
  if (!body || body.type !== 'doc' || !Array.isArray(body.content)) return false;
  const text = extractPlainTextFromTiptap(body).replace(/\s+/g, ' ').trim();
  if (text.length > 0) return true;
  // Also allow a document containing at least one image node
  const hasImage = (nodes: TiptapNode[]): boolean =>
    nodes.some((n) => n.type === 'image' || (Array.isArray(n.content) && hasImage(n.content)));
  return hasImage(body.content);
}

export function createEmptyTiptapDoc(): TiptapDoc {
  return {
    type: 'doc',
    content: [{ type: 'paragraph' }],
  };
}

export function sanitizePostFields(
  type: ContentTypeKey,
  rawFields: Record<string, unknown>,
): Record<string, FieldValue> {
  const def = CONTENT_TYPES_BY_KEY[type];
  const clean: Record<string, FieldValue> = {};

  for (const field of def.fields) {
    const val = rawFields[field.name];
    if (field.kind === 'boolean') {
      clean[field.name] = Boolean(val);
    } else if (field.kind === 'number') {
      if (val === '' || val === null || val === undefined) {
        clean[field.name] = null;
      } else {
        const num = Number(val);
        clean[field.name] = Number.isFinite(num) ? Math.trunc(num) : null;
      }
    } else {
      const str = typeof val === 'string' ? val.trim() : '';
      const max = field.maxLength ?? 400;
      clean[field.name] = str.slice(0, max);
    }
  }

  return clean;
}

export function validateForPublish(input: {
  type: ContentTypeKey;
  title: string;
  slug: string;
  body: TiptapDoc;
  fields: Record<string, FieldValue>;
}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const def = CONTENT_TYPES_BY_KEY[input.type];

  if (!input.title.trim()) {
    issues.push({
      field: 'title',
      label: 'Title',
      message: 'A title is required before publishing.',
    });
  }

  const cleanSlug = input.slug.trim();
  if (!cleanSlug) {
    issues.push({
      field: 'slug',
      label: 'Slug',
      message: 'A URL slug is required before publishing.',
    });
  } else if (!SLUG_REGEX.test(cleanSlug)) {
    issues.push({
      field: 'slug',
      label: 'Slug',
      message: 'Slug must use lowercase letters, numbers, and hyphens only (e.g. my-first-post).',
    });
  }

  if (!hasMeaningfulBodyContent(input.body)) {
    issues.push({
      field: 'body',
      label: 'Body content',
      message: 'Add body text or an image before publishing.',
    });
  }

  for (const field of def.fields) {
    const raw = input.fields[field.name];
    if (field.kind === 'boolean') continue;

    if (field.kind === 'number') {
      if (field.required && (raw === null || raw === undefined || raw === '')) {
        issues.push({
          field: field.name,
          label: field.label,
          message: `${field.label} is required to publish a ${def.singularLabel.toLowerCase()}.`,
        });
      }
      continue;
    }

    const str = typeof raw === 'string' ? raw.trim() : '';
    if (field.required && !str) {
      issues.push({
        field: field.name,
        label: field.label,
        message: `${field.label} is required to publish a ${def.singularLabel.toLowerCase()}.`,
      });
      continue;
    }

    if (str && field.kind === 'url' && !isValidHttpUrl(str)) {
      issues.push({
        field: field.name,
        label: field.label,
        message: `${field.label} must be a valid http:// or https:// URL.`,
      });
    }

    if (str && field.kind === 'select' && field.options) {
      const allowed = field.options.map((o) => o.value);
      if (!allowed.includes(str)) {
        issues.push({
          field: field.name,
          label: field.label,
          message: `${field.label} must be one of: ${allowed.join(', ')}.`,
        });
      }
    }
  }

  return issues;
}
