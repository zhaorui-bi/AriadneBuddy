const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame && location.protocol === 'http:') {
  contextBridge.exposeInMainWorld('ariadneDesktop', {
    pickPluginFolder: () => ipcRenderer.invoke('ariadne:pick-plugin-folder'),
  });
  window.addEventListener('DOMContentLoaded', () => {
    const root = document.documentElement;
    const reportAppearance = () => {
      ipcRenderer.send('ariadne:color-scheme', root.dataset.colorScheme ?? 'light');
    };
    const reportLocale = () => {
      ipcRenderer.send('ariadne:locale', root.lang === 'zh-CN' ? 'zh' : 'en');
    };
    new MutationObserver(reportAppearance).observe(root, { attributeFilter: ['data-color-scheme'] });
    new MutationObserver(reportLocale).observe(root, { attributeFilter: ['lang'] });
    reportAppearance();
    reportLocale();
  }, { once: true });
}
