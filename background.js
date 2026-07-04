// Track active tab
let activeTabId = null;
let activeStartTime = null;
let currentDomain = null;

// Initialize storage
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ 
    tabData: {},
    timeLimits: {} // Format: { "youtube.com": 60, "facebook.com": 30 }
  });
});

// Track tab activation
chrome.tabs.onActivated.addListener((activeInfo) => {
  saveCurrentTabTime();
  activeTabId = activeInfo.tabId;
  activeStartTime = Date.now();
  
  chrome.tabs.get(activeTabId, (tab) => {
    if (tab && tab.url) {
      const url = new URL(tab.url);
      currentDomain = url.hostname;
      checkTimeLimit(currentDomain);
    }
  });
});

// Track tab updates
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tabId === activeTabId) {
    saveCurrentTabTime();
    activeStartTime = Date.now();
    
    const url = new URL(tab.url);
    currentDomain = url.hostname;
    checkTimeLimit(currentDomain);
  }
});

// Track window focus
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    saveCurrentTabTime();
    activeTabId = null;
    activeStartTime = null;
    currentDomain = null;
  } else {
    chrome.tabs.query({ active: true, windowId: windowId }, (tabs) => {
      if (tabs[0]) {
        activeTabId = tabs[0].id;
        activeStartTime = Date.now();
        if (tabs[0].url) {
          const url = new URL(tabs[0].url);
          currentDomain = url.hostname;
          checkTimeLimit(currentDomain);
        }
      }
    });
  }
});

// Save time and check limits
function saveCurrentTabTime() {
  if (activeTabId && activeStartTime && currentDomain) {
    const timeSpent = (Date.now() - activeStartTime) / 1000;
    
    chrome.storage.local.get(['tabData', 'timeLimits'], (result) => {
      const tabData = result.tabData || {};
      const timeLimits = result.timeLimits || {};
      
      if (!tabData[currentDomain]) {
        tabData[currentDomain] = {
          url: currentDomain,
          totalTime: 0,
          lastVisit: Date.now(),
          todayTime: 0,
          todayDate: new Date().toDateString()
        };
      }
      
      // Reset daily counter if new day
      const today = new Date().toDateString();
      if (tabData[currentDomain].todayDate !== today) {
        tabData[currentDomain].todayTime = 0;  //RESET to 0 if not same day
        tabData[currentDomain].todayDate = today;
      }
      
      tabData[currentDomain].totalTime += timeSpent;
      tabData[currentDomain].todayTime += timeSpent;
      tabData[currentDomain].lastVisit = Date.now();
      
      chrome.storage.local.set({ tabData: tabData });
      
      // Check if limit is exceeded
      if (timeLimits[currentDomain]) {
        const limitSeconds = timeLimits[currentDomain] * 60;
        if (tabData[currentDomain].todayTime > limitSeconds) {
          showLimitNotification(currentDomain, tabData[currentDomain].todayTime, limitSeconds);
        }
      }
    });
  }
}

// Check time limit on tab change
function checkTimeLimit(domain) {
  if (!domain) return;
  
  chrome.storage.local.get(['tabData', 'timeLimits'], (result) => {
    const tabData = result.tabData || {};
    const timeLimits = result.timeLimits || {};
    
    if (timeLimits[domain] && tabData[domain]) {
      const limitSeconds = timeLimits[domain] * 60;
      const today = new Date().toDateString();
      
      if (tabData[domain].todayDate !== today) {
        tabData[domain].todayTime = 0;
        tabData[domain].todayDate = today;
        chrome.storage.local.set({ tabData: tabData });
        return;
      }
      
      if (tabData[domain].todayTime > limitSeconds) {
        showLimitNotification(domain, tabData[domain].todayTime, limitSeconds);
      }
    }
  });
}

// Show notification
function showLimitNotification(domain, currentTime, limit) {
  const currentMin = Math.floor(currentTime / 60);
  const limitMin = Math.floor(limit / 60);
  const overBy = currentMin - limitMin;
  
  chrome.notifications.create({
    type: 'basic',
    iconUrl: 'icon.png',
    title: 'Time Limit Exceeded!',
    message: `You've spent ${currentMin} minutes on ${domain} today (Limit: ${limitMin}min)`,
    priority: 2,
    buttons: [
      { title: 'Close Tab' },
      { title: 'Ignore' }
    ]
  }, (notificationId) => {
    // Store notification ID for handling button clicks
    chrome.storage.local.set({ lastNotification: notificationId });
  });
}

// Handle notification button clicks
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (buttonIndex === 0) {
    // Close the current tab
    if (activeTabId) {
      chrome.tabs.remove(activeTabId);
    }
  }
  
  // Clear notification
  chrome.notifications.clear(notificationId);
});

// Save on tab close
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === activeTabId) {
    saveCurrentTabTime();
    activeTabId = null;
    activeStartTime = null;
    currentDomain = null;
  }
});

// Periodic save (every 10 seconds)
setInterval(() => {
  saveCurrentTabTime();
  activeStartTime = Date.now();
}, 10000);

// Save on suspend
chrome.runtime.onSuspend.addListener(() => {
  saveCurrentTabTime();
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getData') {
    chrome.storage.local.get(['tabData', 'timeLimits'], (result) => {
      sendResponse(result);
    });
    return true;
  }
  
  if (request.action === 'addLimit') {
    chrome.storage.local.get(['timeLimits'], (result) => {
      const timeLimits = result.timeLimits || {};
      timeLimits[request.domain] = request.minutes;
      chrome.storage.local.set({ timeLimits: timeLimits }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }
  
  if (request.action === 'removeLimit') {
    chrome.storage.local.get(['timeLimits'], (result) => {
      const timeLimits = result.timeLimits || {};
      delete timeLimits[request.domain];
      chrome.storage.local.set({ timeLimits: timeLimits }, () => {
        sendResponse({ success: true });
      });
    });
    return true;
  }
});