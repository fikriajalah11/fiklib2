import { useEffect, useState } from 'react';
import { AboutPage } from './components/AboutPage';
import { AccessibilityDrawer } from './components/AccessibilityDrawer';
import { AdminDashboard } from './components/AdminDashboard';
import { AudioLibraryPage } from './components/AudioLibraryPage';
import { AuthModal } from './components/AuthModal';
import { CatalogPage } from './components/CatalogPage';
import { DocumentDetailPage } from './components/DocumentDetailPage';
import { Footer } from './components/Footer';
import { GlobalAudioBar } from './components/GlobalAudioBar';
import { Header } from './components/Header';
import { HomePage } from './components/HomePage';
import { ServicesPage } from './components/ServicesPage';
import { UserWorkspace } from './components/UserWorkspace';
import { ViccBotWidget } from './components/ViccBotWidget';
import {
  type WorkspaceBackdropId,
  WorkspaceExtrasDock,
} from './components/WorkspaceExtrasDock';
import { AccessibilityProvider, useAccessibility } from './context/AccessibilityContext';
import { AuthProvider } from './context/AuthContext';
import type { AppView, SiteSettings } from './types/repository';

const BACKDROP_CLASS_MAP: Record<WorkspaceBackdropId, string> = {
  default: 'bg-[var(--fl-bg)]',
  paper: 'fl-backdrop-paper',
  grid: 'fl-backdrop-grid',
  'sage-mist': 'fl-backdrop-sage-mist',
  'study-desk': 'fl-backdrop-study-desk',
};

function RepositoryApp() {
  const { preferences } = useAccessibility();
  const [view, setView] = useState<AppView>('home');
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [catalogQuery, setCatalogQuery] = useState<string>('');
  const [catalogType, setCatalogType] = useState<string>('');
  const [catalogMode, setCatalogMode] = useState<'' | 'physical' | 'digital'>('');
  const [catalogSubject, setCatalogSubject] = useState<string>('');
  const [siteSettings, setSiteSettings] = useState<SiteSettings | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register' | 'claim'>('login');

  const [backdrop, setBackdrop] = useState<WorkspaceBackdropId>(() => {
    try {
      const saved = localStorage.getItem('fiklib_workspace_bg') as WorkspaceBackdropId | null;
      if (saved && saved in BACKDROP_CLASS_MAP) return saved;
    } catch {
      // ignore storage errors
    }
    return 'default';
  });

  const [customBgUrl, setCustomBgUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('fiklib_workspace_bg_custom') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('fiklib_workspace_bg', backdrop);
    } catch {
      // ignore
    }
  }, [backdrop]);

  useEffect(() => {
    try {
      if (customBgUrl) localStorage.setItem('fiklib_workspace_bg_custom', customBgUrl);
      else localStorage.removeItem('fiklib_workspace_bg_custom');
    } catch {
      // ignore
    }
  }, [customBgUrl]);

  useEffect(() => {
    fetch('/api/site-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.settings) setSiteSettings(data.settings);
      })
      .catch(() => {
        // fallback defaults handled in components
      });
  }, []);

  const navigateTo = (nextView: AppView) => {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: preferences.reduce_motion ? 'auto' : 'smooth' });
  };

  const handleSearchFromHome = (
    query: string,
    type = '',
    mode: '' | 'physical' | 'digital' = ''
  ) => {
    setCatalogQuery(query);
    setCatalogType(type);
    setCatalogMode(mode);
    setCatalogSubject('');
    navigateTo('catalog');
  };

  const handleSelectType = (type: string) => {
    setCatalogQuery('');
    setCatalogType(type);
    setCatalogMode('');
    setCatalogSubject('');
    navigateTo('catalog');
  };

  const handleSelectSubject = (subjectId: string) => {
    setCatalogQuery('');
    setCatalogType('');
    setCatalogMode('');
    setCatalogSubject(subjectId);
    navigateTo('catalog');
  };

  const handleOpenDetail = (id: string) => {
    setSelectedDocId(id);
    navigateTo('detail');
  };

  const handleOpenAuth = (tab: 'login' | 'register' | 'claim' = 'login') => {
    setAuthInitialTab(tab);
    setAuthModalOpen(true);
  };

  const customBgStyle = customBgUrl
    ? {
        backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, var(--fl-bg) 82%, transparent), color-mix(in srgb, var(--fl-bg) 88%, transparent)), url(${JSON.stringify(customBgUrl)})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
      }
    : undefined;

  return (
    <div
      style={customBgStyle}
      className={`min-h-screen flex flex-col text-[var(--fl-ink)] ${
        customBgUrl ? 'bg-[var(--fl-bg)]' : BACKDROP_CLASS_MAP[backdrop]
      }`}
    >
      <a href="#main-content" className="skip-link">
        Lewati ke konten utama
      </a>

      <Header
        currentView={view}
        onNavigate={(next) => {
          if (next === 'catalog') {
            setCatalogQuery('');
            setCatalogType('');
            setCatalogMode('');
            setCatalogSubject('');
          }
          navigateTo(next);
        }}
        onOpenAuth={handleOpenAuth}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {view === 'home' ? (
          <HomePage
            siteSettings={siteSettings}
            onSearch={handleSearchFromHome}
            onSelectType={handleSelectType}
            onOpenDetail={handleOpenDetail}
            onNavigate={navigateTo}
          />
        ) : null}

        {view === 'catalog' ? (
          <CatalogPage
            initialQuery={catalogQuery}
            initialType={catalogType}
            initialMode={catalogMode}
            initialSubject={catalogSubject}
            onOpenDetail={handleOpenDetail}
            onOpenAuth={() => handleOpenAuth('login')}
          />
        ) : null}

        {view === 'audio' ? (
          <AudioLibraryPage
            onOpenDetail={handleOpenDetail}
            onOpenAuth={() => handleOpenAuth('login')}
          />
        ) : null}

        {view === 'detail' && selectedDocId ? (
          <DocumentDetailPage
            collectionId={selectedDocId}
            onBack={() => navigateTo('catalog')}
            onOpenAuth={() => handleOpenAuth('login')}
            onSelectSubject={handleSelectSubject}
            onGoToLoans={() => navigateTo('workspace')}
          />
        ) : null}

        {view === 'services' ? (
          <ServicesPage
            siteSettings={siteSettings}
            onOpenDetail={handleOpenDetail}
            onNavigate={navigateTo}
            onOpenBorrowCatalog={() => handleSearchFromHome('', '', 'physical')}
          />
        ) : null}

        {view === 'about' ? (
          <AboutPage siteSettings={siteSettings} onNavigate={navigateTo} />
        ) : null}

        {view === 'workspace' ? (
          <UserWorkspace
            onOpenDetail={handleOpenDetail}
            onNavigate={navigateTo}
            onLoggedOut={() => navigateTo('home')}
          />
        ) : null}

        {view === 'admin' ? (
          <AdminDashboard
            onOpenDetail={handleOpenDetail}
            onSiteSettingsUpdated={(updated) => setSiteSettings(updated)}
            onLoggedOut={() => navigateTo('home')}
          />
        ) : null}
      </main>

      {view !== 'admin' && view !== 'workspace' ? (
        <Footer
          siteSettings={siteSettings}
          onNavigate={navigateTo}
          onSelectType={handleSelectType}
        />
      ) : null}

      <GlobalAudioBar onNavigate={navigateTo} />
      <AccessibilityDrawer onNavigate={navigateTo} />

      <WorkspaceExtrasDock
        backdrop={backdrop}
        onChangeBackdrop={setBackdrop}
        customBgUrl={customBgUrl}
        onChangeCustomBgUrl={setCustomBgUrl}
      />
      <ViccBotWidget onOpenDetail={handleOpenDetail} />

      <AuthModal
        isOpen={authModalOpen}
        initialTab={authInitialTab}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(role) => {
          if (view !== 'detail') {
            navigateTo(role === 'admin' ? 'admin' : 'workspace');
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AccessibilityProvider>
        <RepositoryApp />
      </AccessibilityProvider>
    </AuthProvider>
  );
}
