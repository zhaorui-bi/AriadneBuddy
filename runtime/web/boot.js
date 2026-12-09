(function () {
  try {
    document.documentElement.lang = localStorage.getItem('ariadne-locale') === 'zh' ? 'zh-CN' : 'en';
    const scheme = localStorage.getItem('ariadne-web.color-scheme');
    if (scheme === 'light' || scheme === 'dark' || scheme === 'system') document.documentElement.dataset.colorScheme = scheme;
  } catch { /* Use the default appearance. */ }
})();
