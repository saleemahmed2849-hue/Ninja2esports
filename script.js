// ─────────────────────────────────────────────────────────────────────────────
//  NINJA ESPORTS – script.js
//  Vanilla JS + Firebase Realtime Database (v9 compat CDN)
// ─────────────────────────────────────────────────────────────────────────────

// ═══════════════════════════════════════════════════════════════════
//  1. FIREBASE CONFIG & INIT
// ═══════════════════════════════════════════════════════════════════
const firebaseConfig = {
  apiKey: "AIzaSyAmo6SF-YL3hWA_vqi4NZMD3UCXbGpvE-g",
  authDomain: "ninjaesports-a0b26.firebaseapp.com",
  databaseURL: "https://ninjaesports-a0b26-default-rtdb.firebaseio.com",
  projectId: "ninjaesports-a0b26",
  storageBucket: "ninjaesports-a0b26.appspot.com",
  messagingSenderId: "1017940397166",
  appId: "1:1017940397166:web:ninja-esports-app"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// ═══════════════════════════════════════════════════════════════════
//  2. STATE
// ═══════════════════════════════════════════════════════════════════
let currentUser = null;
let currentTab = 'home';
let currentMatchMode = null;
let currentMatches = [];
let matchesListener = null;
let userBalanceListener = null;
let isLoginMode = true;
let withdrawMethod = 'EasyPaisa';
let currentAdminTab = 'publish';
let headerClickCount = 0;
let headerClickTimer = null;
let adminData = {
  users: {},
  matches: {},
  payments: {},
  withdrawals: {},
  leaderboard: {}
};
let adminListeners = {};

// ═══════════════════════════════════════════════════════════════════
//  3. HELPERS
// ═══════════════════════════════════════════════════════════════════
function showToast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 0.3s'; }, 2500);
  setTimeout(() => t.remove(), 2900);
}

function hide(id) { const el = document.getElementById(id); if (el) el.classList.add('hidden'); }
function show(id) { const el = document.getElementById(id); if (el) el.classList.remove('hidden'); }
function $(id) { return document.getElementById(id); }

function sanitize(str) {
  const d = document.createElement('div');
  d.textContent = str || '';
  return d.innerHTML;
}

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleDateString('en-PK', { month: 'short', day: 'numeric', year: 'numeric' });
}

function dbSet(path, val) { return db.ref(path).set(val); }
function dbGet(path) { return db.ref(path).once('value'); }
function dbPush(path, val) { return db.ref(path).push(val); }
function dbUpdate(path, val) { return db.ref(path).update(val); }
function dbListen(path, cb) { const ref = db.ref(path); ref.on('value', snap => cb(snap.val())); return ref; }
function dbOff(ref) { if (ref) ref.off(); }

function generateId(len = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = '';
  for (let i = 0; i < len; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

function getUserKey(name, whatsapp) {
  return (name + '_' + whatsapp).toLowerCase().replace(/[^a-z0-9]/g, '_');
}

// ═══════════════════════════════════════════════════════════════════
//  4. SPLASH → AUTH
// ═══════════════════════════════════════════════════════════════════
window.addEventListener('load', () => {
  const saved = localStorage.getItem('ninja_user');
  if (saved) {
    try {
      currentUser = JSON.parse(saved);
    } catch(e) { currentUser = null; }
  }

  if (currentUser && currentUser.uid) {
    // Already logged in — skip splash entirely, go straight to home
    hide('splash');
    attachBalanceListener();
    showMainApp();
  } else {
    // Not logged in — show splash for 3 seconds then show auth
    setTimeout(() => {
      hide('splash');
      show('auth-screen');
    }, 3000);
  }
});

// ═══════════════════════════════════════════════════════════════════
//  5. AUTH
// ═══════════════════════════════════════════════════════════════════
function toggleAuthMode() {
  isLoginMode = !isLoginMode;
  $('auth-subtitle').textContent = isLoginMode ? 'Sign in to your account' : 'Create a new account';
  $('auth-submit').textContent = isLoginMode ? 'Sign In' : 'Register';
  $('auth-switch-text').textContent = isLoginMode ? "Don't have an account?" : "Already have an account?";
  $('auth-switch-link').textContent = isLoginMode ? ' Register' : ' Sign In';
  $('auth-error').classList.add('hidden');
  $('auth-error').textContent = '';
}

$('auth-submit').addEventListener('click', handleAuth);
['auth-name','auth-whatsapp','auth-password'].forEach(id => {
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') handleAuth(); });
});

async function handleAuth() {
  const name = $('auth-name').value.trim();
  const whatsapp = $('auth-whatsapp').value.trim();
  const password = $('auth-password').value.trim();
  const errEl = $('auth-error');

  if (!name || !whatsapp || !password) {
    errEl.textContent = 'All fields are required.';
    errEl.classList.remove('hidden');
    return;
  }
  if (!/^03\d{9}$/.test(whatsapp)) {
    errEl.textContent = 'WhatsApp number must be like 03XXXXXXXXX';
    errEl.classList.remove('hidden');
    return;
  }

  $('auth-submit').disabled = true;
  $('auth-submit').textContent = '...';
  errEl.classList.add('hidden');

  const uid = getUserKey(name, whatsapp);

  try {
    const snap = await dbGet('users/' + uid);
    const existing = snap.val();

    if (isLoginMode) {
      // ── LOGIN ──────────────────────────────────────────────────
      if (!existing) {
        errEl.textContent = 'No account found. Please register first.';
        errEl.classList.remove('hidden');
      } else if (existing.password !== password) {
        errEl.textContent = 'Incorrect details. Check your Name, Number, or Password.';
        errEl.classList.remove('hidden');
      } else {
        // Full account data loaded from Firebase — coins, history, all intact
        loginUser(existing);
      }
    } else {
      // ── REGISTER ───────────────────────────────────────────────
      if (existing) {
        // Account exists — if password also matches, log straight in (account recovery)
        if (existing.password === password) {
          loginUser(existing);
        } else {
          errEl.textContent = 'Account already exists. Please use Login with your password.';
          errEl.classList.remove('hidden');
        }
      } else {
        // New account — save to Firebase and log in
        const newUser = {
          uid, name, whatsapp, password,
          coins: 0,
          joinedAt: Date.now()
        };
        await dbSet('users/' + uid, newUser);
        loginUser(newUser);
      }
    }
  } catch(e) {
    errEl.textContent = 'Connection error. Try again.';
    errEl.classList.remove('hidden');
    console.error(e);
  }

  $('auth-submit').disabled = false;
  $('auth-submit').textContent = isLoginMode ? 'Sign In' : 'Register';
}

function loginUser(user) {
  currentUser = user;
  localStorage.setItem('ninja_user', JSON.stringify(user));
  hide('auth-screen');
  attachBalanceListener();
  showMainApp();
}

function handleLogout() {
  if (userBalanceListener) { dbOff(userBalanceListener); userBalanceListener = null; }
  if (matchesListener) { dbOff(matchesListener); matchesListener = null; }
  currentUser = null;
  localStorage.removeItem('ninja_user');
  hide('main-app');
  show('auth-screen');
  // reset auth form
  $('auth-name').value = '';
  $('auth-whatsapp').value = '';
  $('auth-password').value = '';
  $('auth-error').classList.add('hidden');
  isLoginMode = true;
  $('auth-subtitle').textContent = 'Sign in to your account';
  $('auth-submit').textContent = 'Sign In';
  $('auth-switch-text').textContent = "Don't have an account?";
  $('auth-switch-link').textContent = ' Register';
}

function attachBalanceListener() {
  if (!currentUser) return;
  if (userBalanceListener) dbOff(userBalanceListener);
  userBalanceListener = dbListen('users/' + currentUser.uid, userData => {
    if (!userData) return;
    currentUser = { ...currentUser, ...userData };
    localStorage.setItem('ninja_user', JSON.stringify(currentUser));
    const coins = currentUser.coins || 0;
    $('header-coins').textContent = '🪙 ' + coins;
    $('wallet-coins').textContent = coins;
    $('profile-coins').textContent = '🪙 ' + coins + ' Coins';
  });
}

// ═══════════════════════════════════════════════════════════════════
//  6. MAIN APP
// ═══════════════════════════════════════════════════════════════════
function showMainApp() {
  show('main-app');
  switchTab('home');
  setupHeaderAdmin();
}

function switchTab(tab) {
  const tabs = ['home', 'wallet', 'leaderboard', 'profile'];
  tabs.forEach(t => {
    const el = $('tab-' + t);
    const nav = $('nav-' + t);
    if (el) el.classList.add('hidden');
    if (nav) nav.classList.remove('active');
  });
  hide('tab-match-list');
  currentTab = tab;
  show('tab-' + tab);
  if ($('nav-' + tab)) $('nav-' + tab).classList.add('active');

  if (tab === 'leaderboard') loadLeaderboard();
  if (tab === 'profile') loadProfile();
  if (tab === 'wallet') {
    const coins = currentUser ? (currentUser.coins || 0) : 0;
    $('wallet-coins').textContent = coins;
  }
}

// ═══════════════════════════════════════════════════════════════════
//  7. MATCH LIST
// ═══════════════════════════════════════════════════════════════════
function openMatchList(mode) {
  currentMatchMode = mode;
  const labels = {
    BR_SOLO: 'BR SOLO', CS_2V2: 'CS 2V2',
    BR_2V2: 'BR 2V2', LONEWOLF_2V2: 'LONEWOLF 2V2'
  };
  $('match-list-title').textContent = labels[mode] || mode;
  hide('tab-home');
  show('tab-match-list');
  $('match-list-content').innerHTML = '<div class="loading-state"><div class="loading-spinner"></div> Loading matches...</div>';

  if (matchesListener) { dbOff(matchesListener); matchesListener = null; }
  matchesListener = dbListen('matches', allMatches => {
    const filtered = [];
    if (allMatches) {
      Object.entries(allMatches).forEach(([id, m]) => {
        if (m.mode === mode) filtered.push({ ...m, id });
      });
    }
    currentMatches = filtered;
    $('match-list-count').textContent = filtered.length + ' match' + (filtered.length !== 1 ? 'es' : '');
    renderMatchList(filtered);
  });
}

function closeMatchList() {
  if (matchesListener) { dbOff(matchesListener); matchesListener = null; }
  hide('tab-match-list');
  show('tab-home');
  currentMatchMode = null;
}

function renderMatchList(matches) {
  const container = $('match-list-content');
  if (!matches || matches.length === 0) {
    container.innerHTML = `<div class="empty-state"><div class="empty-state-icon">🎮</div><div class="empty-state-text">No matches available right now.<br>Check back soon!</div></div>`;
    return;
  }
  container.innerHTML = '';
  matches.forEach(match => {
    container.appendChild(buildMatchCard(match));
  });
}

function buildMatchCard(match) {
  const joined = match.joined ? Object.keys(match.joined).length : 0;
  const pct = match.limit ? Math.round((joined / match.limit) * 100) : 0;
  const isJoined = currentUser && match.joined && match.joined[currentUser.uid];
  const statusLabel = match.status === 'open' ? 'Entry Open' : match.status === 'full' ? 'Full' : 'Started';
  const statusClass = match.status === 'open' ? 'status-open' : match.status === 'full' ? 'status-full' : 'status-started';

  const card = document.createElement('div');
  card.className = 'match-card';
  card.id = 'match-card-' + match.id;

  let roomHTML = '';
  if (isJoined && match.roomId) {
    roomHTML = `
      <div class="match-room-info">
        <div class="match-room-credentials">
          <div class="room-detail">
            <span class="room-detail-label">Room ID</span>
            <span class="room-detail-value">${sanitize(match.roomId)}</span>
          </div>
          <div class="room-detail">
            <span class="room-detail-label">Password</span>
            <span class="room-detail-value">${sanitize(match.roomPass || '—')}</span>
          </div>
        </div>
        <div class="match-room-enter">
          <span style="font-size:14px">🎮</span>
          <span class="match-room-enter-text">ENTER IN FREE FIRE NOW</span>
        </div>
      </div>`;
  }

  let actionHTML = '';
  if (!isJoined && match.status === 'open') {
    actionHTML = `<button class="btn btn-gold btn-full" onclick="handleJoinClick('${match.id}')">Join Now →</button>`;
  } else if (!isJoined) {
    actionHTML = `<button class="btn btn-outline-white btn-full" disabled>${match.status === 'full' ? 'Match Full' : 'Match Started'}</button>`;
  } else {
    actionHTML = `<button class="btn btn-outline-gold btn-full" disabled>✓ Already Joined</button>`;
  }

  card.innerHTML = `
    <div class="match-card-inner">
      <div class="match-card-header">
        <div style="display:flex;align-items:center;gap:8px">
          <div class="match-id">#${(match.id || '').slice(-6).toUpperCase()}</div>
          ${isJoined ? '<div class="joined-badge">✓ Joined</div>' : ''}
        </div>
        <div class="match-status-badge ${statusClass}">${statusLabel}</div>
      </div>
      <div class="match-divider"></div>
      <div class="match-info-grid">
        <div class="match-info-item">
          <span class="match-info-label">Entry Fee</span>
          <span class="match-info-value gold">🪙 ${match.fee}</span>
        </div>
        <div class="match-info-item">
          <span class="match-info-label">Prize Pool</span>
          <span class="match-info-value gold">🏆 ${match.prize}</span>
        </div>
        <div class="match-info-item">
          <span class="match-info-label">Time</span>
          <span class="match-info-value" style="font-size:11px">${sanitize(match.time || '—')}</span>
        </div>
      </div>
      <div class="match-players">
        <span class="match-players-text">${joined}/${match.limit}</span>
        <div class="match-players-bar"><div class="match-players-fill" style="width:${pct}%"></div></div>
        <span class="match-players-text">Players</span>
      </div>
      ${roomHTML}
      ${actionHTML}
    </div>`;

  return card;
}

// ─── Join flow ────────────────────────────────────
function handleJoinClick(matchId) {
  const match = currentMatches.find(m => m.id === matchId);
  if (!match) return;
  const coins = currentUser ? (currentUser.coins || 0) : 0;

  if (coins < match.fee) {
    openConfirmModal(
      '⚠️ Insufficient Coins',
      `You need 🪙 ${match.fee} coins to join but only have 🪙 ${coins}. Please deposit first.`,
      null, null, true
    );
    return;
  }

  openConfirmModal(
    '⚔️ Join Match',
    `Entry fee: 🪙 ${match.fee} coins\nPrize pool: 🏆 ${match.prize}\n\nAre you sure you want to join?`,
    'Confirm Join',
    () => openJoinForm(match)
  );
}

let pendingJoinMatch = null;

function openJoinForm(match) {
  pendingJoinMatch = match;
  const isSolo = match.mode === 'BR_SOLO';
  showModal(`
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="modal-title">📋 Player Details</div>
      <p style="font-size:13px;color:var(--text-muted)">Provide your Free Fire details to join this match.</p>
      <div class="form-group">
        <label class="form-label">FF Name</label>
        <input id="ff-name" class="form-input" placeholder="Your Free Fire username" />
      </div>
      <div class="form-group">
        <label class="form-label">FF UID</label>
        <input id="ff-uid" class="form-input" placeholder="Your Free Fire UID" type="number" />
      </div>
      ${!isSolo ? `
      <div class="form-group">
        <label class="form-label">Teammate FF Name</label>
        <input id="ff-name2" class="form-input" placeholder="Teammate's Free Fire username" />
      </div>
      <div class="form-group">
        <label class="form-label">Teammate FF UID</label>
        <input id="ff-uid2" class="form-input" placeholder="Teammate's UID" type="number" />
      </div>` : ''}
      <div id="join-form-error" class="error-msg hidden"></div>
      <button class="btn btn-gold btn-full" onclick="submitJoin()">Confirm & Pay 🪙 ${match.fee}</button>
      <button class="btn btn-outline-white btn-full" onclick="closeModal()">Cancel</button>
    </div>
  `);
}

async function submitJoin() {
  const match = pendingJoinMatch;
  if (!match || !currentUser) return;

  const ffName = $('ff-name') ? $('ff-name').value.trim() : '';
  const ffUid = $('ff-uid') ? $('ff-uid').value.trim() : '';
  const errEl = $('join-form-error');

  if (!ffName || !ffUid) {
    errEl.textContent = 'Please fill in your FF Name and UID.';
    errEl.classList.remove('hidden');
    return;
  }

  errEl.classList.add('hidden');

  // Re-check balance
  const snap = await dbGet('users/' + currentUser.uid + '/coins');
  const latestCoins = snap.val() || 0;
  if (latestCoins < match.fee) {
    errEl.textContent = 'Insufficient coins. Please deposit first.';
    errEl.classList.remove('hidden');
    return;
  }

  // Re-check match status
  const mSnap = await dbGet('matches/' + match.id);
  const latestMatch = mSnap.val();
  if (!latestMatch || latestMatch.status !== 'open') {
    errEl.textContent = 'This match is no longer open.';
    errEl.classList.remove('hidden');
    return;
  }

  const isSolo = match.mode === 'BR_SOLO';
  const ffName2 = !isSolo && $('ff-name2') ? $('ff-name2').value.trim() : null;
  const ffUid2 = !isSolo && $('ff-uid2') ? $('ff-uid2').value.trim() : null;

  const playerData = { ffName, ffUid, joinedAt: Date.now() };
  if (!isSolo && ffName2 && ffUid2) { playerData.ffName2 = ffName2; playerData.ffUid2 = ffUid2; }

  try {
    // Deduct coins
    await dbUpdate('users/' + currentUser.uid, { coins: latestCoins - match.fee });
    // Record in match
    await dbSet('matches/' + match.id + '/joined/' + currentUser.uid, playerData);

    // Check if match is now full
    const joinedSnap = await dbGet('matches/' + match.id + '/joined');
    const joinedCount = joinedSnap.val() ? Object.keys(joinedSnap.val()).length : 0;
    if (joinedCount >= latestMatch.limit) {
      await dbSet('matches/' + match.id + '/status', 'full');
    }

    // Add to tournament history
    await dbPush('users/' + currentUser.uid + '/history', {
      type: 'tournament',
      matchId: match.id,
      mode: match.mode,
      fee: match.fee,
      prize: match.prize,
      date: Date.now(),
      status: 'joined'
    });

    closeModal();
    showToast('✅ Successfully joined the match!', 'success');
  } catch (e) {
    errEl.textContent = 'Error joining match. Try again.';
    errEl.classList.remove('hidden');
    console.error(e);
  }
}

// ═══════════════════════════════════════════════════════════════════
//  8. WALLET
// ═══════════════════════════════════════════════════════════════════
function setWithdrawMethod(method) {
  withdrawMethod = method;
  $('method-ep').classList.toggle('active', method === 'EasyPaisa');
  $('method-jc').classList.toggle('active', method === 'JazzCash');
}

async function handleDeposit() {
  const pid = $('deposit-pid').value.trim().toUpperCase();
  if (!pid) { showToast('Enter a Payment ID', 'error'); return; }
  if (!currentUser) return;

  try {
    const snap = await dbGet('paymentIds/' + pid);
    const pidData = snap.val();

    if (!pidData || pidData === null) {
      showToast('Invalid or Expired Payment ID.', 'error');
      return;
    }

    const amount = typeof pidData === 'object' ? (pidData.amount || 0) : Number(pidData);
    if (!amount || amount <= 0) {
      showToast('Invalid or Expired Payment ID.', 'error');
      return;
    }

    // Delete the payment ID immediately
    await dbSet('paymentIds/' + pid, null);

    // Add coins
    const coinsSnap = await dbGet('users/' + currentUser.uid + '/coins');
    const current = coinsSnap.val() || 0;
    await dbUpdate('users/' + currentUser.uid, { coins: current + amount });

    // Record deposit history
    await dbPush('users/' + currentUser.uid + '/deposits', {
      amount, pid, date: Date.now(), status: 'success'
    });

    $('deposit-pid').value = '';
    showToast(`✅ 🪙 ${amount} coins added to your wallet!`, 'success');
  } catch (e) {
    showToast('Error processing deposit. Try again.', 'error');
    console.error(e);
  }
}

async function handleWithdraw() {
  const accountNo = $('wd-account-no').value.trim();
  const accountName = $('wd-account-name').value.trim();
  const coinsStr = $('wd-coins').value.trim();
  const amount = parseInt(coinsStr, 10);

  if (!accountNo || !accountName || !coinsStr) {
    showToast('Please fill in all fields.', 'error'); return;
  }
  if (isNaN(amount) || amount <= 0) {
    showToast('Enter a valid coin amount.', 'error'); return;
  }
  if (!currentUser) return;

  const coins = currentUser.coins || 0;
  if (coins < amount) {
    showToast(`Insufficient balance. You have 🪙 ${coins} coins.`, 'error'); return;
  }

  try {
    await dbUpdate('users/' + currentUser.uid, { coins: coins - amount });
    const ref = await dbPush('withdrawals', {
      uid: currentUser.uid,
      name: currentUser.name,
      whatsapp: currentUser.whatsapp,
      method: withdrawMethod,
      accountNo, accountName, amount,
      date: Date.now(), status: 'processing'
    });

    await dbPush('users/' + currentUser.uid + '/withdrawals', {
      method: withdrawMethod, accountNo, accountName, amount,
      date: Date.now(), status: 'processing',
      withdrawalId: ref.key
    });

    $('wd-account-no').value = '';
    $('wd-account-name').value = '';
    $('wd-coins').value = '';
    showToast('✅ Withdrawal request submitted!', 'success');
  } catch (e) {
    showToast('Error submitting withdrawal. Try again.', 'error');
    console.error(e);
  }
}

// ═══════════════════════════════════════════════════════════════════
//  9. LEADERBOARD  (Admin-entered entries only — reads /leaderboard)
// ═══════════════════════════════════════════════════════════════════
function loadLeaderboard() {
  const container = $('leaderboard-list');
  container.innerHTML = '<div class="loading-state"><div class="loading-spinner"></div> Loading...</div>';
  // Real-time listener so the board updates instantly when admin adds/removes
  if (adminListeners['leaderboard_user']) dbOff(adminListeners['leaderboard_user']);
  adminListeners['leaderboard_user'] = dbListen('leaderboard', data => {
    container.innerHTML = '';
    if (!data || Object.keys(data).length === 0) {
      container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🏆</div><div class="empty-state-text">Leaderboard is empty.<br>Win matches to appear here!</div></div>';
      return;
    }
    const sorted = Object.values(data).sort((a, b) => (b.coins || 0) - (a.coins || 0));
    sorted.forEach((e, i) => {
      const rankClass = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : 'rank-other';
      const rankLabel = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1);
      const item = document.createElement('div');
      item.className = 'leaderboard-item';
      item.innerHTML = `
        <div class="leaderboard-rank ${rankClass}">${rankLabel}</div>
        <div class="leaderboard-name">${sanitize(e.name)}</div>
        <div class="leaderboard-coins">🪙 ${e.coins || 0}</div>`;
      container.appendChild(item);
    });
  });
}

// ═══════════════════════════════════════════════════════════════════
//  10. PROFILE
// ═══════════════════════════════════════════════════════════════════
async function loadProfile() {
  if (!currentUser) return;
  $('profile-avatar').textContent = (currentUser.name || 'N')[0].toUpperCase();
  $('profile-name').textContent = currentUser.name || 'Player';
  $('profile-whatsapp').textContent = '📱 ' + (currentUser.whatsapp || '—');
  $('profile-coins').textContent = '🪙 ' + (currentUser.coins || 0) + ' Coins';

  try {
    const snap = await dbGet('users/' + currentUser.uid);
    const data = snap.val() || {};

    // Withdrawal history
    renderHistory('withdraw-history', data.withdrawals, item => `
      <div class="record-item">
        <div class="record-info">
          <div class="record-title">${sanitize(item.method)} → ${sanitize(item.accountNo)}</div>
          <div class="record-date">${fmtDate(item.date)} · ${sanitize(item.accountName || '')}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          <span style="color:var(--red);font-weight:700;font-family:'Orbitron',monospace;font-size:12px">-🪙${item.amount}</span>
          <span class="status-badge status-${item.status || 'processing'}">${item.status || 'processing'}</span>
        </div>
      </div>`);

    // Deposit history
    renderHistory('deposit-history', data.deposits, item => `
      <div class="record-item">
        <div class="record-info">
          <div class="record-title">Payment ID: ${sanitize(item.pid)}</div>
          <div class="record-date">${fmtDate(item.date)}</div>
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          <span style="color:var(--green);font-weight:700;font-family:'Orbitron',monospace;font-size:12px">+🪙${item.amount}</span>
          <span class="status-badge status-success">Success</span>
        </div>
      </div>`);

    // Tournament history
    renderHistory('tournament-history', data.history, item => {
      if (item.type === 'tournament') {
        return `<div class="record-item">
          <div class="record-info">
            <div class="record-title">${sanitize(item.mode || '')} Match</div>
            <div class="record-date">${fmtDate(item.date)}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
            <span style="color:var(--red);font-weight:700;font-family:'Orbitron',monospace;font-size:12px">-🪙${item.fee}</span>
            <span class="tag">Prize: 🏆${item.prize || '—'}</span>
          </div>
        </div>`;
      }
      return '';
    });
  } catch(e) { console.error(e); }
}

function renderHistory(containerId, data, tmpl) {
  const el = $(containerId);
  if (!data || Object.keys(data).length === 0) {
    el.innerHTML = '<div style="color:var(--text-faint);font-size:13px;padding:4px 0">No records yet.</div>';
    return;
  }
  const items = Object.values(data).reverse();
  el.innerHTML = items.map(tmpl).join('');
}

// ═══════════════════════════════════════════════════════════════════
//  11. MODAL HELPERS
// ═══════════════════════════════════════════════════════════════════
function showModal(html, center = false) {
  $('modal-content').innerHTML = html;
  const box = $('modal-box');
  box.className = 'modal' + (center ? ' center' : '');
  const overlay = $('modal-overlay');
  overlay.className = 'modal-overlay' + (center ? ' center' : '');
  show('modal-overlay');
}

function closeModal() {
  hide('modal-overlay');
  $('modal-content').innerHTML = '';
  pendingJoinMatch = null;
}

function openConfirmModal(title, desc, confirmText, onConfirm, noAction = false) {
  const descLines = desc.replace(/\n/g, '<br>');
  showModal(`
    <div class="confirm-modal">
      <div class="confirm-icon">⚔️</div>
      <div class="confirm-title">${sanitize(title)}</div>
      <div class="confirm-desc">${descLines}</div>
      ${noAction ? `<button class="btn btn-gold btn-full" onclick="closeModal()">OK</button>` : `
      <div class="confirm-actions">
        <button class="btn btn-outline-white btn-full" onclick="closeModal()">Cancel</button>
        <button class="btn btn-gold btn-full" id="confirm-btn">${sanitize(confirmText || 'Confirm')}</button>
      </div>`}
    </div>
  `, true);
  if (!noAction && onConfirm) {
    $('confirm-btn').addEventListener('click', () => { closeModal(); onConfirm(); });
  }
}

// ═══════════════════════════════════════════════════════════════════
//  12. ADMIN PANEL – 15-click trigger
// ═══════════════════════════════════════════════════════════════════
function setupHeaderAdmin() {
  const logo = $('header-logo');
  if (!logo) return;
  logo.addEventListener('click', () => {
    headerClickCount++;
    if (headerClickTimer) clearTimeout(headerClickTimer);
    headerClickTimer = setTimeout(() => { headerClickCount = 0; }, 3000);
    if (headerClickCount >= 15) {
      headerClickCount = 0;
      openAdminPanel();
    }
  });
}

function openAdminPanel() {
  show('admin-panel');
  switchAdminTab('publish');
  loadAdminUsers();
  loadAdminMatches();
  loadAdminWithdrawals();
  loadAdminPaymentIds();
  loadAdminLeaderboardData();
}

function closeAdmin() {
  hide('admin-panel');
  Object.values(adminListeners).forEach(ref => dbOff(ref));
  adminListeners = {};
}

// ─── Admin Tab Switch ─────────────────────────────
function switchAdminTab(tab) {
  currentAdminTab = tab;
  document.querySelectorAll('.admin-tab').forEach(el => el.classList.remove('active'));
  const tabs = ['publish','matches','coins','leaderboard','paymentIds','withdrawals','users'];
  const idx = tabs.indexOf(tab);
  const tabEls = document.querySelectorAll('.admin-tab');
  if (tabEls[idx]) tabEls[idx].classList.add('active');
  renderAdminTab(tab);
}

function renderAdminTab(tab) {
  const c = $('admin-content');
  c.innerHTML = '';

  if (tab === 'publish') renderAdminPublish(c);
  else if (tab === 'matches') renderAdminManageMatches(c);
  else if (tab === 'coins') renderAdminCoins(c);
  else if (tab === 'leaderboard') renderAdminLeaderboard(c);
  else if (tab === 'paymentIds') renderAdminPaymentIds(c);
  else if (tab === 'withdrawals') renderAdminWithdrawals(c);
  else if (tab === 'users') renderAdminUsers(c);
}

// ─── Publish Match ────────────────────────────────
function renderAdminPublish(c) {
  c.innerHTML = `
    <div class="admin-card">
      <div class="admin-card-title">📢 Publish New Match</div>
      <div class="form-group">
        <label class="form-label">Game Mode</label>
        <select id="pub-mode" class="admin-select">
          <option value="BR_SOLO">BR SOLO</option>
          <option value="CS_2V2">CS 2V2</option>
          <option value="BR_2V2">BR 2V2</option>
          <option value="LONEWOLF_2V2">LONEWOLF 2V2</option>
        </select>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Entry Fee (coins)</label>
          <input id="pub-fee" class="form-input" placeholder="e.g. 10" type="number" min="0" />
        </div>
        <div class="form-group">
          <label class="form-label">Max Players</label>
          <input id="pub-limit" class="form-input" placeholder="e.g. 12" type="number" min="1" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Prize Pool</label>
          <input id="pub-prize" class="form-input" placeholder="e.g. 100 coins" />
        </div>
        <div class="form-group">
          <label class="form-label">Match Time</label>
          <input id="pub-time" class="form-input" placeholder="e.g. 8:00 PM" />
        </div>
      </div>
      <div id="pub-error" class="error-msg hidden"></div>
      <button class="btn btn-gold btn-full" onclick="submitPublishMatch()">🚀 Publish Match</button>
    </div>`;
}

async function submitPublishMatch() {
  const mode = $('pub-mode').value;
  const fee = parseInt($('pub-fee').value, 10) || 0;
  const limit = parseInt($('pub-limit').value, 10) || 0;
  const prize = $('pub-prize').value.trim();
  const time = $('pub-time').value.trim();
  const errEl = $('pub-error');

  if (!mode || !limit || !time) {
    errEl.textContent = 'Mode, limit, and time are required.';
    errEl.classList.remove('hidden');
    return;
  }
  errEl.classList.add('hidden');

  try {
    await dbPush('matches', {
      mode, fee, limit, prize: prize || '—', time,
      status: 'open', createdAt: Date.now(), joined: null, roomId: null, roomPass: null
    });
    showToast('✅ Match published!', 'success');
    $('pub-fee').value = ''; $('pub-limit').value = '';
    $('pub-prize').value = ''; $('pub-time').value = '';
  } catch(e) {
    errEl.textContent = 'Failed to publish match.';
    errEl.classList.remove('hidden');
  }
}

// ─── Manage Matches ───────────────────────────────
function loadAdminMatches() {
  if (adminListeners['matches']) dbOff(adminListeners['matches']);
  adminListeners['matches'] = dbListen('matches', data => {
    adminData.matches = data || {};
    if (currentAdminTab === 'matches') renderAdminManageMatches($('admin-content'));
  });
}

function renderAdminManageMatches(c) {
  const matches = adminData.matches;
  const list = Object.entries(matches || {});

  if (list.length === 0) {
    c.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🎮</div><div class="empty-state-text">No matches yet.</div></div>';
    return;
  }

  c.innerHTML = '';
  list.reverse().forEach(([id, m]) => {
    const joined = m.joined ? Object.keys(m.joined).length : 0;
    const card = document.createElement('div');
    card.className = 'admin-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center">
        <div>
          <div class="admin-card-title">${sanitize(m.mode)} · #${id.slice(-6).toUpperCase()}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">Fee: 🪙${m.fee} · Players: ${joined}/${m.limit} · ${sanitize(m.time)}</div>
        </div>
        <span class="match-status-badge ${m.status === 'open' ? 'status-open' : m.status === 'full' ? 'status-full' : 'status-started'}">${m.status}</span>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Room ID</label>
          <input id="rid-${id}" class="form-input" value="${sanitize(m.roomId || '')}" placeholder="Set Room ID" />
        </div>
        <div class="form-group">
          <label class="form-label">Room Pass</label>
          <input id="rpass-${id}" class="form-input" value="${sanitize(m.roomPass || '')}" placeholder="Set Password" />
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-gold btn-sm" onclick="saveRoomDetails('${id}')">💾 Save Room</button>
        <button class="btn btn-outline-gold btn-sm" onclick="updateMatchStatus('${id}','started')">▶ Mark Started</button>
        <button class="btn btn-outline-white btn-sm" onclick="updateMatchStatus('${id}','open')">🔓 Re-open</button>
        <button class="btn btn-red btn-sm" onclick="deleteMatch('${id}')">🗑 Delete</button>
      </div>
      ${m.joined ? `<div class="admin-card-title" style="margin-top:4px">Joined Players (${joined})</div>
        <div class="scrollable-list">${Object.values(m.joined).map(p => `
          <div class="user-list-item">
            <div>
              <div class="user-list-name">${sanitize(p.ffName)}</div>
              <div class="user-list-phone">UID: ${sanitize(String(p.ffUid))}${p.ffName2 ? ' · Partner: ' + sanitize(p.ffName2) : ''}</div>
            </div>
          </div>`).join('')}
        </div>` : ''}`;
    c.appendChild(card);
  });
}

async function saveRoomDetails(matchId) {
  const roomId = $('rid-' + matchId) ? $('rid-' + matchId).value.trim() : '';
  const roomPass = $('rpass-' + matchId) ? $('rpass-' + matchId).value.trim() : '';
  try {
    await dbUpdate('matches/' + matchId, { roomId, roomPass });
    showToast('✅ Room details saved!', 'success');
  } catch(e) { showToast('Error saving room details.', 'error'); }
}

async function updateMatchStatus(matchId, status) {
  try {
    await dbUpdate('matches/' + matchId, { status });
    showToast('✅ Status updated!', 'success');
  } catch(e) { showToast('Error updating status.', 'error'); }
}

async function deleteMatch(matchId) {
  if (!confirm('Delete this match permanently?')) return;
  try {
    await dbSet('matches/' + matchId, null);
    showToast('Match deleted.', 'info');
  } catch(e) { showToast('Error deleting match.', 'error'); }
}

// ─── Coin Control ─────────────────────────────────
function loadAdminUsers() {
  if (adminListeners['users']) dbOff(adminListeners['users']);
  adminListeners['users'] = dbListen('users', data => {
    adminData.users = data || {};
    if (currentAdminTab === 'coins') renderAdminCoins($('admin-content'));
    if (currentAdminTab === 'users') renderAdminUsers($('admin-content'));
    if (currentAdminTab === 'leaderboard') renderAdminLeaderboard($('admin-content'));
  });
}

function renderAdminCoins(c) {
  c.innerHTML = `
    <div class="admin-card">
      <div class="admin-card-title">🔍 Search User</div>
      <div class="form-group">
        <input id="coin-search" class="form-input" placeholder="Type player name..." oninput="filterCoinUsers()" />
      </div>
      <div id="coin-user-list"></div>
    </div>`;
  filterCoinUsers();
}

function filterCoinUsers() {
  const q = $('coin-search') ? $('coin-search').value.trim().toLowerCase() : '';
  const container = $('coin-user-list');
  if (!container) return;
  const users = adminData.users;
  const matches = Object.entries(users).filter(([,u]) => {
    if (!q) return true;
    return (u.name || '').toLowerCase().includes(q);
  });

  if (matches.length === 0) {
    container.innerHTML = '<div style="color:var(--text-faint);font-size:13px;padding:8px 0">No users found.</div>';
    return;
  }
  container.innerHTML = '';
  matches.forEach(([uid, u]) => {
    const div = document.createElement('div');
    div.style.cssText = 'background:var(--dark-3);border:1px solid var(--border-dim);border-radius:8px;padding:12px;margin-bottom:8px;';
    div.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div>
          <div style="font-size:14px;font-weight:600;color:var(--text)">${sanitize(u.name)}</div>
          <div style="font-size:11px;color:var(--text-muted)">${sanitize(u.whatsapp)}</div>
        </div>
        <div style="font-family:'Orbitron',monospace;font-size:14px;color:var(--gold);font-weight:700" id="bal-${uid}">🪙 ${u.coins || 0}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <input id="coin-amt-${uid}" class="form-input" type="number" placeholder="Amount" style="flex:1;padding:8px 10px;font-size:13px" />
        <button class="btn btn-green btn-sm" onclick="adjustCoins('${uid}', 'add')">+ Add</button>
        <button class="btn btn-red btn-sm" onclick="adjustCoins('${uid}', 'deduct')">- Deduct</button>
      </div>`;
    container.appendChild(div);
  });
}

async function adjustCoins(uid, action) {
  const input = $('coin-amt-' + uid);
  const amount = parseInt(input ? input.value : '', 10);
  if (isNaN(amount) || amount <= 0) { showToast('Enter a valid amount.', 'error'); return; }

  try {
    const snap = await dbGet('users/' + uid + '/coins');
    const current = snap.val() || 0;
    const newCoins = action === 'add' ? current + amount : Math.max(0, current - amount);
    await dbUpdate('users/' + uid, { coins: newCoins });
    if ($('bal-' + uid)) $('bal-' + uid).textContent = '🪙 ' + newCoins;
    if (input) input.value = '';
    showToast(`✅ Coins ${action === 'add' ? 'added' : 'deducted'}!`, 'success');
  } catch(e) { showToast('Error updating coins.', 'error'); }
}

// ─── Admin Leaderboard ────────────────────────────
function loadAdminLeaderboardData() {
  if (adminListeners['leaderboard_admin']) dbOff(adminListeners['leaderboard_admin']);
  adminListeners['leaderboard_admin'] = dbListen('leaderboard', data => {
    adminData.leaderboard = data || {};
    if (currentAdminTab === 'leaderboard') renderAdminLeaderboard($('admin-content'));
  });
}

function renderAdminLeaderboard(c) {
  const entries = adminData.leaderboard || {};
  const sorted = Object.entries(entries).sort(([,a],[,b]) => (b.coins||0)-(a.coins||0));

  c.innerHTML = `
    <div class="admin-card">
      <div class="admin-card-title">➕ Add Leaderboard Entry</div>
      <div class="form-row">
        <div class="form-group">
          <label class="form-label">Player Name</label>
          <input id="lb-name" class="form-input" placeholder="e.g. NinjaKing" />
        </div>
        <div class="form-group">
          <label class="form-label">Winning Coins</label>
          <input id="lb-coins" class="form-input" type="number" placeholder="e.g. 500" min="0" />
        </div>
      </div>
      <button class="btn btn-gold btn-full" onclick="addLeaderboardEntry()">🏆 Add to Leaderboard</button>
    </div>
    <div class="admin-card">
      <div class="admin-card-title">📋 Current Leaderboard (${sorted.length} entries)</div>
      ${sorted.length === 0
        ? '<div style="color:var(--text-faint);font-size:13px;text-align:center;padding:8px 0">No entries yet. Add one above.</div>'
        : sorted.map(([id, e], i) => `
          <div class="info-row">
            <div style="display:flex;align-items:center;gap:10px">
              <span style="font-family:\'Orbitron\',monospace;font-size:12px;color:var(--gold)">#${i+1}</span>
              <div>
                <div style="font-size:13px;font-weight:600;color:var(--text)">${sanitize(e.name)}</div>
                <div style="font-family:\'Orbitron\',monospace;font-size:12px;color:var(--gold)">🪙 ${e.coins||0}</div>
              </div>
            </div>
            <button class="btn btn-red btn-xs" onclick="deleteLeaderboardEntry('${id}')">🗑 Delete</button>
          </div>`).join('')
      }
    </div>`;
}

async function addLeaderboardEntry() {
  const name = $('lb-name') ? $('lb-name').value.trim() : '';
  const coinsVal = $('lb-coins') ? parseInt($('lb-coins').value, 10) : 0;
  if (!name) { showToast('Enter a player name.', 'error'); return; }
  if (isNaN(coinsVal) || coinsVal < 0) { showToast('Enter a valid coin amount.', 'error'); return; }
  try {
    const id = 'lb_' + Date.now() + '_' + Math.random().toString(36).substr(2,5);
    await dbSet('leaderboard/' + id, { id, name, coins: coinsVal, addedAt: Date.now() });
    if ($('lb-name')) $('lb-name').value = '';
    if ($('lb-coins')) $('lb-coins').value = '';
    showToast('✅ Added to leaderboard!', 'success');
  } catch(e) { showToast('Error adding entry.', 'error'); }
}

async function deleteLeaderboardEntry(id) {
  if (!confirm('Remove this entry from the leaderboard?')) return;
  try {
    await dbSet('leaderboard/' + id, null);
    showToast('Entry removed.', 'info');
  } catch(e) { showToast('Error removing entry.', 'error'); }
}

// ─── Payment IDs ──────────────────────────────────
function loadAdminPaymentIds() {
  if (adminListeners['paymentIds']) dbOff(adminListeners['paymentIds']);
  adminListeners['paymentIds'] = dbListen('paymentIds', data => {
    adminData.payments = data || {};
    if (currentAdminTab === 'paymentIds') renderAdminPaymentIds($('admin-content'));
  });
}

function renderAdminPaymentIds(c) {
  const pids = adminData.payments;
  c.innerHTML = `
    <div class="admin-card">
      <div class="admin-card-title">💳 Generate Payment ID</div>
      <div class="form-group">
        <label class="form-label">Coin Amount</label>
        <input id="gen-amount" class="form-input" type="number" placeholder="e.g. 100" min="1" />
      </div>
      <button class="btn btn-gold btn-full" onclick="generatePaymentId()">⚡ Generate ID</button>
      <div id="gen-result"></div>
    </div>
    <div class="admin-card">
      <div class="admin-card-title">📋 Active Payment IDs</div>
      <div id="pid-list">${
        Object.entries(pids).length === 0
          ? '<div style="color:var(--text-faint);font-size:13px">No active payment IDs.</div>'
          : Object.entries(pids).map(([pid, data]) => {
              const amount = typeof data === 'object' ? data.amount : data;
              return `<div class="user-list-item">
                <div>
                  <div class="user-list-name">${sanitize(pid)}</div>
                  <div class="user-list-phone">🪙 ${amount} coins</div>
                </div>
                <button class="btn btn-red btn-xs" onclick="deletePaymentId('${pid}')">Delete</button>
              </div>`;
            }).join('')
      }</div>
    </div>`;
}

async function generatePaymentId() {
  const amount = parseInt($('gen-amount').value, 10);
  if (isNaN(amount) || amount <= 0) { showToast('Enter a valid amount.', 'error'); return; }
  const pid = generateId(10);
  try {
    await dbSet('paymentIds/' + pid, { amount, createdAt: Date.now() });
    $('gen-result').innerHTML = `<div class="payment-id-display">${pid}</div><div style="font-size:12px;color:var(--text-muted);text-align:center;margin-top:4px">🪙 ${amount} coins · Share with player</div>`;
    $('gen-amount').value = '';
  } catch(e) { showToast('Error generating ID.', 'error'); }
}

async function deletePaymentId(pid) {
  if (!confirm('Delete payment ID ' + pid + '?')) return;
  try {
    await dbSet('paymentIds/' + pid, null);
    showToast('Payment ID deleted.', 'info');
  } catch(e) { showToast('Error deleting.', 'error'); }
}

// ─── Withdrawals ──────────────────────────────────
function loadAdminWithdrawals() {
  if (adminListeners['withdrawals']) dbOff(adminListeners['withdrawals']);
  adminListeners['withdrawals'] = dbListen('withdrawals', data => {
    adminData.withdrawals = data || {};
    if (currentAdminTab === 'withdrawals') renderAdminWithdrawals($('admin-content'));
  });
}

function renderAdminWithdrawals(c) {
  const items = Object.entries(adminData.withdrawals || {});
  if (items.length === 0) {
    c.innerHTML = '<div class="empty-state"><div class="empty-state-icon">💵</div><div class="empty-state-text">No withdrawal requests.</div></div>';
    return;
  }
  c.innerHTML = '';
  items.reverse().forEach(([wid, w]) => {
    const card = document.createElement('div');
    card.className = 'admin-card';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start">
        <div>
          <div class="admin-card-title">${sanitize(w.name)} — ${sanitize(w.method)}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">📱 ${sanitize(w.whatsapp)} · ${fmtDate(w.date)}</div>
          <div style="font-size:12px;color:var(--text-muted)">Acct: ${sanitize(w.accountNo)} (${sanitize(w.accountName)})</div>
        </div>
        <div style="font-family:'Orbitron',monospace;color:var(--red);font-weight:700">-🪙${w.amount}</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px">
        <span class="status-badge status-${w.status || 'processing'}">${w.status || 'processing'}</span>
        ${w.status === 'processing' ? `
          <button class="btn btn-green btn-xs" onclick="updateWithdrawal('${wid}', '${w.uid}', 'success')">✅ Mark Paid</button>
          <button class="btn btn-red btn-xs" onclick="updateWithdrawal('${wid}', '${w.uid}', 'failed')">❌ Reject</button>` : ''}
      </div>`;
    c.appendChild(card);
  });
}

async function updateWithdrawal(wid, uid, status) {
  try {
    await dbUpdate('withdrawals/' + wid, { status });
    // Find user withdrawal record and update status
    const snap = await dbGet('users/' + uid + '/withdrawals');
    const userWds = snap.val() || {};
    const matchKey = Object.entries(userWds).find(([,w]) => w.withdrawalId === wid);
    if (matchKey) {
      await dbUpdate('users/' + uid + '/withdrawals/' + matchKey[0], { status });
    }
    showToast('✅ Withdrawal updated!', 'success');
  } catch(e) { showToast('Error updating withdrawal.', 'error'); }
}

// ─── Users ────────────────────────────────────────
function renderAdminUsers(c) {
  const users = Object.entries(adminData.users || {});
  if (users.length === 0) {
    c.innerHTML = '<div class="empty-state"><div class="empty-state-icon">👥</div><div class="empty-state-text">No users yet.</div></div>';
    return;
  }
  c.innerHTML = `<div class="admin-card"><div class="admin-card-title">👥 All Users (${users.length})</div>${
    users.map(([uid, u]) => `<div class="user-list-item">
      <div>
        <div class="user-list-name">${sanitize(u.name)}</div>
        <div class="user-list-phone">📱 ${sanitize(u.whatsapp)} · Joined: ${fmtDate(u.joinedAt)}</div>
      </div>
      <div style="font-family:'Orbitron',monospace;color:var(--gold);font-size:13px;font-weight:700">🪙${u.coins||0}</div>
    </div>`).join('')
  }</div>`;
}
