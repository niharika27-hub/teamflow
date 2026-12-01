// Apply the saved theme before first paint to avoid a flash of the wrong theme.
// Kept as a separate file (not inline) so the production Content-Security-Policy can use script-src 'self'.
(function () {
  try {
    var t = localStorage.getItem('tf_theme');
    var dark = t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
