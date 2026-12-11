import { isZh } from './i18n';

document.documentElement.lang = isZh ? 'zh-CN' : 'en';
document.getElementById('popup-desc')!.textContent = isZh
  ? '在浏览器本地查看 CAD 工程模型，无需安装重型软件，文件不上传。'
  : 'View CAD & 3D models locally in your browser. No heavy software, no uploads.';
document.getElementById('open-viewer')!.textContent = isZh ? '打开查看器' : 'Open Viewer';

document.getElementById('open-viewer')?.addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
  window.close();
});
