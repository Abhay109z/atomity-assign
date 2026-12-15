import React, { useRef, useState } from 'react';
import { ImageOff, Search, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { MediaAsset } from '../shared/contentTypes';
import { uploadMediaAsset } from '../lib/cmsStore';

interface MediaPickerModalProps {
  isOpen: boolean;
  assets: MediaAsset[];
  user: User | null;
  onClose: () => void;
  onSelect: (asset: MediaAsset) => void;
  onAssetUploaded: (asset: MediaAsset) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MediaPickerModal({
  isOpen,
  assets,
  user,
  onClose,
  onSelect,
  onAssetUploaded,
}: MediaPickerModalProps) {
  const [search, setSearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const filtered = assets.filter((a) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      a.originalName.toLowerCase().includes(q) ||
      a.alt.toLowerCase().includes(q) ||
      a.caption.toLowerCase().includes(q)
    );
  });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploading(true);
    setUploadError('');
    try {
      const defaultAlt = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
      const created = await uploadMediaAsset(file, defaultAlt, '', user);
      onAssetUploaded(created);
      onSelect(created);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Insert image from media library"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Insert image from Media Library</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user
                ? 'Select an existing library image or upload a new file to local storage.'
                : 'Select an existing studio image below, or sign in as Admin to upload new files.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media picker"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search images by name or alt text…"
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading || !user}
            title={user ? 'Upload image to local disk' : 'Sign in as Admin to upload new images'}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Uploading…' : 'Upload image'}
          </button>
        </div>

        {uploadError && (
          <div className="mx-6 mt-4 px-4 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
            {uploadError}
          </div>
        )}

        <div className="p-6 overflow-y-auto flex-1">
          {filtered.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg">
              <p className="text-sm font-medium text-slate-700">No images found</p>
              <p className="text-xs text-slate-500 mt-1">
                Upload a JPEG, PNG, WebP, or GIF image (up to 5 MB) to insert it into your article.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {filtered.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onSelect(asset)}
                  className="group text-left border border-slate-200 rounded-lg overflow-hidden hover:border-blue-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden flex items-center justify-center">
                    {brokenIds[asset.id] ? (
                      <ImageOff className="w-6 h-6 text-slate-400" />
                    ) : (
                      <img
                        src={asset.url}
                        alt={asset.alt || asset.originalName}
                        referrerPolicy="no-referrer"
                        onError={() => setBrokenIds((prev) => ({ ...prev, [asset.id]: true }))}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                    )}
                  </div>
                  <div className="p-3 bg-white">
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {asset.originalName}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums truncate">
                      {asset.mimeType.replace('image/', '').toUpperCase()} · {formatBytes(asset.sizeBytes)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
