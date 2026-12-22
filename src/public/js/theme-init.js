(function () {
  var KEY = 'santa_theme_mode';
  var mode = 'auto';
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light' || saved === 'auto') {
      mode = saved;
    }
  } catch (e) {
    mode = 'auto';
  }

  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var resolved = mode === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : mode;
  var root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.theme = resolved;
  var metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0B132B' : '#DCE7F3');
  }
})();
