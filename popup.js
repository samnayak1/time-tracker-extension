document.addEventListener('DOMContentLoaded', () => {
  displayTabData();
  
  document.getElementById('refreshBtn').addEventListener('click', displayTabData);
  document.getElementById('clearBtn').addEventListener('click', clearAllData);
});

function displayTabData() {
  chrome.storage.local.get(['tabData'], (result) => {
    const tabData = result.tabData || {};
    const tabList = document.getElementById('tab-list');
    
    if (Object.keys(tabData).length === 0) {
      tabList.innerHTML = '<div class="no-data">No data yet. Start browsing!</div>';
      return;
    }
    
    // Sort by total time (descending)
    const sortedTabs = Object.entries(tabData).sort((a, b) => b[1].totalTime - a[1].totalTime);
    
    let html = '';
    sortedTabs.forEach(([domain, data]) => {
      const timeString = formatTime(data.totalTime);
      html += `
        <div class="tab-item">
          <span class="tab-url">${domain}</span>
          <span class="tab-time">${timeString}</span>
        </div>
      `;
    });
    
    tabList.innerHTML = html;
  });
}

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

function clearAllData() {
  if (confirm('Are you sure you want to clear all tracking data?')) {
    chrome.storage.local.set({ tabData: {} }, () => {
      displayTabData();
    });
  }
}