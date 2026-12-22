(function () {
  var KEY = 'santa_theme_mode';
  var resolved = null;
  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'dark' || saved === 'light') {
      resolved = saved;
    }
  } catch (e) {
    resolved = null;
  }

  if (!resolved) {
    var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    resolved = mq && mq.matches ? 'dark' : 'light';
  }

  var root = document.documentElement;
  root.dataset.theme = resolved;
  var metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#0B132B' : '#DCE7F3');
  }
})();
