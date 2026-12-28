import { Alert, Spinner, Toast } from '@heroui/react';
import { useState } from 'react';
import { useServer } from './api.ts';
import { Sidebar, type Page } from './components/Sidebar.tsx';
import { TabBar } from './components/TabBar.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { PhoneSettings } from './pages/PhoneSettings.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StartPage } from './pages/StartPage.tsx';
import { useNarrow } from './useNarrow.ts';
import { usePrefs } from './usePrefs.ts';

export function App() {
  const { t } = usePrefs();
  const narrow = useNarrow();
  const { login, state, connected, logIn, logOut } = useServer();
  const [page, setPage] = useState<Page>('all');
  const [message, setMessage] = useState<string>(); // on the login page
  const navigate = (next: Page) => {
    setPage(next);
    scrollTo(0, 0);
  };
  if (login === 'out') {
    return (
      <LoginPage
        message={message}
        onLogIn={() => {
          setMessage(undefined);
          setPage('all');
          logIn();
        }}
      />
    );
  }
  if (!state) {
    return (
      <main className="grid min-h-screen place-items-center">
        <Spinner aria-label={t.loading} />
      </main>
    );
  }
  const Nav = narrow ? TabBar : Sidebar;
  const Settings = narrow ? PhoneSettings : SettingsPage;
  return (
    <div className="flex min-h-screen">
      <Toast.Provider {...(narrow ? { className: 'phone-toasts', placement: 'bottom' as const } : {})} />
      <Nav state={state} page={page} onNavigate={navigate} />
      <main className={`box-border flex min-w-0 flex-1 flex-col ${narrow ? 'phone-main gap-3' : 'gap-5 p-7 [&>*]:max-w-6xl'}`}>
        {!connected && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t.reconnecting}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {page === 'settings' ? (
          <Settings
            state={state}
            onLogOut={(text) => {
              setMessage(text);
              logOut();
            }}
          />
        ) : (
          <StartPage state={state} onlyNew={page === 'new'} onShowAll={() => navigate('all')} />
        )}
      </main>
    </div>
  );
}
