// Store active tab tracking data
let activeTabId = null;
let activeStartTime = null;

// Initialize storage when extension is installed
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ tabData: {} });
});

// Track tab activation
chrome.tabs.onActivated.addListener((activeInfo) => {
  saveCurrentTabTime();
  activeTabId = activeInfo.tabId;
  activeStartTime = Date.now();
});

// Track tab updates (URL changes)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tabId === activeTabId) {
    saveCurrentTabTime();
    activeStartTime = Date.now();
  }
});

// Track window focus changes
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    // Browser lost focus - save time
    saveCurrentTabTime();
    activeTabId = null;
    activeStartTime = null;
  } else {
    // Browser gained focus - get active tab
    chrome.tabs.query({ active: true, windowId: windowId }, (tabs) => {
      if (tabs[0]) {
        activeTabId = tabs[0].id;
        activeStartTime = Date.now();
      }
    });
  }
});

// Save time for current tab
function saveCurrentTabTime() {
  if (activeTabId && activeStartTime) {
    const timeSpent = (Date.now() - activeStartTime) / 1000; // in seconds
    
    chrome.tabs.get(activeTabId, (tab) => {
      if (chrome.runtime.lastError) {
        // Tab no longer exists
        return;
      }
      
      const url = new URL(tab.url);
      const domain = url.hostname || url.href;
      
      chrome.storage.local.get(['tabData'], (result) => {
        const tabData = result.tabData || {};
        
        if (!tabData[domain]) {
          tabData[domain] = {
            url: domain,
            totalTime: 0,
            lastVisit: Date.now()
          };
        }
        
        tabData[domain].totalTime += timeSpent;
        tabData[domain].lastVisit = Date.now();
        
        chrome.storage.local.set({ tabData: tabData });
      });
    });
  }
}

// Save time when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === activeTabId) {
    saveCurrentTabTime();
    activeTabId = null;
    activeStartTime = null;
  }
});

// Save time periodically for every 10 seconds
setInterval(() => {
  saveCurrentTabTime();
  activeStartTime = Date.now(); // Reset start time
}, 10000);

// Save time before extension unloads
chrome.runtime.onSuspend.addListener(() => {
  saveCurrentTabTime();
});