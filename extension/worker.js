const isProject = url => /^https:\/\/(www\.)?overleaf\.com\/project\/[^/?#]+/.test(url)

async function configure(tab) {
  if (!tab.id) return
  const enabled = isProject(tab.url)
  try {
    await chrome.sidePanel.setOptions({
      tabId: tab.id, enabled,
      ...(enabled ? { path: 'panel.html?tab=' + tab.id } : {}),
    })
  } catch { /* tab closed */ }
}

async function init() {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  for (const tab of await chrome.tabs.query({})) await configure(tab)
}

chrome.runtime.onInstalled.addListener(init)
chrome.runtime.onStartup.addListener(init)
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (change.url || change.status === 'complete') void configure(tab)
})
