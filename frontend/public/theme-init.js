try {
  var savedTheme = localStorage.getItem('kasku_theme');
  var isDark = false;
  if (savedTheme === 'dark') {
    isDark = true;
  } else if (savedTheme === 'light') {
    isDark = false;
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    isDark = true;
  }
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  var lang = localStorage.getItem('kasku_lang');
  if (lang === 'en' || lang === 'id') {
    document.documentElement.lang = lang;
  }
} catch (e) {}
