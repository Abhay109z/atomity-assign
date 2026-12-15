import React from 'react';
import { ArrowRight, X } from 'lucide-react';
import { CONTENT_TYPES, type ContentTypeKey } from '../shared/contentTypes';

interface NewContentModalProps {
  isOpen: boolean;
  creating: boolean;
  onClose: () => void;
  onPickType: (type: ContentTypeKey) => void;
}

export function NewContentModal({ isOpen, creating, onClose, onPickType }: NewContentModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Choose a content type"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">New content</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose a content type first. Drafts can be saved incomplete; required fields are checked on publish.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            aria-label="Close modal"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CONTENT_TYPES.map((ct) => {
            const requiredFields = ct.fields.filter((f) => f.required).map((f) => f.label);
            return (
              <button
                key={ct.key}
                type="button"
                disabled={creating}
                onClick={() => onPickType(ct.key)}
                className="group text-left p-5 bg-white border border-slate-200 rounded-lg hover:border-blue-600 hover:bg-slate-50/70 transition-colors flex flex-col justify-between disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                      {ct.label}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-blue-700 transition-colors shrink-0" />
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5">{ct.purpose}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                  <p className="font-mono text-slate-600">{ct.publicRoutePrefix}</p>
                  <p>
                    Required on publish:{' '}
                    <span className="text-slate-700 font-medium">
                      {requiredFields.length > 0 ? requiredFields.join(', ') : 'Title, Slug, Body only'}
                    </span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
