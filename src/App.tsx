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
import { AccessibilityProvider, useAccessibility } from './context/AccessibilityContext';
import { AuthProvider } from './context/AuthContext';
import type { AppView, SiteSettings } from './types/repository';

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

  return (
    <div className="min-h-screen flex flex-col bg-[var(--fl-bg)] text-[var(--fl-ink)]">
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
