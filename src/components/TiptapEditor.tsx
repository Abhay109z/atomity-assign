import React, { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import ImageExtension from '@tiptap/extension-image';
import LinkExtension from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold,
  Code,
  Code2,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Undo2,
  Unlink,
} from 'lucide-react';
import { isValidHttpUrl, type TiptapDoc } from '../shared/contentTypes';

interface TiptapEditorProps {
  value: TiptapDoc;
  editorKey: string;
  readOnly?: boolean;
  onChange: (doc: TiptapDoc) => void;
  onOpenMediaPicker: () => void;
  pendingImageInsert: { url: string; alt: string } | null;
  onImageInserted: () => void;
}

export function TiptapEditor({
  value,
  editorKey,
  readOnly = false,
  onChange,
  onOpenMediaPicker,
  pendingImageInsert,
  onImageInserted,
}: TiptapEditorProps) {
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
        }),
        ImageExtension.configure({
          HTMLAttributes: {
            referrerpolicy: 'no-referrer',
          },
        }),
        LinkExtension.configure({
          openOnClick: false,
          autolink: true,
          validate: (href) => isValidHttpUrl(href) || href.startsWith('/'),
        }),
        Placeholder.configure({
          placeholder: 'Write structured content here. Use headings, lists, code blocks, or insert images from the media library…',
        }),
      ],
      content: value,
      editable: !readOnly,
      onUpdate: ({ editor: ed }) => {
        onChange(ed.getJSON() as TiptapDoc);
      },
    },
    [editorKey, readOnly],
  );

  useEffect(() => {
    if (editor && pendingImageInsert) {
      editor
        .chain()
        .focus()
        .setImage({
          src: pendingImageInsert.url,
          alt: pendingImageInsert.alt || 'Inserted media image',
        })
        .run();
      onImageInserted();
    }
  }, [editor, pendingImageInsert, onImageInserted]);

  if (!editor) {
    return (
      <div className="border border-slate-200 rounded-lg bg-white p-6 min-h-[380px] animate-pulse" />
    );
  }

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      setLinkPopoverOpen(false);
      setLinkError('');
      return;
    }
    if (!isValidHttpUrl(trimmed) && !trimmed.startsWith('/')) {
      setLinkError('Enter a valid https://, http://, or relative / URL.');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    setLinkPopoverOpen(false);
    setLinkUrl('');
    setLinkError('');
  };

  const ToolbarButton = ({
    active,
    disabled,
    onClick,
    title,
    children,
  }: {
    active?: boolean;
    disabled?: boolean;
    onClick: () => void;
    title: string;
    children: React.ReactNode;
  }) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || readOnly}
      title={title}
      aria-label={title}
      className={`h-8 w-8 inline-flex items-center justify-center rounded-md transition-colors shrink-0 ${
        active
          ? 'bg-slate-900 text-white'
          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      } disabled:opacity-35 disabled:pointer-events-none`}
    >
      {children}
    </button>
  );

  return (
    <div className="border border-slate-200 rounded-lg bg-white overflow-hidden focus-within:border-blue-600 transition-colors">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-2.5 py-2 bg-slate-50 border-b border-slate-200">
        <ToolbarButton
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          title="Heading 3"
        >
          <Heading3 className="w-4 h-4" />
        </ToolbarButton>

        <span className="w-px h-5 bg-slate-200 mx-1.5" aria-hidden="true" />

        <ToolbarButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
        >
          <Bold className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
        >
          <Italic className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Strikethrough"
        >
          <Strikethrough className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Inline code"
        >
          <Code className="w-4 h-4" />
        </ToolbarButton>

        <span className="w-px h-5 bg-slate-200 mx-1.5" aria-hidden="true" />

        <ToolbarButton
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Bullet list"
        >
          <List className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Numbered list"
        >
          <ListOrdered className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          title="Blockquote"
        >
          <Quote className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          title="Code block"
        >
          <Code2 className="w-4 h-4" />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Divider"
        >
          <Minus className="w-4 h-4" />
        </ToolbarButton>

        <span className="w-px h-5 bg-slate-200 mx-1.5" aria-hidden="true" />

        <ToolbarButton
          active={editor.isActive('link') || linkPopoverOpen}
          onClick={() => {
            const currentHref = editor.getAttributes('link').href as string | undefined;
            setLinkUrl(currentHref ?? '');
            setLinkError('');
            setLinkPopoverOpen((prev) => !prev);
          }}
          title="Insert or edit link"
        >
          <Link2 className="w-4 h-4" />
        </ToolbarButton>
        {editor.isActive('link') && (
          <ToolbarButton
            onClick={() => editor.chain().focus().unsetLink().run()}
            title="Remove link"
          >
            <Unlink className="w-4 h-4" />
          </ToolbarButton>
        )}

        <button
          type="button"
          onClick={onOpenMediaPicker}
          disabled={readOnly}
          className="ml-1 inline-flex items-center gap-1.5 px-2.5 h-8 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <ImageIcon className="w-3.5 h-3.5" />
          Insert image
        </button>

        <div className="ml-auto flex items-center gap-0.5">
          <ToolbarButton
            disabled={!editor.can().undo()}
            onClick={() => editor.chain().focus().undo().run()}
            title="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </ToolbarButton>
          <ToolbarButton
            disabled={!editor.can().redo()}
            onClick={() => editor.chain().focus().redo().run()}
            title="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </ToolbarButton>
        </div>
      </div>

      {/* Inline Link Form */}
      {linkPopoverOpen && !readOnly && (
        <form
          onSubmit={handleApplyLink}
          className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2"
        >
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
              setLinkError('');
            }}
            placeholder="https://example.com/resource"
            className="flex-1 min-w-[240px] px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            autoFocus
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap"
          >
            Apply link
          </button>
          <button
            type="button"
            onClick={() => setLinkPopoverOpen(false)}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-md transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          {linkError && <p className="w-full text-xs text-red-700">{linkError}</p>}
        </form>
      )}

      {/* Rich-Text Editing Area */}
      <div className="tiptap-editor px-5 py-4">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
