// Runs before the page is painted. The app changes the theme later through lib/theme.ts.
(function () {
  var saved = null;
  try {
    saved = localStorage.getItem('krikbuzz.theme');
  } catch {
    // Storage can be blocked. The device setting still works.
  }
  var dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = saved || (dark ? 'dark' : 'light');
})();
