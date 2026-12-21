try {
  if (localStorage.getItem('kasku_theme') === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  var lang = localStorage.getItem('kasku_lang');
  if (lang === 'en' || lang === 'id') {
    document.documentElement.lang = lang;
  }
} catch (e) {}
