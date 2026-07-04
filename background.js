// Track active tab
let activeTabId = null;
let activeStartTime = null;
let currentDomain = null;
let notificationShownToday = {}; // Track if notification shown today

// Initialize storage
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ 
    tabData: {},
    timeLimits: {} // Format: { "youtube.com": 60, "facebook.com": 30 }
  });
  console.log('Extension installed/updated');
});

// Track tab activation
chrome.tabs.onActivated.addListener((activeInfo) => {
  saveCurrentTabTime();
  activeTabId = activeInfo.tabId;
  activeStartTime = Date.now();
  
  chrome.tabs.get(activeTabId, (tab) => {
    if (tab && tab.url) {
      try {
        const url = new URL(tab.url);
        currentDomain = url.hostname;
        console.log('Tab activated:', currentDomain);
        checkTimeLimit(currentDomain);
      } catch (e) {
        console.log('Invalid URL:', tab.url);
      }
    }
  });
});

// Track tab updates
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tabId === activeTabId) {
    saveCurrentTabTime();
    activeStartTime = Date.now();
    
    try {
      const url = new URL(tab.url);
      currentDomain = url.hostname;
      console.log('URL changed to:', currentDomain);
      checkTimeLimit(currentDomain);
    } catch (e) {
      console.log('Invalid URL:', tab.url);
    }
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
          try {
            const url = new URL(tabs[0].url);
            currentDomain = url.hostname;
            console.log('Window focused:', currentDomain);
            checkTimeLimit(currentDomain);
          } catch (e) {
            console.log('Invalid URL:', tabs[0].url);
          }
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
        tabData[currentDomain].todayTime = 0;
        tabData[currentDomain].todayDate = today;
        // Reset notification flag for this domain
        notificationShownToday[currentDomain] = false;
      }
      
      tabData[currentDomain].totalTime += timeSpent;
      tabData[currentDomain].todayTime += timeSpent;
      tabData[currentDomain].lastVisit = Date.now();
      
      console.log(`Saved ${timeSpent}s for ${currentDomain}. Today: ${tabData[currentDomain].todayTime}s`);
      
      chrome.storage.local.set({ tabData: tabData }, () => {
        // Check if limit is exceeded
        if (timeLimits[currentDomain]) {
          const limitSeconds = timeLimits[currentDomain] * 60;
          if (tabData[currentDomain].todayTime > limitSeconds) {
            console.log(`⚠️ Limit exceeded for ${currentDomain}!`);
            showLimitNotification(currentDomain, tabData[currentDomain].todayTime, limitSeconds);
          }
        }
      });
    });
  }
}

// Check time limit on tab change
function checkTimeLimit(domain) {
  if (!domain) return;
  
  console.log('Checking limit for:', domain);
  
  chrome.storage.local.get(['tabData', 'timeLimits'], (result) => {
    const tabData = result.tabData || {};
    const timeLimits = result.timeLimits || {};
    
    console.log('Current limits:', timeLimits);
    console.log('Current data:', tabData[domain]);
    
    if (timeLimits[domain] && tabData[domain]) {
      const limitSeconds = timeLimits[domain] * 60;
      const today = new Date().toDateString();
      
      if (tabData[domain].todayDate !== today) {
        tabData[domain].todayTime = 0;
        tabData[domain].todayDate = today;
        chrome.storage.local.set({ tabData: tabData });
        console.log('Reset daily counter for', domain);
        return;
      }
      
      console.log(`Time: ${tabData[domain].todayTime}s, Limit: ${limitSeconds}s`);
      
      if (tabData[domain].todayTime > limitSeconds) {
        console.log('🚨 LIMIT EXCEEDED! Showing notification...');
        showLimitNotification(domain, tabData[domain].todayTime, limitSeconds);
      }
    } else {
      console.log('No limit set for:', domain);
    }
  });
}

// Show notification with better error handling
function showLimitNotification(domain, currentTime, limit) {
  const currentMin = Math.floor(currentTime / 60);
  const limitMin = Math.floor(limit / 60);
  const overBy = currentMin - limitMin;
  
  // Check if we already showed notification today for this domain
  const today = new Date().toDateString();
  const key = `${domain}_${today}`;
  
  if (notificationShownToday[key]) {
    console.log('Notification already shown today for', domain);
    return;
  }
  
  console.log('Attempting to show notification...');
  
  // Check if notifications permission is granted
  chrome.permissions.contains({
    permissions: ['notifications']
  }, (result) => {
    console.log('Notification permission:', result);
    
    if (!result) {
      console.log('Requesting notification permission...');
      chrome.permissions.request({
        permissions: ['notifications']
      }, (granted) => {
        if (granted) {
          console.log('Permission granted!');
          sendNotification(domain, currentMin, limitMin, key);
        } else {
          console.log('Permission denied!');
          // Show alert in popup instead
          showPopupAlert(domain, currentMin, limitMin);
        }
      });
    } else {
      sendNotification(domain, currentMin, limitMin, key);
    }
  });
}

function sendNotification(domain, currentMin, limitMin, key) {
  const notificationId = `limit_${Date.now()}`;
  
  chrome.notifications.create(notificationId, {
    type: 'basic',
    iconUrl: 'icon.png',
    title: '⏰ Time Limit Exceeded!',
    message: `You've spent ${currentMin} minutes on ${domain} today (Limit: ${limitMin}min)`,
    priority: 2,
    buttons: [
      { title: 'Close Tab' },
      { title: 'Ignore' }
    ]
  }, (createdId) => {
    if (chrome.runtime.lastError) {
      console.error('Notification error:', chrome.runtime.lastError);
      // Show fallback alert
      showPopupAlert(domain, currentMin, limitMin);
    } else {
      console.log('Notification created with ID:', createdId);
      // Mark as shown for today
      notificationShownToday[key] = true;
      
      // Store notification ID for button handling
      chrome.storage.local.set({ lastNotification: createdId });
    }
  });
}

// Fallback: Show alert in popup
function showPopupAlert(domain, currentMin, limitMin) {
  chrome.storage.local.set({
    pendingAlert: {
      domain: domain,
      currentMin: currentMin,
      limitMin: limitMin,
      timestamp: Date.now()
    }
  });
  console.log('Saved pending alert for popup');
}

// Handle notification button clicks
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  console.log('Notification button clicked:', buttonIndex);
  
  if (buttonIndex === 0) {
    // Close the current tab
    if (activeTabId) {
      chrome.tabs.remove(activeTabId);
    }
  }
  
  // Clear notification
  chrome.notifications.clear(notificationId);
});

// Handle notification click (body click)
chrome.notifications.onClicked.addListener((notificationId) => {
  console.log('Notification clicked:', notificationId);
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

// Periodic save (every 5 seconds - more frequent for testing)
setInterval(() => {
  saveCurrentTabTime();
  if (activeStartTime) {
    activeStartTime = Date.now();
  }
}, 5000); // Check every 5 seconds

// Save on suspend
chrome.runtime.onSuspend.addListener(() => {
  saveCurrentTabTime();
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Message received:', request);
  
  if (request.action === 'getData') {
    chrome.storage.local.get(['tabData', 'timeLimits', 'pendingAlert'], (result) => {
      sendResponse(result);
    });
    return true;
  }
  
  if (request.action === 'addLimit') {
    chrome.storage.local.get(['timeLimits'], (result) => {
      const timeLimits = result.timeLimits || {};
      timeLimits[request.domain] = request.minutes;
      chrome.storage.local.set({ timeLimits: timeLimits }, () => {
        console.log('Limit added:', request.domain, request.minutes);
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
        console.log('Limit removed:', request.domain);
        sendResponse({ success: true });
      });
    });
    return true;
  }
  
  if (request.action === 'clearAlert') {
    chrome.storage.local.remove('pendingAlert', () => {
      sendResponse({ success: true });
    });
    return true;
  }
});