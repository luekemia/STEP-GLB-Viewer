chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'open-viewer',
    title: '用 STEP / GLB Viewer 打开',
    contexts: ['action'],
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === 'open-viewer') {
    chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
  }
});

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
});
