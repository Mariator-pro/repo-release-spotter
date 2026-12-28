// Sets the dark theme before the page is drawn, so it never flashes white (src/ui/prefs.tsx keeps the choice).
try {
  const { theme } = JSON.parse(localStorage.getItem('spotter') || '{}') || {};
  if (theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark');
} catch {
  // the page sets it a moment later
}
