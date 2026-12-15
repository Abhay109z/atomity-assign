import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileText,
  Globe,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Plus,
  Terminal,
} from 'lucide-react';
import type { ContentItem, ContentTypeKey, MediaAsset } from './shared/contentTypes';
import { ADMIN_EMAIL, auth, logOut, signInWithGoogle } from './lib/firebase';
import {
  archivePost,
  createDraftPost,
  deletePost,
  ensureAdminRecord,
  isUserAdmin,
  listAllPosts,
  listMediaAssets,
  restoreArchivedPost,
  runDemoSeedFlow,
  type DemoStepResult,
} from './lib/cmsStore';
import { ContentListView } from './components/ContentListView';
import { ContentEditorView } from './components/ContentEditorView';
import { MediaLibraryView } from './components/MediaLibraryView';
import { NewContentModal } from './components/NewContentModal';
import { MockConsumerView } from './components/MockConsumerView';
import { ApiExplorerView } from './components/ApiExplorerView';

type AdminTab = 'content' | 'media' | 'api';
type SurfaceMode = 'admin' | 'consumer' | 'public-api';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [surface, setSurface] = useState<SurfaceMode>('admin');
  const [adminTab, setAdminTab] = useState<AdminTab>('content');
  const [consumerTarget, setConsumerTarget] = useState<{
    type: ContentTypeKey;
    slug: string | null;
  }>({ type: 'news', slug: null });

  const [posts, setPosts] = useState<ContentItem[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [editingPost, setEditingPost] = useState<ContentItem | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [demoSteps, setDemoSteps] = useState<DemoStepResult[]>([]);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  const isAdmin = isUserAdmin(user);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const refreshWorkspace = useCallback(async (currentUser: User) => {
    setLoadingData(true);
    try {
      await ensureAdminRecord(currentUser);
      const [loadedPosts, loadedMedia] = await Promise.all([
        listAllPosts(),
        listMediaAssets(),
      ]);
      setPosts(loadedPosts);
      setMediaAssets(loadedMedia);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user && isAdmin) {
      void refreshWorkspace(user);
    } else if (authReady && !user) {
      setPosts([]);
      setMediaAssets([]);
      setEditingPost(null);
    }
  }, [authReady, user, isAdmin, refreshWorkspace]);

  const handleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Sign-in was cancelled or blocked by the browser.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setEditingPost(null);
    setDemoSteps([]);
  };

  const handleCreateDraft = async (type: ContentTypeKey) => {
    if (!user) return;
    setCreatingDraft(true);
    try {
      const draft = await createDraftPost({ type, user });
      setPosts((prev) => [draft, ...prev]);
      setNewModalOpen(false);
      setAdminTab('content');
      setEditingPost(draft);
    } finally {
      setCreatingDraft(false);
    }
  };

  const handleArchiveFromList = async (post: ContentItem) => {
    const updated = await archivePost(post.id, post.version);
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setGlobalNotice(`Archived "${updated.title || 'Untitled draft'}". Public API now returns HTTP 404.`);
    window.setTimeout(() => setGlobalNotice(null), 3500);
  };

  const handleRestoreFromList = async (post: ContentItem) => {
    const updated = await restoreArchivedPost(post.id, post.version);
    setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    setGlobalNotice(`Restored "${updated.title || 'Untitled draft'}" to draft.`);
    window.setTimeout(() => setGlobalNotice(null), 3500);
  };

  const handleDeleteFromList = async (post: ContentItem) => {
    await deletePost(post.id);
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setGlobalNotice(`Deleted "${post.title || 'Untitled draft'}".`);
    window.setTimeout(() => setGlobalNotice(null), 3500);
  };

  const handleRunDemoSeed = async () => {
    if (!user) return;
    setSeeding(true);
    setAdminTab('api');
    setEditingPost(null);
    try {
      await runDemoSeedFlow(user, (steps) => setDemoSteps(steps));
      await refreshWorkspace(user);
    } finally {
      setSeeding(false);
    }
  };

  const handleViewPublicPost = (type: ContentTypeKey, slug: string) => {
    setConsumerTarget({ type, slug });
    setSurface('consumer');
  };

  // --- Surface 1: Decoupled Example Consumer Website (always accessible) ---
  if (surface === 'consumer') {
    return (
      <MockConsumerView
        initialType={consumerTarget.type}
        initialSlug={consumerTarget.slug}
        onOpenAdmin={() => setSurface('admin')}
        onOpenApiExplorer={() => {
          if (user && isAdmin) {
            setSurface('admin');
            setAdminTab('api');
            setEditingPost(null);
          } else {
            setSurface('public-api');
          }
        }}
      />
    );
  }

  // --- Surface 1b: Public API Explorer for unauthenticated visitors ---
  if (surface === 'public-api') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setSurface('admin')}
              className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
            >
              Atomity CMS
            </button>
            <nav className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => {
                  setConsumerTarget({ type: 'news', slug: null });
                  setSurface('consumer');
                }}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Example Website
              </button>
              <span className="text-sm font-medium text-slate-900 border-b-2 border-blue-700 py-1 whitespace-nowrap shrink-0">
                Public API
              </span>
            </nav>
            <button
              type="button"
              onClick={() => setSurface('admin')}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Admin Sign In
            </button>
          </div>
        </header>
        <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-8">
          <ApiExplorerView
            isAdmin={false}
            demoSteps={[]}
            seeding={false}
            onRunDemoSeed={async () => {}}
            onOpenConsumerSite={() => {
              setConsumerTarget({ type: 'news', slug: null });
              setSurface('consumer');
            }}
          />
        </main>
      </div>
    );
  }

  // --- Surface 2: Auth Loading State ---
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-8 text-center">
          <p className="text-sm font-medium text-slate-600">Loading Atomity CMS…</p>
        </div>
      </div>
    );
  }

  // --- Surface 3: Admin Sign-In Gate (with direct links to Public Website & Public API) ---
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="bg-white border-b border-slate-200">
          <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display">
              Atomity CMS
            </span>
            <nav className="flex items-center gap-6">
              <button
                type="button"
                onClick={() => {
                  setConsumerTarget({ type: 'news', slug: null });
                  setSurface('consumer');
                }}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Example Website
              </button>
              <button
                type="button"
                onClick={() => setSurface('public-api')}
                className="text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Public API
              </button>
            </nav>
            <button
              type="button"
              onClick={() => {
                setConsumerTarget({ type: 'news', slug: null });
                setSurface('consumer');
              }}
              className="px-4 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Browse published site
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight max-w-xl">
              Headless content for news, careers, documentation, and knowledge base.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Pick a content type, draft in Tiptap rich text with guided publish validation, and expose published records over a clean read-only JSON API without controlling how consumer websites look.
            </p>

            <div className="grid grid-cols-2 gap-4 pt-2 max-w-xl">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-sm font-semibold text-slate-900">Four guided content types</p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  News, Careers, Documentation, and Knowledge Base with type-specific validation rules on publish.
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-sm font-semibold text-slate-900">Strict public API boundary</p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Drafts and archived items return HTTP 404. Published Tiptap ProseMirror JSON is ready to fetch immediately.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <h2 className="text-lg font-semibold text-slate-900">Admin sign in</h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Sign in with the configured administrator Google account to manage drafts, publish content, and upload media assets.
              </p>

              {user && !isAdmin && (
                <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 space-y-2">
                  <p className="font-semibold">Single-admin access restriction</p>
                  <p>
                    Signed in as <span className="font-mono">{user.email}</span>, which does not match the configured CMS administrator (<span className="font-mono">{ADMIN_EMAIL}</span>).
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="text-amber-950 font-semibold underline"
                  >
                    Sign out and switch account
                  </button>
                </div>
              )}

              {authError && (
                <div className="mt-4 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  {authError}
                </div>
              )}

              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleSignIn()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  {signingIn ? 'Signing in…' : 'Sign in with Google'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConsumerTarget({ type: 'news', slug: null });
                    setSurface('consumer');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                >
                  <Globe className="w-4 h-4" />
                  View example consumer website
                </button>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- Surface 4: Full Admin CMS Workspace (Sidebar + Contextual Top Bar + Viewport) ---
  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Left Workspace Sidebar (248px) */}
      <aside className="w-60 bg-white border-r border-slate-200 flex flex-col shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center">
          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setAdminTab('content');
            }}
            className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap"
          >
            Atomity CMS
          </button>
        </div>

        <nav className="p-3 space-y-1 flex-1">
          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setAdminTab('content');
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              adminTab === 'content'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            Content
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setAdminTab('media');
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              adminTab === 'media'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <ImageIcon className="w-4 h-4 shrink-0" />
            Media library
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingPost(null);
              setAdminTab('api');
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
              adminTab === 'api'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-4 h-4 shrink-0" />
            API &amp; Demo
          </button>

          <div className="pt-3 mt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setConsumerTarget({ type: 'news', slug: null });
                setSurface('consumer');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap"
            >
              <Globe className="w-4 h-4 shrink-0" />
              Example website
            </button>
          </div>
        </nav>

        {/* Signed-In Admin Account */}
        <div className="p-4 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-900 truncate">
            {user.displayName || 'CMS Administrator'}
          </p>
          <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">{user.email}</p>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Single-Row Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {editingPost
                ? 'Content'
                : adminTab === 'content'
                  ? 'Content'
                  : adminTab === 'media'
                    ? 'Media library'
                    : 'Public API & Demo'}
            </span>
            {editingPost && (
              <>
                <span className="text-slate-300">/</span>
                <span className="text-slate-600 truncate">
                  {editingPost.title || 'Untitled draft'}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!editingPost && adminTab === 'content' && (
              <button
                type="button"
                onClick={() => setNewModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                New content
              </button>
            )}
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {globalNotice && (
            <div className="mb-5 px-4 py-3 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
              {globalNotice}
            </div>
          )}

          {editingPost ? (
            <ContentEditorView
              initialPost={editingPost}
              mediaAssets={mediaAssets}
              user={user}
              onBack={() => setEditingPost(null)}
              onPostUpdated={(updated) => {
                setEditingPost(updated);
                setPosts((prev) => {
                  const exists = prev.some((p) => p.id === updated.id);
                  return exists
                    ? prev.map((p) => (p.id === updated.id ? updated : p))
                    : [updated, ...prev];
                });
              }}
              onPostDeleted={(deletedId) => {
                setEditingPost(null);
                setPosts((prev) => prev.filter((p) => p.id !== deletedId));
              }}
              onMediaUploaded={(asset) => setMediaAssets((prev) => [asset, ...prev])}
              onViewPublicPost={handleViewPublicPost}
            />
          ) : adminTab === 'content' ? (
            <ContentListView
              posts={posts}
              loading={loadingData}
              seeding={seeding}
              onNewContent={() => setNewModalOpen(true)}
              onEditPost={(post) => setEditingPost(post)}
              onArchivePost={handleArchiveFromList}
              onRestorePost={handleRestoreFromList}
              onDeletePost={handleDeleteFromList}
              onViewPublicPost={handleViewPublicPost}
              onRunDemoSeed={handleRunDemoSeed}
            />
          ) : adminTab === 'media' ? (
            <MediaLibraryView
              assets={mediaAssets}
              loading={loadingData}
              user={user}
              onAssetUploaded={(asset) => setMediaAssets((prev) => [asset, ...prev])}
              onAssetUpdated={(updated) =>
                setMediaAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
              }
              onAssetDeleted={(id) =>
                setMediaAssets((prev) => prev.filter((a) => a.id !== id))
              }
            />
          ) : (
            <ApiExplorerView
              isAdmin={isAdmin}
              demoSteps={demoSteps}
              seeding={seeding}
              onRunDemoSeed={handleRunDemoSeed}
              onOpenConsumerSite={() => {
                setConsumerTarget({ type: 'news', slug: null });
                setSurface('consumer');
              }}
            />
          )}
        </main>
      </div>

      {/* Type-First New Content Modal */}
      <NewContentModal
        isOpen={newModalOpen}
        creating={creatingDraft}
        onClose={() => setNewModalOpen(false)}
        onPickType={(type) => void handleCreateDraft(type)}
      />
    </div>
  );
}
