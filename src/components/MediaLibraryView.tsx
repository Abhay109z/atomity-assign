import React, { useRef, useState } from 'react';
import { Check, Copy, ImageOff, Search, Trash2, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { MediaAsset } from '../shared/contentTypes';
import { deleteMediaAsset, updateMediaMetadata, uploadMediaAsset } from '../lib/cmsStore';

interface MediaLibraryViewProps {
  assets: MediaAsset[];
  loading: boolean;
  user: User | null;
  localMode?: boolean;
  onAssetUploaded: (asset: MediaAsset) => void;
  onAssetUpdated: (asset: MediaAsset) => void;
  onAssetDeleted: (assetId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(d);
}

export function MediaLibraryView({
  assets,
  loading,
  user,
  localMode = false,
  onAssetUploaded,
  onAssetUpdated,
  onAssetDeleted,
}: MediaLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [selected, setSelected] = useState<MediaAsset | null>(null);
  const [editAlt, setEditAlt] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = assets.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.originalName.toLowerCase().includes(q) ||
      a.alt.toLowerCase().includes(q) ||
      a.caption.toLowerCase().includes(q)
    );
  });

  const openInspector = (asset: MediaAsset) => {
    setSelected(asset);
    setEditAlt(asset.alt);
    setEditCaption(asset.caption);
    setConfirmDelete(false);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localMode || !user) {
      setUploadError('Sign in with the administrator Google account in the sidebar to upload new files to local disk storage.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const defaultAlt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      const created = await uploadMediaAsset(file, defaultAlt, '', user);
      onAssetUploaded(created);
      openInspector(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSavingMeta(true);
    try {
      if (!localMode && user) {
        await updateMediaMetadata(selected.id, { alt: editAlt, caption: editCaption });
      }
      const updated = {
        ...selected,
        alt: editAlt.trim(),
        caption: editCaption.trim(),
        updatedAt: new Date().toISOString(),
      };
      setSelected(updated);
      onAssetUpdated(updated);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    setSavingMeta(true);
    try {
      if (!localMode && user) {
        await deleteMediaAsset(selected, user);
      }
      onAssetDeleted(selected.id);
      setSelected(null);
      setConfirmDelete(false);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleCopyUrl = async (asset: MediaAsset) => {
    await navigator.clipboard.writeText(asset.url);
    setCopiedId(asset.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by filename, alt text, or caption…"
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {assets.length} {assets.length === 1 ? 'asset' : 'assets'}
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              if (localMode || !user) {
                setUploadError('Sign in with the administrator Google account in the sidebar to upload new files to local disk storage.');
                return;
              }
              fileInputRef.current?.click();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading…' : 'Upload image'}
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="px-4 py-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
          {uploadError}
        </div>
      )}

      {/* Grid + Optional Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((k) => (
                <div key={k} className="bg-white border border-slate-200 rounded-lg overflow-hidden animate-pulse">
                  <div className="aspect-[4/3] bg-slate-100" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-2/3" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-lg py-16 px-6 text-center">
              <p className="text-sm font-semibold text-slate-900">No images in the media library</p>
              <p className="text-xs text-slate-500 mt-1.5">
                Upload JPEG, PNG, WebP, or GIF images (up to 5 MB). Uploaded files are stored locally under ./data/media.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
              >
                <Upload className="w-4 h-4" />
                Upload first image
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filtered.map((asset) => {
                const isSelected = selected?.id === asset.id;
                return (
                  <div
                    key={asset.id}
                    onClick={() => openInspector(asset)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openInspector(asset);
                      }
                    }}
                    className={`bg-white border rounded-lg overflow-hidden cursor-pointer transition-colors ${
                      isSelected ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden">
                      {brokenIds[asset.id] ? (
                        <ImageOff className="w-6 h-6 text-slate-400" />
                      ) : (
                        <img
                          src={asset.url}
                          alt={asset.alt || asset.originalName}
                          referrerPolicy="no-referrer"
                          onError={() => setBrokenIds((prev) => ({ ...prev, [asset.id]: true }))}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    <div className="p-3.5">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {asset.originalName}
                      </p>
                      <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums truncate">
                        {asset.mimeType.replace('image/', '').toUpperCase()} · {formatBytes(asset.sizeBytes)} · {formatDate(asset.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Media Inspector Side Panel */}
        <aside className="bg-white border border-slate-200 rounded-lg p-5">
          {!selected ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">Select an image to inspect</p>
              <p className="text-xs text-slate-500 mt-1">
                Edit accessible alt text, captions, copy the relative URL, or remove unused assets.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900 truncate">
                  {selected.originalName}
                </h3>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  aria-label="Close inspector"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="aspect-[16/10] bg-slate-100 rounded-md overflow-hidden border border-slate-200">
                <img
                  src={selected.url}
                  alt={selected.alt || selected.originalName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1">Public URL</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-700 truncate">
                    {selected.url}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl(selected)}
                    className="p-2 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors shrink-0"
                    title="Copy URL"
                  >
                    {copiedId === selected.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveMeta} className="space-y-3">
                <div>
                  <label htmlFor="media-alt" className="block text-xs font-medium text-slate-600 mb-1">
                    Alt text
                  </label>
                  <input
                    id="media-alt"
                    type="text"
                    value={editAlt}
                    onChange={(e) => setEditAlt(e.target.value)}
                    placeholder="Describe the image for screen readers"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="media-caption" className="block text-xs font-medium text-slate-600 mb-1">
                    Caption
                  </label>
                  <textarea
                    id="media-caption"
                    rows={2}
                    value={editCaption}
                    onChange={(e) => setEditCaption(e.target.value)}
                    placeholder="Optional editorial caption"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  {savingMeta ? 'Saving…' : 'Save metadata'}
                </button>
              </form>

              <div className="pt-3 border-t border-slate-100">
                {confirmDelete ? (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                    <p className="text-xs font-medium text-red-900">
                      Remove this image from the media library?
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingMeta}
                        onClick={() => void handleDelete()}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md"
                      >
                        Delete image
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete asset
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
