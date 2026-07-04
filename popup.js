document.addEventListener('DOMContentLoaded', () => {
  displayTabData();
  displayLimits();
  checkForPendingAlert(); // Check for alerts from background
  
  document.getElementById('refreshBtn').addEventListener('click', displayTabData);
  document.getElementById('clearBtn').addEventListener('click', clearAllData);
  document.getElementById('settingsBtn').addEventListener('click', toggleSettings);
  document.getElementById('addLimitBtn').addEventListener('click', addTimeLimit);
});

// Check for pending alerts (notification fallback)
function checkForPendingAlert() {
  chrome.storage.local.get(['pendingAlert'], (result) => {
    if (result.pendingAlert) {
      const alert = result.pendingAlert;
      showAlertInPopup(alert.domain, alert.currentMin, alert.limitMin);
      // Clear after showing
      chrome.storage.local.remove('pendingAlert');
    }
  });
}

// Show alert in popup
function showAlertInPopup(domain, currentMin, limitMin) {
  const tabList = document.getElementById('tab-list');
  const alertHTML = `
    <div style="background:#fff3cd;border:1px solid #ffc107;padding:12px;border-radius:4px;margin-bottom:10px;">
      <strong style="color:#856404;">⏰ Time Limit Exceeded!</strong>
      <div style="margin-top:5px;color:#856404;">
        You've spent ${currentMin} minutes on ${domain} (Limit: ${limitMin}min)
      </div>
      <button onclick="closeTab()" style="margin-top:8px;background:#f44336;color:white;border:none;padding:4px 12px;border-radius:3px;cursor:pointer;">
        Close Tab
      </button>
      <button onclick="dismissAlert()" style="margin-top:8px;background:#6c757d;color:white;border:none;padding:4px 12px;border-radius:3px;cursor:pointer;margin-left:5px;">
        Dismiss
      </button>
    </div>
  `;
  tabList.innerHTML = alertHTML + tabList.innerHTML;
}

// Global functions for alert buttons
window.closeTab = function() {
  chrome.runtime.sendMessage({ action: 'closeCurrentTab' });
  dismissAlert();
};

window.dismissAlert = function() {
  const alertDiv = document.querySelector('#tab-list > div:first-child');
  if (alertDiv) alertDiv.remove();
};

// Toggle settings panel
function toggleSettings() {
  const panel = document.getElementById('settings-panel');
  panel.classList.toggle('active');
  if (panel.classList.contains('active')) {
    displayLimits();
  }
}

// Display tab data with limits
function displayTabData() {
  chrome.runtime.sendMessage({ action: 'getData' }, (response) => {
    if (!response) {
      console.log('No response from background');
      return;
    }
    
    const tabData = response.tabData || {};
    const timeLimits = response.timeLimits || {};
    const tabList = document.getElementById('tab-list');
    
    if (Object.keys(tabData).length === 0) {
      tabList.innerHTML = '<div class="no-data">No data yet. Start browsing!</div>';
      return;
    }
    
    const sortedTabs = Object.entries(tabData).sort((a, b) => b[1].totalTime - a[1].totalTime);
    
    let html = '';
    sortedTabs.forEach(([domain, data]) => {
      const timeString = formatTime(data.totalTime);
      const todayString = formatTime(data.todayTime || 0);
      const hasLimit = timeLimits[domain];
      const limitMins = hasLimit ? timeLimits[domain] : null;
      const isExceeded = hasLimit && (data.todayTime || 0) > (limitMins * 60);
      
      html += `
        <div class="tab-item">
          <span class="tab-url">
            ${domain}
            ${hasLimit ? `<span class="badge">Limit: ${limitMins}m</span>` : ''}
            ${isExceeded ? '<span class="badge" style="background:#f44336;">⚠️ Exceeded</span>' : ''}
          </span>
          <span class="tab-time ${isExceeded ? 'limit-warning' : ''}">
            ${timeString}
            <span class="tab-limit">(Today: ${todayString})</span>
          </span>
        </div>
      `;
    });
    
    tabList.innerHTML = html;
  });
}

// Display current limits
function displayLimits() {
  chrome.runtime.sendMessage({ action: 'getData' }, (response) => {
    if (!response) return;
    
    const timeLimits = response.timeLimits || {};
    const limitList = document.getElementById('limitList');
    
    if (Object.keys(timeLimits).length === 0) {
      limitList.innerHTML = '<div style="color:#999;font-size:13px;">No limits set</div>';
      return;
    }
    
    let html = '';
    Object.entries(timeLimits).forEach(([domain, minutes]) => {
      html += `
        <div class="limit-item">
          <span><strong>${domain}</strong> - ${minutes} minutes</span>
          <button class="remove-btn" data-domain="${domain}">✕</button>
        </div>
      `;
    });
    
    limitList.innerHTML = html;
    
    // Add remove handlers
    document.querySelectorAll('.limit-item .remove-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const domain = e.target.dataset.domain;
        removeTimeLimit(domain);
      });
    });
  });
}

// Add time limit
function addTimeLimit() {
  const domainInput = document.getElementById('limitDomain');
  const timeInput = document.getElementById('limitTime');
  
  const domain = domainInput.value.trim();
  const minutes = parseInt(timeInput.value);
  
  if (!domain) {
    alert('Please enter a domain (e.g., youtube.com)');
    return;
  }
  
  if (!minutes || minutes < 1) {
    alert('Please enter a valid time in minutes');
    return;
  }
  
  chrome.runtime.sendMessage({
    action: 'addLimit',
    domain: domain,
    minutes: minutes
  }, (response) => {
    if (response && response.success) {
      domainInput.value = '';
      timeInput.value = '';
      displayLimits();
      displayTabData();
      alert(`Limit set for ${domain}: ${minutes} minutes`);
    }
  });
}

// Remove time limit
function removeTimeLimit(domain) {
  if (confirm(`Remove time limit for ${domain}?`)) {
    chrome.runtime.sendMessage({
      action: 'removeLimit',
      domain: domain
    }, (response) => {
      if (response && response.success) {
        displayLimits();
        displayTabData();
      }
    });
  }
}

// Clear all data
function clearAllData() {
  if (confirm('Are you sure you want to clear all tracking data?')) {
    chrome.storage.local.set({ tabData: {} }, () => {
      displayTabData();
    });
  }
}

// Format time
function formatTime(seconds) {
  if (seconds < 60) {
    return Math.floor(seconds) + 's';
  } else if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return mins + 'm ' + secs + 's';
  } else {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    return hours + 'h ' + mins + 'm';
  }
}