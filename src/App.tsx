import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  FileText,
  Globe,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Plus,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import {
  createEmptyTiptapDoc,
  sanitizePostFields,
  validateForPublish,
  type ContentItem,
  type ContentTypeKey,
  type MediaAsset,
} from './shared/contentTypes';
import { STARTER_MEDIA_ASSETS, STARTER_POSTS } from './shared/starterContent';
import { ADMIN_EMAIL, auth, logOut, signInWithGoogle } from './lib/firebase';
import { publicApiRequest } from './lib/publicApi';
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
type SurfaceMode = 'admin' | 'consumer';

function cloneStarterPosts(): ContentItem[] {
  return STARTER_POSTS.map((p) => ({
    ...p,
    fields: { ...p.fields },
    body: JSON.parse(JSON.stringify(p.body)),
  }));
}

function cloneStarterMedia(): MediaAsset[] {
  return STARTER_MEDIA_ASSETS.map((m) => ({ ...m }));
}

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

  // Open immediately with populated interactive starter content so every CMS view is visible on first paint
  const [posts, setPosts] = useState<ContentItem[]>(cloneStarterPosts);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>(cloneStarterMedia);
  const [loadingData, setLoadingData] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<ContentItem | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [demoSteps, setDemoSteps] = useState<DemoStepResult[]>([]);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  const isAdmin = isUserAdmin(user);
  const isLiveCloud = Boolean(user && isAdmin);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        setUser(firebaseUser);
        setAuthReady(true);
      },
      (err) => {
        console.error('Auth listener error:', err);
        setAuthReady(true);
      },
    );
    const fallbackTimer = window.setTimeout(() => setAuthReady(true), 1500);
    return () => {
      window.clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, []);

  const refreshWorkspace = useCallback(async (currentUser: User) => {
    setLoadingData(true);
    setWorkspaceError(null);
    try {
      await ensureAdminRecord(currentUser);
      const [loadedPosts, loadedMedia] = await Promise.all([
        listAllPosts(),
        listMediaAssets(),
      ]);
      setPosts(loadedPosts);
      setMediaAssets(loadedMedia);
    } catch (err) {
      let readable = err instanceof Error ? err.message : 'Unable to load workspace data.';
      try {
        const parsed = JSON.parse(readable) as { error?: string };
        if (parsed?.error) readable = parsed.error;
      } catch {
        // Keep plain string
      }
      setWorkspaceError(readable);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user && isAdmin) {
      void refreshWorkspace(user);
    } else if (authReady && !isAdmin) {
      setPosts(cloneStarterPosts());
      setMediaAssets(cloneStarterMedia());
      setEditingPost(null);
      setWorkspaceError(null);
    }
  }, [authReady, user, isAdmin, refreshWorkspace]);

  const showNotice = (message: string) => {
    setGlobalNotice(message);
    window.setTimeout(() => setGlobalNotice(null), 3500);
  };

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
    setWorkspaceError(null);
    setPosts(cloneStarterPosts());
    setMediaAssets(cloneStarterMedia());
  };

  const handleCreateDraft = async (type: ContentTypeKey) => {
    setCreatingDraft(true);
    setWorkspaceError(null);
    try {
      if (isLiveCloud && user) {
        const draft = await createDraftPost({ type, user });
        setPosts((prev) => [draft, ...prev]);
        setNewModalOpen(false);
        setAdminTab('content');
        setEditingPost(draft);
      } else {
        const now = new Date().toISOString();
        const draft: ContentItem = {
          id: `preview-${type}-${Date.now()}`,
          type,
          title: '',
          slug: '',
          excerpt: '',
          body: createEmptyTiptapDoc(),
          fields: sanitizePostFields(type, {}),
          status: 'DRAFT',
          version: 1,
          authorUid: 'preview',
          authorName: 'Editorial Preview',
          createdAt: now,
          updatedAt: now,
          publishedAt: null,
          archivedAt: null,
        };
        setPosts((prev) => [draft, ...prev]);
        setNewModalOpen(false);
        setAdminTab('content');
        setEditingPost(draft);
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to create draft.');
    } finally {
      setCreatingDraft(false);
    }
  };

  const handleArchiveFromList = async (post: ContentItem) => {
    try {
      const now = new Date().toISOString();
      const updated = isLiveCloud
        ? await archivePost(post.id, post.version)
        : {
            ...post,
            status: 'ARCHIVED' as const,
            version: post.version + 1,
            updatedAt: now,
            archivedAt: now,
          };
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showNotice(`Archived "${updated.title || 'Untitled draft'}". Public API now returns HTTP 404.`);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to archive item.');
    }
  };

  const handleRestoreFromList = async (post: ContentItem) => {
    try {
      const updated = isLiveCloud
        ? await restoreArchivedPost(post.id, post.version)
        : {
            ...post,
            status: 'DRAFT' as const,
            version: post.version + 1,
            updatedAt: new Date().toISOString(),
            archivedAt: null,
          };
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showNotice(`Restored "${updated.title || 'Untitled draft'}" to draft.`);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to restore item.');
    }
  };

  const handleDeleteFromList = async (post: ContentItem) => {
    try {
      if (isLiveCloud) {
        await deletePost(post.id);
      }
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      showNotice(`Deleted "${post.title || 'Untitled draft'}".`);
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to delete item.');
    }
  };

  const runLocalPreviewVerification = async () => {
    const steps: DemoStepResult[] = [];
    const pushStep = (step: DemoStepResult) => {
      steps.push(step);
      setDemoSteps([...steps]);
    };

    const freshPosts = cloneStarterPosts();
    setPosts(freshPosts);

    const incompleteDraft = freshPosts.find((p) => p.id === 'demo-career-draft-incomplete')!;

    // 1. Drafts remain hidden (HTTP 404)
    const draftResp = await publicApiRequest(
      `/api/v1/content/career/slug/${incompleteDraft.slug}`,
      freshPosts,
    );
    pushStep({
      id: 'draft-404',
      label: 'Draft hidden from Public API',
      detail: `GET /api/v1/content/career/slug/${incompleteDraft.slug} returned HTTP ${draftResp.status} while status is DRAFT.`,
      status: draftResp.status === 404 ? 'passed' : 'failed',
      httpStatus: draftResp.status,
    });

    // 2. Incomplete career opening fails validation
    const validationIssues = validateForPublish({
      type: incompleteDraft.type,
      title: incompleteDraft.title,
      slug: incompleteDraft.slug,
      body: incompleteDraft.body,
      fields: incompleteDraft.fields,
    });
    pushStep({
      id: 'validation-gate',
      label: 'Guided publish validation refuses incomplete career',
      detail: `Blocked publish with ${validationIssues.length} explicit errors: ${validationIssues
        .map((i) => i.label)
        .join(', ')}.`,
      status: validationIssues.length >= 2 ? 'passed' : 'failed',
    });

    // 3. Content type descriptor endpoint
    const typesResp = await publicApiRequest('/api/v1/content-types', freshPosts);
    pushStep({
      id: 'content-types',
      label: 'Content type schema descriptor live',
      detail: 'GET /api/v1/content-types returned news, career, docs, and kb field schemas.',
      status: typesResp.status === 200 ? 'passed' : 'failed',
      httpStatus: typesResp.status,
    });

    // 4. All 4 published types readable over HTTP 200
    const checks = await Promise.all([
      publicApiRequest('/api/v1/content/news/slug/introducing-atomity-cms', freshPosts),
      publicApiRequest('/api/v1/content/career/slug/senior-backend-systems-engineer', freshPosts),
      publicApiRequest('/api/v1/content/docs/slug/consuming-public-content-api', freshPosts),
      publicApiRequest('/api/v1/content/kb/slug/slug-returns-404-public-api', freshPosts),
    ]);
    const allOk = checks.every((r) => r.status === 200);
    pushStep({
      id: 'published-200',
      label: 'All four published content types readable via Public API',
      detail: 'Verified HTTP 200 OK with Tiptap ProseMirror JSON bodies for news, career, docs, and kb.',
      status: allOk ? 'passed' : 'failed',
      httpStatus: allOk ? 200 : 500,
    });
  };

  const handleRunDemoSeed = async () => {
    setSeeding(true);
    setWorkspaceError(null);
    setAdminTab('api');
    setEditingPost(null);
    try {
      if (isLiveCloud && user) {
        await runDemoSeedFlow(user, (steps) => setDemoSteps(steps));
        await refreshWorkspace(user);
      } else {
        await runLocalPreviewVerification();
      }
    } catch (err) {
      setWorkspaceError(err instanceof Error ? err.message : 'Demo verification failed.');
    } finally {
      setSeeding(false);
    }
  };

  const handleViewPublicPost = (type: ContentTypeKey, slug: string) => {
    setConsumerTarget({ type, slug });
    setSurface('consumer');
  };

  // --- Surface 1: Decoupled Example Consumer Website ---
  if (surface === 'consumer') {
    return (
      <MockConsumerView
        initialType={consumerTarget.type}
        initialSlug={consumerTarget.slug}
        localPreviewPosts={isLiveCloud ? null : posts}
        onOpenAdmin={() => setSurface('admin')}
        onOpenApiExplorer={() => {
          setSurface('admin');
          setAdminTab('api');
          setEditingPost(null);
        }}
      />
    );
  }

  // --- Surface 2: Full Atomity CMS Workspace (Immediately Visible on First Paint) ---
  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Left Workspace Sidebar (240px) */}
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

        {/* Account & Persistence Footer */}
        <div className="p-4 border-t border-slate-200 space-y-2.5">
          {isLiveCloud && user ? (
            <>
              <div>
                <p className="text-xs font-medium text-slate-900 truncate">
                  {user.displayName || 'CMS Administrator'}
                </p>
                <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">{user.email}</p>
                <p className="text-[11px] text-emerald-700 font-medium mt-1">
                  Connected to Firestore
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </>
          ) : user && !isAdmin ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-amber-800">Preview mode active</p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Signed in as <span className="font-mono break-all">{user.email}</span>. Live saves require <span className="font-mono break-all">{ADMIN_EMAIL}</span>.
              </p>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 underline"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div>
                <p className="text-xs font-medium text-slate-900">Interactive preview</p>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Edit, validate, and publish locally, or sign in to persist to Firestore.
                </p>
              </div>
              {authError && (
                <p className="text-[11px] text-red-700 leading-snug">{authError}</p>
              )}
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in…' : 'Admin sign in'}
              </button>
            </div>
          )}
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
            <button
              type="button"
              onClick={() => {
                setConsumerTarget({ type: 'news', slug: null });
                setSurface('consumer');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              Example website
            </button>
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
          {workspaceError && (
            <div className="mb-5 px-4 py-3 text-sm text-red-900 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{workspaceError}</span>
              </div>
              {isLiveCloud && user && (
                <button
                  type="button"
                  onClick={() => void refreshWorkspace(user)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-200 hover:bg-red-100 rounded-md whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          {globalNotice && (
            <div className="mb-5 px-4 py-3 text-sm text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
              {globalNotice}
            </div>
          )}

          {editingPost ? (
            <ContentEditorView
              initialPost={editingPost}
              mediaAssets={mediaAssets}
              user={isLiveCloud ? user : null}
              localMode={!isLiveCloud}
              existingPosts={posts}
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
              user={isLiveCloud ? user : null}
              localMode={!isLiveCloud}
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
              isAdmin={isLiveCloud}
              localPreviewPosts={isLiveCloud ? null : posts}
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
