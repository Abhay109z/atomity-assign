import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Play, Send } from 'lucide-react';
import type { ContentItem } from '../shared/contentTypes';
import type { DemoStepResult } from '../lib/cmsStore';
import { publicApiRequest } from '../lib/publicApi';

interface ApiExplorerViewProps {
  isAdmin: boolean;
  localPreviewPosts?: ContentItem[] | null;
  demoSteps: DemoStepResult[];
  seeding: boolean;
  onRunDemoSeed: () => Promise<void>;
  onOpenConsumerSite: () => void;
}

const PRESET_ENDPOINTS = [
  { label: 'Content types schema', path: '/api/v1/content-types' },
  { label: 'Published news', path: '/api/v1/content/news?size=10' },
  { label: 'Published careers', path: '/api/v1/content/career?size=10' },
  { label: 'Published docs (ordered)', path: '/api/v1/content/docs?sort=order&size=20' },
  { label: 'Published KB articles', path: '/api/v1/content/kb?size=10' },
  { label: 'Single news by slug', path: '/api/v1/content/news/slug/introducing-atomity-cms' },
  { label: 'Incomplete draft (404)', path: '/api/v1/content/career/slug/frontend-documentation-intern' },
];

export function ApiExplorerView({
  isAdmin,
  localPreviewPosts = null,
  demoSteps,
  seeding,
  onRunDemoSeed,
  onOpenConsumerSite,
}: ApiExplorerViewProps) {
  const [endpointPath, setEndpointPath] = useState('/api/v1/content-types');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    status: number;
    durationMs: number;
    body: string;
    path: string;
  } | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const runRequest = useCallback(
    async (targetPath: string) => {
      const cleanPath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
      setEndpointPath(cleanPath);
      setLoading(true);
      const start = performance.now();
      try {
        const resp = await publicApiRequest(cleanPath, localPreviewPosts);
        setResult({
          status: resp.status,
          durationMs: resp.durationMs,
          body: JSON.stringify(resp.data, null, 2),
          path: cleanPath,
        });
      } catch (err) {
        setResult({
          status: 0,
          durationMs: Math.round(performance.now() - start),
          body: err instanceof Error ? err.message : 'Request failed',
          path: cleanPath,
        });
      } finally {
        setLoading(false);
      }
    },
    [localPreviewPosts],
  );

  useEffect(() => {
    void runRequest('/api/v1/content-types');
  }, [runRequest]);

  const curlCommand = `curl -s '${typeof window !== 'undefined' ? window.location.origin : ''}${endpointPath}'`;

  const handleCopyCurl = async () => {
    await navigator.clipboard.writeText(curlCommand);
    setCopiedCurl(true);
    window.setTimeout(() => setCopiedCurl(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* End-to-End Demo Verification Card */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-slate-900">
              End-to-end publishing verification
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Creates a draft of each content type, proves drafts return HTTP 404 on the public API, verifies that an incomplete career opening is refused by publish validation, publishes all four items, and reads them back over HTTP. Safe to re-run.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenConsumerSite}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              Open example website
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={() => void onRunDemoSeed()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {seeding ? 'Running verification…' : isAdmin ? 'Run demo seed' : 'Run verification'}
            </button>
          </div>
        </div>

        {demoSteps.length > 0 && (
          <ol className="mt-5 divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {demoSteps.map((step, index) => (
              <li
                key={step.id}
                className="px-4 py-3 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900">
                    <span className="font-mono text-xs text-slate-400 mr-2 tabular-nums">
                      0{index + 1}.
                    </span>
                    {step.label}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 pl-6">{step.detail}</p>
                </div>
                <span
                  className={`text-xs font-mono font-medium shrink-0 ${
                    step.status === 'passed'
                      ? 'text-emerald-700'
                      : step.status === 'failed'
                        ? 'text-red-700'
                        : 'text-amber-700'
                  }`}
                >
                  {step.status === 'passed'
                    ? step.httpStatus
                      ? `PASS · HTTP ${step.httpStatus}`
                      : 'PASS'
                    : step.status === 'failed'
                      ? 'FAIL'
                      : 'RUNNING'}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Interactive Public Read-Only API Console */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Public Read-Only API Explorer</h2>
          <p className="text-sm text-slate-600 mt-1">
            Query the live read-only endpoints directly. Unpublishing or archiving an entry makes subsequent requests return HTTP 404.
          </p>
        </div>

        {/* Preset Endpoint Selector Buttons */}
        <div className="flex flex-wrap gap-2">
          {PRESET_ENDPOINTS.map((preset) => (
            <button
              key={preset.path}
              type="button"
              onClick={() => void runRequest(preset.path)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                endpointPath === preset.path
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Custom GET Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runRequest(endpointPath);
          }}
          className="flex flex-wrap items-center gap-2.5"
        >
          <div className="flex-1 min-w-[260px] flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:border-blue-600">
            <span className="px-3 py-2 text-xs font-mono font-semibold text-blue-700 bg-slate-50 border-r border-slate-200">
              GET
            </span>
            <input
              type="text"
              value={endpointPath}
              onChange={(e) => setEndpointPath(e.target.value)}
              className="flex-1 px-3 py-2 text-sm font-mono text-slate-900 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? 'Sending…' : 'Send request'}
          </button>
        </form>

        {/* Copyable cURL command */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
          <code className="text-xs font-mono text-slate-700 truncate">{curlCommand}</code>
          <button
            type="button"
            onClick={() => void handleCopyCurl()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 shrink-0"
          >
            {copiedCurl ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy curl
              </>
            )}
          </button>
        </div>

        {/* Live HTTP Response Output */}
        {result && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
              <span
                className={
                  result.status >= 200 && result.status < 300
                    ? 'text-emerald-700 font-semibold'
                    : 'text-red-700 font-semibold'
                }
              >
                HTTP {result.status} {result.status === 200 ? 'OK' : result.status === 404 ? 'Not Found' : ''}
              </span>
              <span className="text-slate-500">{result.durationMs} ms</span>
            </div>
            <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed overflow-auto max-h-[420px]">
              <code>{result.body}</code>
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
