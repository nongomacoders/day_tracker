if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}

let lastTouchEnd = 0;
document.addEventListener('touchend', e => {
  const now = Date.now();
  if (now - lastTouchEnd <= 300) e.preventDefault();
  lastTouchEnd = now;
}, false);

function migrateData() {
  let activities = JSON.parse(localStorage.getItem('activities') || '[]');
  const sessions = JSON.parse(localStorage.getItem('sessions') || '{}');
  const active = JSON.parse(localStorage.getItem('active') || 'null');
  
  activities = activities.map(a => {
    if (typeof a === 'string') {
      return { name: a, duration: 0, subactivities: [] };
    }
    if (!a.subactivities) {
      return { ...a, subactivities: [] };
    }
    return a;
  });
  
  return { activities, sessions, active };
}

const migrated = migrateData();
const state = {
  activities: migrated.activities,
  sessions: migrated.sessions,
  active: migrated.active,
  startTime: JSON.parse(localStorage.getItem('startTime') || 'null'),
  expanded: {}
};

function save() {
  localStorage.setItem('activities', JSON.stringify(state.activities));
  localStorage.setItem('sessions', JSON.stringify(state.sessions));
  localStorage.setItem('active', JSON.stringify(state.active));
  localStorage.setItem('startTime', JSON.stringify(state.startTime));
}

function formatTime(ms) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatTimeShort(ms) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const s = Math.floor((ms / 1000) % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function getTodayKey() {
  return new Date().toISOString().split('T')[0];
}

function getWeekKeys() {
  const keys = [];
  const today = new Date();
  for (let i = 0; i < 7; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    keys.push(d.toISOString().split('T')[0]);
  }
  return keys;
}

function parseActiveKey(key) {
  if (!key) return { parent: null, sub: null };
  const parts = key.split(':');
  if (parts.length === 2) {
    return { parent: parts[0], sub: parts[1] };
  }
  return { parent: key, sub: null };
}

function getSubElapsed(parentName, subName) {
  const today = getTodayKey();
  let total = state.sessions[today]?.[parentName]?.[subName] || 0;
  const { parent, sub } = parseActiveKey(state.active);
  if (parent === parentName && sub === subName && state.startTime) {
    total += Date.now() - state.startTime;
  }
  return total;
}

function getParentElapsed(parentName, activity) {
  if (activity.subactivities && activity.subactivities.length > 0) {
    let total = 0;
    activity.subactivities.forEach(sub => {
      total += getSubElapsed(parentName, sub.name);
    });
    return total;
  }
  const today = getTodayKey();
  let total = state.sessions[today]?.[parentName] || 0;
  if (typeof total === 'object') {
    total = Object.values(total).reduce((sum, v) => sum + v, 0);
  }
  const { parent, sub } = parseActiveKey(state.active);
  if (parent === parentName && !sub && state.startTime) {
    total += Date.now() - state.startTime;
  }
  return total;
}

function getWeekTotal(parentName, activity) {
  const keys = getWeekKeys();
  let total = 0;
  keys.forEach(key => {
    if (activity.subactivities && activity.subactivities.length > 0) {
      activity.subactivities.forEach(sub => {
        total += state.sessions[key]?.[parentName]?.[sub.name] || 0;
      });
    } else {
      let dayTotal = state.sessions[key]?.[parentName] || 0;
      if (typeof dayTotal === 'object') {
        dayTotal = Object.values(dayTotal).reduce((sum, v) => sum + v, 0);
      }
      total += dayTotal;
    }
  });
  const { parent, sub } = parseActiveKey(state.active);
  if (parent === parentName && state.startTime) {
    total += Date.now() - state.startTime;
  }
  return total;
}

function renderActivities() {
  const container = document.getElementById('activities');
  
  if (state.activities.length === 0) {
    container.innerHTML = '<div class="empty-state">No activities yet.<br>Go to Edit tab to add some.</div>';
    return;
  }
  
  let html = '<div class="activities">';
  
  state.activities.forEach((a, idx) => {
    const hasSubs = a.subactivities && a.subactivities.length > 0;
    const elapsed = getParentElapsed(a.name, a);
    const targetMs = (a.duration || 0) * 60000;
    const progress = targetMs > 0 ? Math.min((elapsed / targetMs) * 100, 100) : 0;
    const { parent, sub } = parseActiveKey(state.active);
    const isActive = parent === a.name;
    const isExpanded = state.expanded[a.name];
    const expandIcon = hasSubs ? (isExpanded ? '▼' : '▶') : '';
    
    html += `
      <div class="activity-card ${isActive ? 'active-parent' : ''}" data-parent="${a.name}">
        <button class="activity-btn ${isActive && !hasSubs ? 'active' : ''}" data-name="${a.name}" data-has-subs="${hasSubs}">
          <div class="name">${expandIcon} ${a.name}</div>
          <div class="time">${formatTimeShort(elapsed)}${targetMs > 0 ? ` / ${a.duration}m` : ''}</div>
          ${targetMs > 0 ? `<div class="progress"><div class="progress-bar" style="width: ${progress}%"></div></div>` : ''}
        </button>
    `;
    
    if (hasSubs && isExpanded) {
      html += '<div class="subactivities">';
      a.subactivities.forEach(sub => {
        const subElapsed = getSubElapsed(a.name, sub.name);
        const subTargetMs = (sub.duration || 0) * 60000;
        const subProgress = subTargetMs > 0 ? Math.min((subElapsed / subTargetMs) * 100, 100) : 0;
        const subActive = state.active === `${a.name}:${sub.name}`;
        
        html += `
          <button class="subactivity-btn ${subActive ? 'active' : ''}" data-parent="${a.name}" data-sub="${sub.name}">
            <div class="name">${sub.name}</div>
            <div class="time">${formatTimeShort(subElapsed)}${subTargetMs > 0 ? ` / ${sub.duration}m` : ''}</div>
            ${subTargetMs > 0 ? `<div class="progress"><div class="progress-bar" style="width: ${subProgress}%"></div></div>` : ''}
          </button>
        `;
      });
      html += '</div>';
    }
    
    html += '</div>';
  });
  
  html += '</div>';
  container.innerHTML = html;
}

function renderEdit() {
  const container = document.getElementById('editList');
  
  if (state.activities.length === 0) {
    container.innerHTML = '<div class="empty-state">Add your first activity above.</div>';
    return;
  }
  
  container.innerHTML = state.activities.map((a, i) => `
    <div class="edit-item" data-index="${i}">
      <div class="edit-row inputs">
        <input type="text" class="edit-name" value="${a.name}" placeholder="Activity name">
        <input type="number" class="edit-duration" value="${a.duration || 0}" min="0" placeholder="min">
      </div>
      <div class="subactivities-edit">
        ${a.subactivities && a.subactivities.length > 0 ? `
          <div class="subactivities-label">Subactivities:</div>
          ${(a.subactivities || []).map((sub, si) => `
            <div class="subactivity-edit-row" data-parent-index="${i}" data-sub-index="${si}">
              <input type="text" class="sub-name" value="${sub.name}" placeholder="Name">
              <input type="number" class="sub-duration" value="${sub.duration || 0}" min="0" placeholder="min">
              <button class="delete-sub-btn" data-parent="${i}" data-sub="${si}">×</button>
            </div>
          `).join('')}
        ` : ''}
        <div class="add-sub-row">
          <input type="text" class="new-sub-name" placeholder="New subactivity" data-parent="${i}">
          <input type="number" class="new-sub-duration" placeholder="min" min="0" data-parent="${i}">
          <button class="add-sub-btn" data-parent="${i}">+</button>
        </div>
      </div>
      <div class="edit-row buttons">
        <button class="delete-btn" data-index="${i}">Delete</button>
        <button class="save-btn" data-index="${i}">Save</button>
      </div>
    </div>
  `).join('');
}

function renderStats() {
  const todayContainer = document.getElementById('statsToday');
  const weekContainer = document.getElementById('statsWeek');
  
  if (state.activities.length === 0) {
    todayContainer.innerHTML = '<div class="empty-state">No activities to show stats for.</div>';
    weekContainer.innerHTML = '';
    return;
  }
  
  const today = getTodayKey();
  const todayItems = state.activities.filter(a => {
    const elapsed = getParentElapsed(a.name, a);
    return elapsed > 0;
  });
  
  if (todayItems.length === 0) {
    todayContainer.innerHTML = '<div class="empty-state">No activity recorded today.</div>';
  } else {
    todayContainer.innerHTML = todayItems.map(a => {
      const elapsed = getParentElapsed(a.name, a);
      const targetMs = (a.duration || 0) * 60000;
      const progress = targetMs > 0 ? Math.min((elapsed / targetMs) * 100, 100) : 0;
      const hasSubs = a.subactivities && a.subactivities.length > 0;
      
      let subHtml = '';
      if (hasSubs) {
        subHtml = '<div class="stat-subs">';
        a.subactivities.forEach(sub => {
          const subElapsed = getSubElapsed(a.name, sub.name);
          const subTargetMs = (sub.duration || 0) * 60000;
          const subProgress = subTargetMs > 0 ? Math.min((subElapsed / subTargetMs) * 100, 100) : 0;
          
          subHtml += `
            <div class="stat-sub-item">
              <div class="stat-sub-info">
                <span class="stat-sub-name">${sub.name}</span>
                <span class="stat-sub-time">${formatTime(subElapsed)}${subTargetMs > 0 ? ` / ${sub.duration}m` : ''}</span>
              </div>
              ${subTargetMs > 0 ? `<div class="stat-bar stat-sub-bar"><div class="stat-bar-fill ${subProgress >= 100 ? 'over' : ''}" style="width: ${subProgress}%"></div></div>` : ''}
            </div>
          `;
        });
        subHtml += '</div>';
      }
      
      return `
        <div class="stat-item">
          <div class="stat-header">
            <div>
              <div class="name">${a.name}</div>
              ${targetMs > 0 ? `<div class="times">${formatTime(elapsed)} / ${a.duration}m</div>` : ''}
            </div>
            <div class="stat-right">
              ${targetMs === 0 ? `<div class="actual">${formatTime(elapsed)}</div>` : ''}
            </div>
          </div>
          ${targetMs > 0 ? `<div class="stat-bar"><div class="stat-bar-fill ${progress >= 100 ? 'over' : ''}" style="width: ${progress}%"></div></div>` : ''}
          ${subHtml}
        </div>
      `;
    }).join('');
  }
  
  const weekItems = state.activities.filter(a => {
    const total = getWeekTotal(a.name, a);
    return total > 0;
  });
  
  if (weekItems.length === 0) {
    weekContainer.innerHTML = '<div class="empty-state">No activity this week.</div>';
  } else {
    weekContainer.innerHTML = weekItems.map(a => {
      const total = getWeekTotal(a.name, a);
      const dailyTarget = (a.duration || 0) * 60000 * 7;
      const progress = dailyTarget > 0 ? Math.min((total / dailyTarget) * 100, 100) : 0;
      
      return `
        <div class="stat-item">
          <div>
            <div class="name">${a.name}</div>
            ${a.duration ? `<div class="times">Daily target: ${a.duration}m</div>` : ''}
          </div>
          <div class="stat-right">
            <div class="actual">${formatTime(total)}</div>
            ${dailyTarget > 0 ? `<div class="target">${Math.round(progress)}% of weekly target</div>` : ''}
          </div>
          ${dailyTarget > 0 ? `<div class="stat-bar"><div class="stat-bar-fill ${progress >= 100 ? 'over' : ''}" style="width: ${progress}%"></div></div>` : ''}
        </div>
      `;
    }).join('');
  }
}

function render() {
  const activeTab = document.querySelector('.tab.active').dataset.tab;
  if (activeTab === 'activities') renderActivities();
  else if (activeTab === 'edit') renderEdit();
  else if (activeTab === 'stats') renderStats();
}

function toggleActivity(parentName, subName = null) {
  const activity = state.activities.find(a => a.name === parentName);
  const hasSubs = activity && activity.subactivities && activity.subactivities.length > 0;
  
  if (hasSubs && !subName) {
    state.expanded[parentName] = !state.expanded[parentName];
    render();
    return;
  }
  
  const key = subName ? `${parentName}:${subName}` : parentName;
  
  if (state.active === key) {
    const elapsed = Date.now() - state.startTime;
    const today = getTodayKey();
    state.sessions[today] = state.sessions[today] || {};
    
    if (subName) {
      state.sessions[today][parentName] = state.sessions[today][parentName] || {};
      state.sessions[today][parentName][subName] = (state.sessions[today][parentName][subName] || 0) + elapsed;
    } else {
      state.sessions[today][parentName] = (state.sessions[today][parentName] || 0);
      if (typeof state.sessions[today][parentName] === 'object') {
        state.sessions[today][parentName] = elapsed;
      } else {
        state.sessions[today][parentName] += elapsed;
      }
    }
    state.active = null;
    state.startTime = null;
  } else {
    if (state.active) {
      const elapsed = Date.now() - state.startTime;
      const today = getTodayKey();
      const { parent: oldParent, sub: oldSub } = parseActiveKey(state.active);
      state.sessions[today] = state.sessions[today] || {};
      
      if (oldSub) {
        state.sessions[today][oldParent] = state.sessions[today][oldParent] || {};
        state.sessions[today][oldParent][oldSub] = (state.sessions[today][oldParent][oldSub] || 0) + elapsed;
      } else {
        state.sessions[today][oldParent] = (state.sessions[today][oldParent] || 0);
        if (typeof state.sessions[today][oldParent] !== 'object') {
          state.sessions[today][oldParent] += elapsed;
        } else {
          state.sessions[today][oldParent] = elapsed;
        }
      }
    }
    state.active = key;
    state.startTime = Date.now();
  }
  save();
  render();
}

function addActivity() {
  const nameInput = document.getElementById('activityName');
  const durationInput = document.getElementById('activityDuration');
  const name = nameInput.value.trim();
  const duration = parseInt(durationInput.value) || 0;
  
  if (!name) return;
  if (state.activities.some(a => a.name === name)) return;
  
  state.activities.push({ name, duration, subactivities: [] });
  save();
  nameInput.value = '';
  durationInput.value = '';
  render();
}

function saveActivity(index) {
  const item = document.querySelector(`.edit-item[data-index="${index}"]`);
  const name = item.querySelector('.edit-name').value.trim();
  const duration = parseInt(item.querySelector('.edit-duration').value) || 0;
  
  if (!name) return;
  
  const oldName = state.activities[index].name;
  const oldSubs = state.activities[index].subactivities || [];
  state.activities[index] = { name, duration, subactivities: oldSubs };
  
  if (oldName !== name && state.active && state.active.includes(oldName)) {
    state.active = state.active.replace(oldName, name);
  }
  
  save();
  render();
}

function deleteActivity(index) {
  const name = state.activities[index].name;
  if (state.active && state.active.includes(name)) {
    state.active = null;
    state.startTime = null;
  }
  state.activities.splice(index, 1);
  save();
  render();
}

function addSubactivity(parentIndex) {
  const item = document.querySelector(`.edit-item[data-index="${parentIndex}"]`);
  const nameInput = item.querySelector('.new-sub-name');
  const durationInput = item.querySelector('.new-sub-duration');
  const name = nameInput.value.trim();
  const duration = parseInt(durationInput.value) || 0;
  
  if (!name) return;
  
  const subs = state.activities[parentIndex].subactivities || [];
  if (subs.some(s => s.name === name)) return;
  
  subs.push({ name, duration });
  state.activities[parentIndex].subactivities = subs;
  save();
  nameInput.value = '';
  durationInput.value = '';
  render();
}

function saveSubactivity(parentIndex, subIndex) {
  const row = document.querySelector(`.subactivity-edit-row[data-parent-index="${parentIndex}"][data-sub-index="${subIndex}"]`);
  if (!row) return;
  
  const name = row.querySelector('.sub-name').value.trim();
  const duration = parseInt(row.querySelector('.sub-duration').value) || 0;
  
  if (!name) return;
  
  state.activities[parentIndex].subactivities[subIndex] = { name, duration };
  save();
}

function deleteSubactivity(parentIndex, subIndex) {
  const sub = state.activities[parentIndex].subactivities[subIndex];
  const key = `${state.activities[parentIndex].name}:${sub.name}`;
  
  if (state.active === key) {
    state.active = null;
    state.startTime = null;
  }
  
  state.activities[parentIndex].subactivities.splice(subIndex, 1);
  save();
  render();
}

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab).classList.add('active');
    render();
  });
});

document.getElementById('addBtn').addEventListener('click', addActivity);
document.getElementById('activityName').addEventListener('keypress', e => {
  if (e.key === 'Enter') addActivity();
});
document.getElementById('activityDuration').addEventListener('keypress', e => {
  if (e.key === 'Enter') addActivity();
});

document.getElementById('activities').addEventListener('click', e => {
  const subBtn = e.target.closest('.subactivity-btn');
  if (subBtn) {
    toggleActivity(subBtn.dataset.parent, subBtn.dataset.sub);
    return;
  }
  
  const btn = e.target.closest('.activity-btn');
  if (btn) {
    toggleActivity(btn.dataset.name);
  }
});

document.getElementById('editList').addEventListener('click', e => {
  if (e.target.classList.contains('save-btn')) {
    saveActivity(parseInt(e.target.dataset.index));
  } else if (e.target.classList.contains('delete-btn')) {
    deleteActivity(parseInt(e.target.dataset.index));
  } else if (e.target.classList.contains('add-sub-btn')) {
    addSubactivity(parseInt(e.target.dataset.parent));
  } else if (e.target.classList.contains('delete-sub-btn')) {
    deleteSubactivity(parseInt(e.target.dataset.parent), parseInt(e.target.dataset.sub));
  }
});

document.getElementById('editList').addEventListener('change', e => {
  if (e.target.classList.contains('sub-name') || e.target.classList.contains('sub-duration')) {
    const row = e.target.closest('.subactivity-edit-row');
    if (row) {
      saveSubactivity(parseInt(row.dataset.parentIndex), parseInt(row.dataset.subIndex));
    }
  }
});

document.getElementById('editList').addEventListener('keypress', e => {
  if (e.key === 'Enter') {
    if (e.target.classList.contains('new-sub-name') || e.target.classList.contains('new-sub-duration')) {
      const parentIndex = parseInt(e.target.dataset.parent);
      addSubactivity(parentIndex);
    }
  }
});

render();
setInterval(() => {
  if (document.querySelector('.tab.active').dataset.tab === 'activities') {
    renderActivities();
  }
}, 1000);
