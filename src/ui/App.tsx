import { Alert, Spinner, Toast } from '@heroui/react';
import { useState } from 'react';
import { useServer } from './api.ts';
import { Sidebar, type Page } from './components/Sidebar.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StartPage } from './pages/StartPage.tsx';
import { usePrefs } from './usePrefs.ts';

export function App() {
  const { t, sidebarCollapsed } = usePrefs();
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
  // on a phone the open sidebar stands above the page, not beside it
  return (
    <div className={`flex min-h-screen ${sidebarCollapsed ? '' : 'max-md:flex-wrap'}`}>
      <Toast.Provider />
      <Sidebar state={state} page={page} onNavigate={navigate} />
      <main className={`box-border flex min-w-0 flex-1 flex-col gap-5 p-4 sm:p-7 [&>*]:max-w-6xl ${sidebarCollapsed ? '' : 'max-md:basis-full'}`}>
        {!connected && (
          <Alert status="warning">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t.reconnecting}</Alert.Title>
            </Alert.Content>
          </Alert>
        )}
        {page === 'settings' ? (
          <SettingsPage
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
