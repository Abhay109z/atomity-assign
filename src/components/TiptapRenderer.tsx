import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import type { TiptapDoc, TiptapMark, TiptapNode } from '../shared/contentTypes';

function isSafeHref(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}

function isSafeImageSrc(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('/media/') ||
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('https://')
  );
}

function ResilientFigure({ src, alt, title }: { src: string; alt: string; title?: string }) {
  const [failed, setFailed] = useState(false);

  if (failed || !isSafeImageSrc(src)) {
    return (
      <figure className="my-6 rounded-lg border border-slate-200 bg-slate-100 px-6 py-10 flex flex-col items-center justify-center text-center">
        <ImageOff className="w-6 h-6 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-600">{alt || 'Editorial image unavailable'}</p>
      </figure>
    );
  }

  return (
    <figure className="my-6">
      <img
        src={src}
        alt={alt}
        title={title}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full rounded-lg border border-slate-200 object-cover max-h-[480px]"
      />
      {(title || alt) && (
        <figcaption className="mt-2 text-xs text-slate-500">
          {title || alt}
        </figcaption>
      )}
    </figure>
  );
}

function applyMarks(text: string, marks: TiptapMark[] | undefined, keyPrefix: string): React.ReactNode {
  if (!marks || marks.length === 0) return text;
  return marks.reduce<React.ReactNode>((acc, mark, idx) => {
    const key = `${keyPrefix}-m-${idx}`;
    switch (mark.type) {
      case 'bold':
        return <strong key={key} className="font-semibold text-slate-900">{acc}</strong>;
      case 'italic':
        return <em key={key} className="italic">{acc}</em>;
      case 'strike':
        return <s key={key} className="line-through text-slate-500">{acc}</s>;
      case 'code':
        return (
          <code
            key={key}
            className="font-mono text-[0.85em] bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded"
          >
            {acc}
          </code>
        );
      case 'link': {
        const href = mark.attrs?.href;
        if (isSafeHref(href)) {
          return (
            <a
              key={key}
              href={href}
              target={href.startsWith('/') ? undefined : '_blank'}
              rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
              className="text-blue-700 underline underline-offset-2 hover:text-blue-900"
            >
              {acc}
            </a>
          );
        }
        return acc;
      }
      default:
        return acc;
    }
  }, text);
}

function renderNode(node: TiptapNode, key: string): React.ReactNode {
  const children = node.content?.map((child, idx) => renderNode(child, `${key}-${idx}`));

  switch (node.type) {
    case 'text':
      return <React.Fragment key={key}>{applyMarks(node.text ?? '', node.marks, key)}</React.Fragment>;

    case 'paragraph':
      return (
        <p key={key} className="text-[15.5px] leading-[1.72] text-slate-700 mb-4 last:mb-0">
          {children && children.length > 0 ? children : <br />}
        </p>
      );

    case 'heading': {
      const level = Number(node.attrs?.level ?? 2);
      if (level <= 2) {
        return (
          <h2
            key={key}
            className="text-xl font-bold tracking-tight text-slate-900 mt-8 mb-3 first:mt-0"
          >
            {children}
          </h2>
        );
      }
      return (
        <h3
          key={key}
          className="text-lg font-semibold tracking-tight text-slate-900 mt-6 mb-2.5 first:mt-0"
        >
          {children}
        </h3>
      );
    }

    case 'bulletList':
      return (
        <ul key={key} className="list-disc pl-6 space-y-1.5 mb-5 text-[15.5px] leading-[1.68] text-slate-700">
          {children}
        </ul>
      );

    case 'orderedList':
      return (
        <ol key={key} className="list-decimal pl-6 space-y-1.5 mb-5 text-[15.5px] leading-[1.68] text-slate-700">
          {children}
        </ol>
      );

    case 'listItem':
      return <li key={key}>{children}</li>;

    case 'blockquote':
      return (
        <blockquote
          key={key}
          className="my-5 px-5 py-3.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 italic"
        >
          {children}
        </blockquote>
      );

    case 'codeBlock': {
      const codeText = node.content?.map((c) => c.text ?? '').join('') ?? '';
      return (
        <pre
          key={key}
          className="my-5 p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-[13px] leading-relaxed overflow-x-auto"
        >
          <code>{codeText}</code>
        </pre>
      );
    }

    case 'horizontalRule':
      return <hr key={key} className="my-8 border-t border-slate-200" />;

    case 'hardBreak':
      return <br key={key} />;

    case 'image': {
      const src = String(node.attrs?.src ?? '');
      const alt = String(node.attrs?.alt ?? '');
      const title = node.attrs?.title ? String(node.attrs.title) : undefined;
      return <ResilientFigure key={key} src={src} alt={alt} title={title} />;
    }

    default:
      return children ? <div key={key}>{children}</div> : null;
  }
}

export function TiptapRenderer({ doc }: { doc: TiptapDoc | null | undefined }) {
  if (!doc || !Array.isArray(doc.content) || doc.content.length === 0) {
    return <p className="text-sm text-slate-400 italic">No body content yet.</p>;
  }

  return (
    <div className="max-w-none">
      {doc.content.map((node, idx) => renderNode(node, `node-${idx}`))}
    </div>
  );
}
