const socket = io();

const roomModal = document.getElementById('room-modal');
const roomNameInput = document.getElementById('room-name-input');
const roomPassInput = document.getElementById('room-pass-input');
const roomModeSelect = document.getElementById('room-mode-select');
const roomTargetSelect = document.getElementById('room-target-select');
const createRoomBtn = document.getElementById('create-room-btn');
const roomsListEl = document.getElementById('rooms-list');
const roomStatusMsg = document.getElementById('room-status-msg');

const passwordModal = document.getElementById('password-modal');
const passwordModalTitle = document.getElementById('password-modal-title');
const joinPassInput = document.getElementById('join-pass-input');
const cancelPassBtn = document.getElementById('cancel-pass-btn');
const confirmPassBtn = document.getElementById('confirm-pass-btn');
const passwordStatusMsg = document.getElementById('password-status-msg');

const seatModal = document.getElementById('seat-modal');
const seatModalRoomTitle = document.getElementById('seat-modal-room-title');
const nameInput = document.getElementById('name-input');
const seatPickBtns = document.querySelectorAll('.seat-pick-btn');
const joinSpectatorBtn = document.getElementById('join-spectator-btn');
const backToRoomsBtn = document.getElementById('back-to-rooms-btn');
const statusMsg = document.getElementById('status-msg');

const scoreModal = document.getElementById('score-modal');
const scoreModalBody = document.getElementById('score-modal-body');
const openScoreBtn = document.getElementById('open-score-btn');
const closeScoreBtn = document.getElementById('close-score-btn');

const dealOverlay = document.getElementById('deal-overlay');
const dealDeckStage = document.getElementById('deal-deck-stage');

const slamOverlay = document.getElementById('slam-overlay');
const slamBanner = document.getElementById('slam-banner');
const slamTitle = document.getElementById('slam-title');
const slamSub = document.getElementById('slam-sub');
const tableApp = document.getElementById('table-app');

const slotEls = {
  1: document.getElementById('seat-slot-1'),
  2: document.getElementById('seat-slot-2'),
  3: document.getElementById('seat-slot-3'),
  4: document.getElementById('seat-slot-4')
};

const roomBadgeEl = document.getElementById('room-badge');
const playerCountEl = document.getElementById('player-count');
const spectatorCountEl = document.getElementById('spectator-count');
const targetScoreBadgeEl = document.getElementById('target-score-badge');
const modeSelect = document.getElementById('mode-select');
const startGameBtn = document.getElementById('start-game-btn');
const leaveRoomBtn = document.getElementById('leave-room-btn');
const trumpBadge = document.getElementById('trump-badge');
const centerTrumpBanner = document.getElementById('center-trump-banner');
const toastBar = document.getElementById('toast-bar');
const bidPanel = document.getElementById('bid-panel');
const bidSubInfo = document.getElementById('bid-sub-info');
const passBidBtn = document.getElementById('pass-bid-btn');
const bidNumBtns = document.querySelectorAll('.bid-num-btn');
const trumpPanel = document.getElementById('trump-panel');
const trumpBtns = document.querySelectorAll('.trump-big-btn');
const openGiftBtn = document.getElementById('open-gift-btn');
const closeGiftBtn = document.getElementById('close-gift-btn');
const giftPopover = document.getElementById('gift-popover');
const giftTargetSelect = document.getElementById('gift-target-select');
const giftBtns = document.querySelectorAll('.gift-btn');
const trickArea = document.getElementById('trick-area');
const turnIndicator = document.getElementById('turn-indicator');
const handCountEl = document.getElementById('hand-count');
const handCardsEl = document.getElementById('hand-cards');
const toggleCamBtn = document.getElementById('toggle-cam-btn');
const toggleMicBtn = document.getElementById('toggle-mic-btn');

const rtcConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

const SUIT_SYMBOLS = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣'
};

const SUIT_NAMES = {
  spades: 'Maça',
  hearts: 'Kupa',
  diamonds: 'Karo',
  clubs: 'Sinek'
};

const MODE_LABELS = {
  'paired-closed': 'Eşli Kapalı',
  auction: 'İhaleli',
  spades: 'Koz Maça'
};

const TOP_ROW_ORDER = {
  clubs: 0,
  hearts: 1
};

const BOTTOM_ROW_ORDER = {
  diamonds: 0,
  spades: 1
};

let localStream = null;
let selfId = null;
let selfSeat = null;
let isSpectator = false;
let hostId = null;
let currentRoomId = null;
let currentRoomName = '';
let pendingPasswordRoom = null;
let camEnabled = true;
let micEnabled = true;

let roomsList = [];
let seatsState = [];
let spectatorsState = [];
let remoteStreamsById = new Map();
let myHand = [];
let currentTurnSeat = null;
let currentMode = 'paired-closed';
let targetScore = 101;
let currentTrump = null;
let currentPhase = 'lobby';
let currentTrick = [];
let isCollectingTrick = false;
let collectTrickTimer = null;
let highestBid = 0;
let highestBidderSeat = null;
let hasAnyBid = false;
let contractTeam = null;
let contractTarget = 0;
let tricksWonBySeat = { 1: 0, 2: 0, 3: 0, 4: 0 };
let latestScores = { teamA: 0, teamB: 0, soloBySeat: { 1: 0, 2: 0, 3: 0, 4: 0 } };
let activeGiftBySeat = { 1: null, 2: null, 3: null, 4: null };
let activeCatTeaBySeat = { 1: null, 2: null, 3: null, 4: null };
const catTeaTimersBySeat = {};

const peerConnections = new Map();
const pendingCandidatesById = new Map();
const iceStateById = new Map();
const makingOfferById = new Map();

function isCurrentUserHost() {
  return Boolean(selfId && hostId && selfId === hostId);
}

function setGiftPopoverOpen(open) {
  if (!giftPopover) return;
  giftPopover.classList.toggle('hidden', !open);
  giftPopover.style.display = open ? 'block' : 'none';
}

function isGiftPopoverOpen() {
  if (!giftPopover) return false;
  if (giftPopover.style.display) {
    return giftPopover.style.display !== 'none';
  }
  return !giftPopover.classList.contains('hidden');
}

const hostCatControls = (() => {
  const anchor = openGiftBtn?.parentElement || document.querySelector('.controls-bar') || tableApp;
  if (!anchor) return { wrapper: null, btn: null, popover: null, select: null, setOpen: () => {}, isOpen: () => false };

  const wrapper = document.createElement('div');
  wrapper.id = 'host-cat-tea-wrapper';
  wrapper.style.cssText = 'position:relative;display:none;align-items:center;z-index:40;';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'host-cat-tea-btn';
  btn.className = 'btn-glow';
  btn.textContent = '🐱☕ Çaylı Kedi';
  btn.title = 'Sadece masa sahibi: Seçilen oyuncunun önüne çay tutan dans eden kedi koy';

  const popover = document.createElement('div');
  popover.id = 'host-cat-tea-popover';
  popover.style.cssText =
    'position:fixed;bottom:82px;right:16px;z-index:9999;min-width:225px;background:rgba(12,24,18,0.98);border:1px solid rgba(255,209,102,0.75);border-radius:12px;padding:10px;box-shadow:0 12px 28px rgba(0,0,0,0.65);display:none;flex-direction:column;gap:8px;';

  const setOpen = (open) => {
    popover.style.display = open ? 'flex' : 'none';
  };

  const isOpen = () => popover.style.display === 'flex';

  const title = document.createElement('div');
  title.style.cssText = 'font-size:12px;font-weight:700;color:#ffd166;';
  title.textContent = 'Kimin önüne çaylı kedi gelsin?';

  const select = document.createElement('select');
  select.id = 'host-cat-tea-target';
  select.style.cssText =
    'padding:6px 8px;border-radius:8px;background:#09130e;color:#fff;border:1px solid rgba(255,255,255,0.2);font-size:12px;';

  const sendBtn = document.createElement('button');
  sendBtn.type = 'button';
  sendBtn.className = 'btn-glow';
  sendBtn.textContent = 'Kediyi Sal (4.5sn)';

  sendBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!isCurrentUserHost()) {
      showToast('Bu şakayı sadece masa sahibi yapabilir.');
      setOpen(false);
      return;
    }
    const targetSeat = Number(select.value);
    if (!targetSeat) {
      showToast('Masada kedi koyulacak başka bir oyuncu yok.');
      return;
    }
    socket.emit('trigger-cat-tea', { toSeat: targetSeat });
    setOpen(false);
  });

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isCurrentUserHost()) {
      setOpen(false);
      return;
    }
    setGiftPopoverOpen(false);
    syncCatTeaTargetDropdown();
    setOpen(!isOpen());
  });

  popover.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  popover.appendChild(title);
  popover.appendChild(select);
  popover.appendChild(sendBtn);
  wrapper.appendChild(btn);
  wrapper.appendChild(popover);

  if (openGiftBtn && openGiftBtn.parentElement) {
    openGiftBtn.parentElement.insertBefore(wrapper, openGiftBtn.nextSibling);
  } else {
    anchor.appendChild(wrapper);
  }

  return { wrapper, btn, popover, select, setOpen, isOpen };
})();

document.addEventListener('click', (e) => {
  if (isGiftPopoverOpen() && giftPopover && !giftPopover.contains(e.target) && e.target !== openGiftBtn) {
    setGiftPopoverOpen(false);
  }
  if (
    hostCatControls.isOpen() &&
    hostCatControls.popover &&
    !hostCatControls.popover.contains(e.target) &&
    e.target !== hostCatControls.btn
  ) {
    hostCatControls.setOpen(false);
  }
});

function getDancingTeaCatSvg() {
  return `
    <svg class="cat-tea-svg" viewBox="0 0 80 80">
      <polygon points="22,30 17,12 33,23" fill="#f4a261" stroke="#5c2c0c" stroke-width="2" />
      <polygon points="58,30 63,12 47,23" fill="#f4a261" stroke="#5c2c0c" stroke-width="2" />
      <polygon points="23,27 20,16 30,23" fill="#ffcad4" />
      <polygon points="57,27 60,16 50,23" fill="#ffcad4" />
      <ellipse cx="40" cy="34" rx="20" ry="16" fill="#f4a261" stroke="#5c2c0c" stroke-width="2" />
      <ellipse cx="40" cy="56" rx="15" ry="13" fill="#f4a261" stroke="#5c2c0c" stroke-width="2" />
      <ellipse cx="40" cy="57" rx="9" ry="8" fill="#ffe8d6" />
      <circle cx="33" cy="33" r="2.7" fill="#1e1b18" />
      <circle cx="47" cy="33" r="2.7" fill="#1e1b18" />
      <polygon points="40,36 37,39 43,39" fill="#e76f51" />
      <path d="M25,36 L15,34 M25,40 L15,41 M55,36 L65,34 M55,40 L65,41" stroke="#5c2c0c" stroke-width="1.6" stroke-linecap="round" />
      <ellipse cx="31" cy="70" rx="6" ry="3.5" fill="#e76f51" stroke="#5c2c0c" stroke-width="1.6" />
      <ellipse cx="49" cy="69" rx="6" ry="3.5" fill="#e76f51" stroke="#5c2c0c" stroke-width="1.6" />
      <path d="M53,45 H67 L65,58 C64.5,60 55.5,60 55,58 Z" fill="#d62828" stroke="#ffd166" stroke-width="1.6" />
      <path d="M67,48 Q71,48 71,52 Q71,55 66,55" fill="none" stroke="#ffd166" stroke-width="1.6" />
      <path d="M57,41 Q55,37 58,34 M62,41 Q64,37 61,34" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.85" />
    </svg>
  `;
}

function syncCatTeaTargetDropdown() {
  const select = hostCatControls.select;
  if (!select) return;
  const prev = select.value;
  select.innerHTML = '';

  const candidates = seatsState.filter((s) => s.occupied && s.playerId !== selfId);
  if (candidates.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Başka oyuncu yok';
    select.appendChild(opt);
    select.disabled = true;
    return;
  }

  select.disabled = false;
  candidates.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = String(s.seat);
    opt.textContent = `${s.name} (Koltuk ${s.seat})`;
    select.appendChild(opt);
  });

  if (candidates.some((s) => String(s.seat) === prev)) {
    select.value = prev;
  }
}

function clearAllCatTeaTimers() {
  Object.keys(catTeaTimersBySeat).forEach((k) => {
    clearTimeout(catTeaTimersBySeat[k]);
    delete catTeaTimersBySeat[k];
  });
  activeCatTeaBySeat = { 1: null, 2: null, 3: null, 4: null };
}

function showCatTeaOnSeat(seatNum, fromName, durationMs = 4500) {
  if (!seatNum) return;
  if (catTeaTimersBySeat[seatNum]) {
    clearTimeout(catTeaTimersBySeat[seatNum]);
  }
  activeCatTeaBySeat[seatNum] = { fromName };
  renderSeats();

  catTeaTimersBySeat[seatNum] = setTimeout(() => {
    activeCatTeaBySeat[seatNum] = null;
    delete catTeaTimersBySeat[seatNum];
    renderSeats();
  }, durationMs);
}

function isRedSuit(suit) {
  return suit === 'hearts' || suit === 'diamonds';
}

function getValidatedPlayerName() {
  const rawName = (nameInput?.value || '').trim();
  if (!rawName) {
    statusMsg.textContent = 'Lütfen adını gir; isim alanı boş bırakılamaz.';
    nameInput?.focus();
    return null;
  }
  statusMsg.textContent = '';
  return rawName;
}

function splitHandIntoTwoRows(cards) {
  const topRow = cards
    .filter((c) => c.suit === 'clubs' || c.suit === 'hearts')
    .sort((a, b) => {
      const sDiff = (TOP_ROW_ORDER[a.suit] ?? 9) - (TOP_ROW_ORDER[b.suit] ?? 9);
      if (sDiff !== 0) return sDiff;
      return b.rank - a.rank;
    });

  const bottomRow = cards
    .filter((c) => c.suit === 'diamonds' || c.suit === 'spades')
    .sort((a, b) => {
      const sDiff = (BOTTOM_ROW_ORDER[a.suit] ?? 9) - (BOTTOM_ROW_ORDER[b.suit] ?? 9);
      if (sDiff !== 0) return sDiff;
      return b.rank - a.rank;
    });

  return { topRow, bottomRow };
}

// 0: Alt (Kendi koltuğu), 1: Sağ (Sağdaki koltuk), 2: Üst (Karşı koltuk), 3: Sol (Solundaki koltuk)
function getVisualSlotBySeat(seatNum) {
  const anchorSeat = selfSeat || 1;
  const offset = (seatNum - anchorSeat + 4) % 4;
  const mapByOffset = {
    0: 3,
    1: 4,
    2: 1,
    3: 2
  };
  return mapByOffset[offset] || seatNum;
}

function triggerDealAnimation() {
  if (!dealOverlay || !dealDeckStage) return;
  dealDeckStage.innerHTML = '';
  dealOverlay.classList.remove('hidden');

  const targets = [
    { x: 0, y: -210, rot: -14 },
    { x: 170, y: -30, rot: 26 },
    { x: 0, y: 210, rot: 12 },
    { x: -170, y: -30, rot: -26 }
  ];

  const cardCount = 16;
  for (let i = 0; i < cardCount; i++) {
    const t = targets[i % targets.length];
    const el = document.createElement('div');
    el.className = 'dealing-card';
    el.style.setProperty('--deal-x', `${t.x}px`);
    el.style.setProperty('--deal-y', `${t.y}px`);
    el.style.setProperty('--deal-rot', `${t.rot}deg`);
    el.style.animationDelay = `${i * 42}ms`;
    dealDeckStage.appendChild(el);
  }

  clearTimeout(triggerDealAnimation._timer);
  triggerDealAnimation._timer = setTimeout(() => {
    dealOverlay.classList.add('hidden');
    dealDeckStage.innerHTML = '';
  }, cardCount * 42 + 680);
}

function getAnimatedGiftSvg(giftId) {
  if (giftId === 'tea') {
    return `
      <svg class="gift-svg" viewBox="0 0 40 40">
        <path class="gift-steam-line" d="M14 11 Q12 7 15 4" />
        <path class="gift-steam-line delay-1" d="M20 11 Q22 7 19 4" />
        <path class="gift-steam-line delay-2" d="M26 11 Q24 7 27 4" />
        <path d="M13 15 H27 L25 27 C24.5 29.5 15.5 29.5 15 27 Z" fill="#c83228" stroke="#ffd166" stroke-width="1.3" />
        <ellipse cx="20" cy="31" rx="10" ry="2.2" fill="#e6ecf0" opacity="0.9" />
      </svg>
    `;
  }
  if (giftId === 'coffee') {
    return `
      <svg class="gift-svg" viewBox="0 0 40 40">
        <path class="gift-steam-line" d="M14 12 Q12 8 15 5" />
        <path class="gift-steam-line delay-2" d="M21 12 Q23 8 20 5" />
        <path d="M10 15 H26 V22 C26 26.5 22.5 29 18 29 C13.5 29 10 26.5 10 22 Z" fill="#f7f9fb" stroke="#cbd5e1" stroke-width="1.2" />
        <ellipse cx="18" cy="15.5" rx="7.2" ry="2.1" fill="#6f4428" />
        <ellipse cx="19" cy="31.2" rx="11.5" ry="2.2" fill="#e2e8f0" opacity="0.9" />
      </svg>
    `;
  }
  return `
    <svg class="gift-svg gift-zurna-anim" viewBox="0 0 40 40">
      <g transform="rotate(-28 20 20)">
        <rect x="8" y="14" width="24" height="12" rx="5" fill="#f3c677" stroke="#b67b28" stroke-width="1.4" />
        <path d="M12 14.8 H28 V18 H12 Z" fill="#d9534f" opacity="0.85" />
        <path d="M13 22 H27 V25.2 H13 Z" fill="#4aa95b" opacity="0.85" />
      </g>
    </svg>
  `;
}

function resetPeerConnections() {
  for (const pc of peerConnections.values()) {
    try {
      pc.close();
    } catch (_) {}
  }
  peerConnections.clear();
  pendingCandidatesById.clear();
  iceStateById.clear();
  makingOfferById.clear();
  remoteStreamsById.clear();
}

function clearTrickCollectTimer() {
  if (collectTrickTimer) {
    clearTimeout(collectTrickTimer);
    collectTrickTimer = null;
  }
}

function clearTrickGifts() {
  activeGiftBySeat = { 1: null, 2: null, 3: null, 4: null };
}

function showToast(message) {
  toastBar.textContent = message;
  toastBar.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastBar.classList.add('hidden');
  }, 3800);
}

function updateHostAndSpectatorControls() {
  const amIHost = isCurrentUserHost();
  const canHostTriggerCat = amIHost && !isSpectator;
  const occupiedCount = seatsState.filter((s) => s.occupied).length;

  startGameBtn.classList.toggle('hidden', !amIHost);
  startGameBtn.disabled = !amIHost || isSpectator || occupiedCount < 4;
  modeSelect.disabled = !amIHost || isSpectator;

  if (hostCatControls.wrapper) {
    hostCatControls.wrapper.style.display = canHostTriggerCat ? 'inline-flex' : 'none';
  }
  if (!canHostTriggerCat && hostCatControls.setOpen) {
    hostCatControls.setOpen(false);
  }

  if (spectatorCountEl) {
    spectatorCountEl.textContent = `👀 ${spectatorsState.length}`;
  }
  if (targetScoreBadgeEl) {
    targetScoreBadgeEl.textContent = `Hedef: ${targetScore}`;
  }
  if (roomBadgeEl) {
    roomBadgeEl.textContent = currentRoomName
      ? `${currentRoomName}${isSpectator ? ' • İzleyici' : amIHost ? ' • Kurucu' : ''}`
      : 'Masa';
  }
}

function renderRoomsList() {
  if (!roomsListEl) return;
  roomsListEl.innerHTML = '';

  if (!roomsList || roomsList.length === 0) {
    roomsListEl.innerHTML =
      '<div class="rooms-empty">Henüz açık masa yok. Yukarıdan yeni masa oluştur.</div>';
    return;
  }

  roomsList.forEach((room) => {
    const row = document.createElement('div');
    row.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(8,17,13,0.75);border:1px solid rgba(255,255,255,0.12);border-radius:10px;padding:10px 12px;';

    const info = document.createElement('div');
    info.style.cssText = 'min-width:0;flex:1;';
    const lockIcon = room.hasPassword ? '🔒 ' : '🔓 ';
    const modeText = MODE_LABELS[room.mode] || room.mode;
    const goalText = room.targetScore ? ` • Bitiş: ${room.targetScore}` : '';
    info.innerHTML = `
      <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${lockIcon}${room.name}</div>
      <div style="font-size:11px;color:#b7d1c3;">${modeText}${goalText} • Oyuncu: ${room.playerCount}/${room.maxPlayers} • İzleyici: ${room.spectatorCount}</div>
    `;

    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = 'btn-glow';
    joinBtn.textContent = 'Katıl';
    joinBtn.addEventListener('click', () => {
      roomStatusMsg.textContent = '';
      if (room.hasPassword) {
        pendingPasswordRoom = room;
        passwordModalTitle.textContent = `${room.name} • Şifre Gir`;
        joinPassInput.value = '';
        passwordStatusMsg.textContent = '';
        passwordModal.classList.remove('hidden');
        joinPassInput.focus();
      } else {
        socket.emit('join-room', { roomId: room.id, password: '' });
      }
    });

    row.appendChild(info);
    row.appendChild(joinBtn);
    roomsListEl.appendChild(row);
  });
}

function formatCardShort(card) {
  if (!card) return '';
  return `${formatRank(card.rank)}${SUIT_SYMBOLS[card.suit] || ''}`;
}

function triggerSlamAnimation({ attackerName, victimName, victimCard, trumpCard }) {
  const trumpText = formatCardShort(trumpCard) || 'KOZ';
  const victimText = formatCardShort(victimCard) || 'eli';

  slamTitle.textContent = `Ahahaha Pattttlattım seni ${victimName}!`;
  slamSub.textContent = `${attackerName} (${trumpText}) • ${victimText} elini aldı!`;

  slamOverlay.classList.remove('hidden');
  slamBanner.style.animation = 'none';
  void slamBanner.offsetWidth;
  slamBanner.style.animation = 'slamPopShake 2.3s cubic-bezier(0.2, 0.9, 0.25, 1) forwards';

  clearTimeout(triggerSlamAnimation._timer);
  triggerSlamAnimation._timer = setTimeout(() => {
    slamOverlay.classList.add('hidden');
  }, 2350);
}

function getSeatName(seat) {
  const found = seatsState.find((s) => s.seat === seat);
  return found && found.name ? found.name : `Koltuk ${seat}`;
}

function syncGiftTargetDropdown() {
  if (!giftTargetSelect) return;
  const previousValue = giftTargetSelect.value;
  giftTargetSelect.innerHTML = '';

  const candidates = seatsState.filter((s) => s.occupied && s.seat !== selfSeat);
  if (candidates.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Alıcı yok';
    giftTargetSelect.appendChild(opt);
    giftTargetSelect.disabled = true;
    return;
  }

  giftTargetSelect.disabled = false;
  candidates.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = String(s.seat);
    opt.textContent = `${s.name} (Koltuk ${s.seat})`;
    giftTargetSelect.appendChild(opt);
  });

  if (candidates.some((s) => String(s.seat) === previousValue)) {
    giftTargetSelect.value = previousValue;
  }
}

function formatRank(rank) {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

function createCardElement(card, playable = false, onClick = null) {
  const el = document.createElement('div');
  const red = isRedSuit(card.suit);
  el.className = `playing-card ${red ? 'red' : ''} ${playable ? 'playable' : ''}`;

  const rankText = formatRank(card.rank);
  const symbol = SUIT_SYMBOLS[card.suit] || '';

  el.innerHTML = `
    <div class="card-corner">
      <span>${rankText}</span>
      <span class="card-corner-suit">${symbol}</span>
    </div>
    <div class="card-suit-center">${symbol}</div>
    <div class="card-corner card-corner-bottom">
      <span>${rankText}</span>
      <span class="card-corner-suit">${symbol}</span>
    </div>
  `;

  if (playable && typeof onClick === 'function') {
    el.addEventListener('click', () => onClick(card));
  }
  return el;
}

function updateTrumpDisplay() {
  const modeText = MODE_LABELS[currentMode] || currentMode;
  if (currentTrump) {
    const label = `${SUIT_SYMBOLS[currentTrump]} ${SUIT_NAMES[currentTrump].toUpperCase()}`;
    trumpBadge.textContent = `KOZ: ${label}`;
    const contractText =
      contractTarget > 0
        ? ` • İhale: ${contractTarget}${
            currentMode === 'paired-closed' && contractTeam
              ? ` (${contractTeam === 'teamA' ? 'Takım A' : 'Takım B'})`
              : ''
          }`
        : '';
    centerTrumpBanner.textContent = `Koz: ${label} (${modeText} • Bitiş ${targetScore})${contractText}`;
  } else {
    trumpBadge.textContent = 'KOZ: BEKLENİYOR';
    centerTrumpBanner.textContent = `Koz: İhale / Seçim Bekleniyor (${modeText} • Bitiş ${targetScore})`;
  }
}

function renderScoreModal() {
  scoreModalBody.innerHTML = '';
  const scores = latestScores || { teamA: 0, teamB: 0, soloBySeat: {} };

  const headerRow = document.createElement('div');
  headerRow.className = 'score-row';
  headerRow.innerHTML = `<span>Bitiş Puanı</span><strong>${targetScore} puan</strong>`;
  scoreModalBody.appendChild(headerRow);

  if (currentMode === 'paired-closed') {
    const p1 = getSeatName(1);
    const p3 = getSeatName(3);
    const p2 = getSeatName(2);
    const p4 = getSeatName(4);

    const rows = [
      { label: `Takım A (${p1} & ${p3} • Koltuk 1-3)`, value: scores.teamA ?? 0 },
      { label: `Takım B (${p2} & ${p4} • Koltuk 2-4)`, value: scores.teamB ?? 0 }
    ];

    rows.forEach((r) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'score-row';
      rowEl.innerHTML = `<span>${r.label}</span><strong>${r.value} / ${targetScore} puan</strong>`;
      scoreModalBody.appendChild(rowEl);
    });
  } else {
    [1, 2, 3, 4].forEach((s) => {
      const info = seatsState.find((st) => st.seat === s);
      if (!info || !info.occupied) return;
      const rowEl = document.createElement('div');
      rowEl.className = 'score-row';
      rowEl.innerHTML = `<span>${info.name} (Koltuk ${s})</span><strong>${scores.soloBySeat?.[s] ?? 0} / ${targetScore} puan</strong>`;
      scoreModalBody.appendChild(rowEl);
    });
  }
}

function updateTurnUI() {
  const isMyTurn = !isSpectator && currentTurnSeat && currentTurnSeat === selfSeat;
  const turnName = currentTurnSeat ? getSeatName(currentTurnSeat) : 'Oyuncu';

  bidPanel.classList.add('hidden');
  trumpPanel.classList.add('hidden');

  if (currentPhase === 'lobby') {
    turnIndicator.textContent = isSpectator
      ? 'İzleyici modundasın • Masa kurucusunun oyunu başlatması bekleniyor.'
      : '4 koltuk dolunca masa kurucusu oyunu başlatabilir.';
  } else if (currentPhase === 'bidding') {
    const minBid = hasAnyBid ? highestBid + 1 : 8;

    if (bidSubInfo) {
      bidSubInfo.textContent = hasAnyBid
        ? `Mevcut ihale: ${highestBid} • En az ${minBid} girebilirsin`
        : 'İlk ihale: En az 8 girebilirsin';
    }

    bidNumBtns.forEach((btn) => {
      const val = Number(btn.dataset.bid);
      btn.disabled = !isMyTurn || val < minBid;
    });

    if (passBidBtn) {
      passBidBtn.disabled = !isMyTurn;
    }

    if (isMyTurn) {
      bidPanel.classList.remove('hidden');
      turnIndicator.textContent = `İhale sırası sende! Sayı seç veya PAS de.`;
    } else {
      turnIndicator.textContent = `İhale sırası: ${turnName}`;
    }
  } else if (currentPhase === 'choosing-trump') {
    if (isMyTurn) {
      trumpPanel.classList.remove('hidden');
      turnIndicator.textContent = `İhale ${contractTarget} ile sende! Koz rengini seç.`;
    } else {
      turnIndicator.textContent = `${turnName} koz seçiyor...`;
    }
  } else if (currentPhase === 'playing') {
    if (isSpectator) {
      turnIndicator.textContent = `İzleyici modu • Hamle sırası: ${turnName}`;
    } else {
      turnIndicator.textContent = isMyTurn
        ? 'Sıra sende! Kartını seç.'
        : `Hamle sırası: ${turnName}`;
    }
  } else if (currentPhase === 'round-over') {
    turnIndicator.textContent = 'Tur bitti! Sıradaki dağıtıcı yeni turu açıyor...';
  } else if (currentPhase === 'game-over') {
    turnIndicator.textContent = `Oyun bitti! (${targetScore} puana ulaşıldı)`;
  }
}

function renderTrick() {
  trickArea.innerHTML = '';
  currentTrick.forEach((item) => {
    const wrapper = document.createElement('div');
    wrapper.className = `trick-item ${isCollectingTrick ? 'collecting' : ''}`;
    const cardEl = createCardElement(item.card, false);
    const label = document.createElement('span');
    label.textContent = item.playerName || `Koltuk ${item.seat}`;
    wrapper.appendChild(cardEl);
    wrapper.appendChild(label);
    trickArea.appendChild(wrapper);
  });
}

function buildRowContainer(cards, rowClass, canPlay) {
  const rowEl = document.createElement('div');
  rowEl.className = `hand-row ${rowClass}`;

  const total = cards.length;
  const mid = (total - 1) / 2;
  const isCompactMobile = window.innerWidth <= 480;

  cards.forEach((card, index) => {
    const cardEl = createCardElement(card, canPlay, (selectedCard) => {
      socket.emit('play-card', selectedCard.id);
    });
    cardEl.classList.add('card-deal-pop');

    const offset = total > 1 ? (index - mid) / mid : 0;
    const rotDeg = isCompactMobile ? offset * 2.5 : offset * 5;
    const yOffset = isCompactMobile ? Math.pow(offset, 2) * 2.5 : Math.pow(offset, 2) * 5;

    cardEl.style.setProperty('--fan-rot', `${rotDeg.toFixed(2)}deg`);
    cardEl.style.setProperty('--fan-y', `${yOffset.toFixed(2)}px`);
    cardEl.style.zIndex = String(index + 1);

    rowEl.appendChild(cardEl);
  });

  return rowEl;
}

function renderHand() {
  handCardsEl.innerHTML = '';
  handCardsEl.className = 'hand-rows';

  if (isSpectator) {
    handCountEl.textContent = 'İzleyici';
    return;
  }

  const { topRow, bottomRow } = splitHandIntoTwoRows(myHand);
  handCountEl.textContent = `${myHand.length} Kart`;
  const canPlay = currentPhase === 'playing' && currentTurnSeat === selfSeat;

  if (topRow.length > 0) {
    handCardsEl.appendChild(buildRowContainer(topRow, 'hand-row-top', canPlay));
  }
  if (bottomRow.length > 0) {
    handCardsEl.appendChild(buildRowContainer(bottomRow, 'hand-row-bottom', canPlay));
  }
}

async function initMedia() {
  if (isSpectator) {
    localStream = new MediaStream();
    return true;
  }
  if (localStream) return true;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: true,
      audio: true
    });
    return true;
  } catch (err) {
    localStream = new MediaStream();
    const reason = err && err.name ? ` (${err.name})` : '';
    const msg = `Kamera/mikrofon açılamadı${reason}. Tarayıcı izinlerini kontrol et.`;
    statusMsg.textContent = msg;
    if (tableApp && !tableApp.classList.contains('hidden')) {
      showToast(msg);
    }
    return true;
  }
}

function attachStreamToSeatVideo(playerId, stream) {
  if (!playerId || !stream) return;
  const seatInfo = seatsState.find((s) => s.playerId === playerId);
  if (!seatInfo) return;
  const visualSlot = getVisualSlotBySeat(seatInfo.seat);
  const slotEl = slotEls[visualSlot];
  if (!slotEl) return;
  const videoEl = slotEl.querySelector('video.seat-video');
  if (videoEl) {
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    if (videoEl.paused) {
      videoEl.play().catch(() => {});
    }
  }
}

function appendSeatOverlays(card, seatInfo) {
  const activeGift = activeGiftBySeat[seatInfo.seat];
  if (activeGift && seatInfo.occupied) {
    const stage = document.createElement('div');
    stage.className = 'seat-gift-stage';
    stage.innerHTML = `
      <div class="gift-art-wrap">${getAnimatedGiftSvg(activeGift.gift.id)}</div>
      <div class="gift-stage-text">
        <span class="gift-stage-title">${activeGift.gift.label}</span>
        <span class="gift-stage-from">${activeGift.fromName}'dan</span>
      </div>
    `;
    card.appendChild(stage);
  }

  const activeCatTea = activeCatTeaBySeat[seatInfo.seat];
  if (activeCatTea && seatInfo.occupied) {
    const catBox = document.createElement('div');
    catBox.className = 'cat-tea-overlay';
    catBox.style.cssText =
      'position:absolute;inset:6px;z-index:25;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;background:rgba(10,20,15,0.82);border:1px solid rgba(255,209,102,0.75);border-radius:12px;';
    catBox.innerHTML = `
      ${getDancingTeaCatSvg()}
      <div class="cat-tea-label" style="font-size:11px;font-weight:800;color:#ffd166;text-shadow:0 1px 4px rgba(0,0,0,0.9);text-align:center;padding:0 4px;">Çaylı Kedi • ${activeCatTea.fromName}</div>
    `;
    card.appendChild(catBox);
  }
}

function buildSeatCard(seatInfo) {
  const card = document.createElement('div');
  const isActive = currentTurnSeat && seatInfo.seat === currentTurnSeat;
  card.className = `seat-card ${isActive ? 'active-turn' : ''}`;
  card.style.position = 'relative';

  const video = document.createElement('video');
  video.className = 'seat-video';
  video.autoplay = true;
  video.playsInline = true;
  video.muted = seatInfo.playerId === selfId;

  if (seatInfo.playerId === selfId && localStream) {
    video.srcObject = localStream;
  } else if (seatInfo.playerId && remoteStreamsById.has(seatInfo.playerId)) {
    video.srcObject = remoteStreamsById.get(seatInfo.playerId);
    if (video.paused) {
      video.play().catch(() => {});
    }
  }

  const hostTag = seatInfo.playerId && seatInfo.playerId === hostId ? ' 👑' : '';
  const dealerTag = seatInfo.isDealer ? ' 🃏' : '';
  const teamTag =
    currentMode === 'paired-closed'
      ? ` [T${seatInfo.seat === 1 || seatInfo.seat === 3 ? 'A' : 'B'}]`
      : '';
  const nameLabel = seatInfo.occupied
    ? `${seatInfo.name}${seatInfo.playerId === selfId ? ' (Sen)' : ''}${hostTag}${dealerTag}${teamTag}`
    : `Koltuk ${seatInfo.seat}${dealerTag}${teamTag} • Boş`;

  const footer = document.createElement('div');
  footer.className = 'seat-footer';
  footer.textContent = nameLabel;

  const meta = document.createElement('div');
  meta.className = 'seat-meta';
  if (currentMode === 'paired-closed') {
    const teamKey = seatInfo.seat === 1 || seatInfo.seat === 3 ? 'teamA' : 'teamB';
    const teamTricks =
      teamKey === 'teamA'
        ? (tricksWonBySeat[1] || 0) + (tricksWonBySeat[3] || 0)
        : (tricksWonBySeat[2] || 0) + (tricksWonBySeat[4] || 0);
    const totalTeamScore = teamKey === 'teamA' ? latestScores.teamA : latestScores.teamB;
    meta.textContent = `El: ${teamTricks} • Puan: ${totalTeamScore}/${targetScore}`;
  } else {
    const soloTricks = tricksWonBySeat[seatInfo.seat] || 0;
    const soloScore = latestScores.soloBySeat?.[seatInfo.seat] ?? 0;
    meta.textContent = `El: ${soloTricks} • Puan: ${soloScore}/${targetScore}`;
  }

  if (seatInfo.occupied && seatInfo.playerId && seatInfo.playerId !== selfId) {
    const iceState = iceStateById.get(seatInfo.playerId) || 'bekleniyor';
    const remoteStream = remoteStreamsById.get(seatInfo.playerId);
    const hasTrack =
      remoteStream && remoteStream.getTracks().length > 0
        ? `var (${remoteStream.getTracks().length})`
        : 'yok';
    meta.textContent = `${meta.textContent} • ICE: ${iceState} • Track: ${hasTrack}`;
  }

  card.appendChild(video);
  card.appendChild(footer);
  card.appendChild(meta);
  appendSeatOverlays(card, seatInfo);

  return card;
}

function renderSeats() {
  const occupiedCount = seatsState.filter((s) => s.occupied).length;
  playerCountEl.textContent = `${occupiedCount}/4`;
  updateHostAndSpectatorControls();

  [1, 2, 3, 4].forEach((seatNum) => {
    const info = seatsState.find((st) => st.seat === seatNum) || {
      seat: seatNum,
      occupied: false
    };
    const visualSlot = getVisualSlotBySeat(seatNum);
    const slotEl = slotEls[visualSlot];
    if (!slotEl) return;

    const existingCard = slotEl.querySelector('.seat-card');
    const existingVideo = existingCard?.querySelector('video.seat-video');
    const targetStream =
      info.playerId === selfId
        ? localStream
        : info.playerId && remoteStreamsById.has(info.playerId)
        ? remoteStreamsById.get(info.playerId)
        : null;

    if (
      existingCard &&
      existingVideo &&
      existingCard.dataset.playerId === (info.playerId || '') &&
      existingCard.dataset.occupied === String(Boolean(info.occupied))
    ) {
      const isActive = Boolean(currentTurnSeat && info.seat === currentTurnSeat);
      existingCard.className = `seat-card ${isActive ? 'active-turn' : ''}`;
      existingCard.style.position = 'relative';

      if (targetStream && existingVideo.srcObject !== targetStream) {
        existingVideo.srcObject = targetStream;
      }
      if (existingVideo.srcObject && existingVideo.paused) {
        existingVideo.play().catch(() => {});
      }

      const footerEl = existingCard.querySelector('.seat-footer');
      const metaEl = existingCard.querySelector('.seat-meta');
      const hostTag = info.playerId && info.playerId === hostId ? ' 👑' : '';
      const dealerTag = info.isDealer ? ' 🃏' : '';
      const teamTag =
        currentMode === 'paired-closed'
          ? ` [T${info.seat === 1 || info.seat === 3 ? 'A' : 'B'}]`
          : '';
      if (footerEl) {
        footerEl.textContent = info.occupied
          ? `${info.name}${info.playerId === selfId ? ' (Sen)' : ''}${hostTag}${dealerTag}${teamTag}`
          : `Koltuk ${info.seat}${dealerTag}${teamTag} • Boş`;
      }
      if (metaEl) {
        let baseMeta = '';
        if (currentMode === 'paired-closed') {
          const teamKey = info.seat === 1 || info.seat === 3 ? 'teamA' : 'teamB';
          const teamTricks =
            teamKey === 'teamA'
              ? (tricksWonBySeat[1] || 0) + (tricksWonBySeat[3] || 0)
              : (tricksWonBySeat[2] || 0) + (tricksWonBySeat[4] || 0);
          const totalTeamScore = teamKey === 'teamA' ? latestScores.teamA : latestScores.teamB;
          baseMeta = `El: ${teamTricks} • Puan: ${totalTeamScore}/${targetScore}`;
        } else {
          const soloTricks = tricksWonBySeat[info.seat] || 0;
          const soloScore = latestScores.soloBySeat?.[info.seat] ?? 0;
          baseMeta = `El: ${soloTricks} • Puan: ${soloScore}/${targetScore}`;
        }
        if (info.occupied && info.playerId && info.playerId !== selfId) {
          const iceState = iceStateById.get(info.playerId) || 'bekleniyor';
          const remoteStream = remoteStreamsById.get(info.playerId);
          const hasTrack =
            remoteStream && remoteStream.getTracks().length > 0
              ? `var (${remoteStream.getTracks().length})`
              : 'yok';
          baseMeta = `${baseMeta} • ICE: ${iceState} • Track: ${hasTrack}`;
        }
        metaEl.textContent = baseMeta;
      }

      existingCard.querySelector('.seat-gift-stage')?.remove();
      existingCard.querySelector('.cat-tea-overlay')?.remove();
      appendSeatOverlays(existingCard, info);
      return;
    }

    const newCard = buildSeatCard(info);
    newCard.dataset.playerId = info.playerId || '';
    newCard.dataset.occupied = String(Boolean(info.occupied));
    slotEl.innerHTML = '';
    slotEl.appendChild(newCard);
  });

  seatPickBtns.forEach((btn) => {
    const btnSeat = Number(btn.dataset.seat);
    const info = seatsState.find((s) => s.seat === btnSeat);
    const isTaken = Boolean(info && info.occupied);
    btn.disabled = isTaken;
    const teamLabel = btnSeat === 1 || btnSeat === 3 ? 'Takım A' : 'Takım B';
    btn.textContent = isTaken
      ? `Koltuk ${btnSeat} (${info.name})`
      : `Koltuk ${btnSeat} • ${teamLabel}`;
  });

  syncGiftTargetDropdown();
  syncCatTeaTargetDropdown();
}

async function safeAddIceCandidate(pc, cand) {
  if (!pc || pc.signalingState === 'closed' || !cand) return;
  try {
    await pc.addIceCandidate(new RTCIceCandidate(cand));
  } catch (err) {
    console.warn('ICE adayı atlandı:', err?.message || err);
  }
}

async function flushPendingCandidates(remoteId, pc) {
  const list = pendingCandidatesById.get(remoteId);
  if (!list || list.length === 0) return;
  pendingCandidatesById.delete(remoteId);
  for (const cand of list) {
    await safeAddIceCandidate(pc, cand);
  }
}

async function sendOfferToPeer(remoteId, pc) {
  if (!pc || pc.signalingState === 'closed' || makingOfferById.get(remoteId)) return;
  try {
    makingOfferById.set(remoteId, true);
    const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
    if (pc.signalingState !== 'stable') return;
    await pc.setLocalDescription(offer);
    socket.emit('webrtc-signal', {
      targetId: remoteId,
      signal: { sdp: pc.localDescription }
    });
  } catch (err) {
    console.error('Offer hatası:', err);
  } finally {
    makingOfferById.set(remoteId, false);
  }
}

function createPeerConnection(remoteId, isInitiator) {
  if (peerConnections.has(remoteId)) {
    return peerConnections.get(remoteId);
  }

  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections.set(remoteId, pc);
  iceStateById.set(remoteId, pc.iceConnectionState || 'new');

  if (localStream && !isSpectator) {
    localStream.getTracks().forEach((track) => {
      pc.addTrack(track, localStream);
    });
  }

  pc.ontrack = (event) => {
    let stream = remoteStreamsById.get(remoteId);
    if (!stream) {
      stream = (event.streams && event.streams[0]) || new MediaStream();
      remoteStreamsById.set(remoteId, stream);
    }
    if (event.track && !stream.getTracks().some((t) => t.id === event.track.id)) {
      stream.addTrack(event.track);
    }
    attachStreamToSeatVideo(remoteId, stream);
    renderSeats();
  };

  pc.oniceconnectionstatechange = () => {
    iceStateById.set(remoteId, pc.iceConnectionState);
    if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
      const stream = remoteStreamsById.get(remoteId);
      if (stream) attachStreamToSeatVideo(remoteId, stream);
    }
    renderSeats();
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('webrtc-signal', {
        targetId: remoteId,
        signal: { candidate: event.candidate }
      });
    }
  };

  if (isInitiator) {
    sendOfferToPeer(remoteId, pc);
  }

  return pc;
}

function syncPeerConnectionsForSeats() {
  if (!selfId) return;
  seatsState.forEach((s) => {
    if (s.occupied && s.playerId && s.playerId !== selfId) {
      if (!peerConnections.has(s.playerId)) {
        const shouldInitiate = String(selfId) > String(s.playerId);
        createPeerConnection(s.playerId, shouldInitiate);
      }
    }
  });
}

createRoomBtn?.addEventListener('click', () => {
  roomStatusMsg.textContent = '';
  socket.emit('create-room', {
    name: roomNameInput?.value || '',
    password: roomPassInput?.value || '',
    mode: roomModeSelect?.value || 'paired-closed',
    targetScore: Number(roomTargetSelect?.value || 101)
  });
});

cancelPassBtn?.addEventListener('click', () => {
  pendingPasswordRoom = null;
  joinPassInput.value = '';
  passwordStatusMsg.textContent = '';
  passwordModal.classList.add('hidden');
});

confirmPassBtn?.addEventListener('click', () => {
  if (!pendingPasswordRoom) return;
  socket.emit('join-room', {
    roomId: pendingPasswordRoom.id,
    password: joinPassInput.value || ''
  });
});

backToRoomsBtn?.addEventListener('click', () => {
  socket.emit('leave-room');
});

leaveRoomBtn?.addEventListener('click', () => {
  socket.emit('leave-room');
});

joinSpectatorBtn?.addEventListener('click', async () => {
  const playerName = getValidatedPlayerName();
  if (!playerName) return;

  isSpectator = true;
  selfSeat = null;
  seatPickBtns.forEach((b) => (b.disabled = true));
  joinSpectatorBtn.disabled = true;
  statusMsg.textContent = 'İzleyici olarak bağlanılıyor...';
  await initMedia();
  socket.emit('join-spectator', {
    name: playerName
  });
});

openScoreBtn.addEventListener('click', () => {
  renderScoreModal();
  scoreModal.classList.remove('hidden');
});

closeScoreBtn.addEventListener('click', () => {
  scoreModal.classList.add('hidden');
});

seatPickBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const playerName = getValidatedPlayerName();
    if (!playerName) return;

    const chosenSeat = Number(btn.dataset.seat);
    isSpectator = false;
    seatPickBtns.forEach((b) => (b.disabled = true));
    if (joinSpectatorBtn) joinSpectatorBtn.disabled = true;
    statusMsg.textContent = 'Bağlanılıyor...';

    await initMedia();
    socket.emit('select-seat', {
      name: playerName,
      seat: chosenSeat
    });
  });
});

modeSelect.addEventListener('change', () => {
  socket.emit('select-mode', modeSelect.value);
});

startGameBtn.addEventListener('click', () => {
  socket.emit('start-game');
});

openGiftBtn?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  hostCatControls.setOpen(false);
  syncGiftTargetDropdown();
  setGiftPopoverOpen(!isGiftPopoverOpen());
});

closeGiftBtn?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  setGiftPopoverOpen(false);
});

giftPopover?.addEventListener('click', (e) => {
  e.stopPropagation();
});

giftBtns.forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const targetSeat = Number(giftTargetSelect?.value);
    if (!targetSeat) {
      showToast('İkram göndermek için masada başka bir oyuncu seç.');
      return;
    }
    socket.emit('send-gift', {
      toSeat: targetSeat,
      giftId: btn.dataset.gift
    });
    setGiftPopoverOpen(false);
  });
});

bidNumBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const bidVal = Number(btn.dataset.bid);
    if (!bidVal) return;
    socket.emit('place-bid', bidVal);
  });
});

passBidBtn?.addEventListener('click', () => {
  socket.emit('pass-bid');
});

trumpBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    socket.emit('choose-trump', btn.dataset.suit);
  });
});

toggleCamBtn.addEventListener('click', () => {
  if (isSpectator) {
    showToast('İzleyici modunda kamera kapalıdır.');
    return;
  }
  if (!localStream) return;
  const videoTracks = localStream.getVideoTracks();
  if (videoTracks.length === 0) {
    showToast('Aktif kamera bulunamadı.');
    return;
  }
  camEnabled = !camEnabled;
  videoTracks.forEach((t) => {
    t.enabled = camEnabled;
  });
  toggleCamBtn.classList.toggle('muted', !camEnabled);
});

toggleMicBtn.addEventListener('click', () => {
  if (isSpectator) {
    showToast('İzleyici modunda mikrofon kapalıdır.');
    return;
  }
  if (!localStream) return;
  const audioTracks = localStream.getAudioTracks();
  if (audioTracks.length === 0) {
    showToast('Aktif mikrofon bulunamadı.');
    return;
  }
  micEnabled = !micEnabled;
  audioTracks.forEach((t) => {
    t.enabled = micEnabled;
  });
  toggleMicBtn.classList.toggle('muted', !micEnabled);
});

socket.on('rooms-updated', (list) => {
  roomsList = list || [];
  renderRoomsList();
});

socket.on('room-error', (msg) => {
  if (pendingPasswordRoom && !passwordModal.classList.contains('hidden')) {
    passwordStatusMsg.textContent = msg || 'Şifre hatalı.';
  } else {
    roomStatusMsg.textContent = msg || 'Masa hatası.';
  }
});

socket.on('room-joined', (data) => {
  pendingPasswordRoom = null;
  passwordModal.classList.add('hidden');
  roomModal.classList.add('hidden');
  tableApp.classList.add('hidden');
  seatModal.classList.remove('hidden');

  resetPeerConnections();
  clearAllCatTeaTimers();
  currentRoomId = data.roomId;
  currentRoomName = data.roomName;
  selfId = data.selfId;
  selfSeat = null;
  isSpectator = false;
  hostId = data.hostId || null;
  seatsState = data.seats || [];
  spectatorsState = data.spectators || [];
  currentMode = data.mode || 'paired-closed';
  if (data.targetScore) targetScore = data.targetScore;
  currentPhase = data.phase || 'lobby';
  if (data.trumpSuit !== undefined) currentTrump = data.trumpSuit;
  if (data.scores) latestScores = data.scores;

  seatModalRoomTitle.textContent = `${currentRoomName} • Yerini Al`;
  statusMsg.textContent = '';
  if (joinSpectatorBtn) joinSpectatorBtn.disabled = false;
  modeSelect.value = currentMode;
  updateTrumpDisplay();
  updateHostAndSpectatorControls();
  renderSeats();
});

socket.on('left-room', () => {
  resetPeerConnections();
  clearTrickCollectTimer();
  clearTrickGifts();
  clearAllCatTeaTimers();
  currentRoomId = null;
  currentRoomName = '';
  selfSeat = null;
  isSpectator = false;
  hostId = null;
  myHand = [];
  currentTrick = [];

  tableApp.classList.add('hidden');
  seatModal.classList.add('hidden');
  passwordModal.classList.add('hidden');
  roomModal.classList.remove('hidden');
  roomStatusMsg.textContent = '';
  if (joinSpectatorBtn) joinSpectatorBtn.disabled = false;
  updateHostAndSpectatorControls();
});

socket.on('spectator-confirmed', (data) => {
  selfId = data.selfId;
  selfSeat = null;
  isSpectator = true;
  hostId = data.hostId || null;
  currentMode = data.mode || 'paired-closed';
  if (data.targetScore) targetScore = data.targetScore;
  currentPhase = data.phase || 'lobby';
  if (data.trumpSuit !== undefined) currentTrump = data.trumpSuit;
  if (data.scores) latestScores = data.scores;
  seatsState = data.seats || [];
  spectatorsState = data.spectators || [];
  modeSelect.value = currentMode;

  seatModal.classList.add('hidden');
  roomModal.classList.add('hidden');
  tableApp.classList.remove('hidden');

  updateTrumpDisplay();
  updateTurnUI();
  renderHand();
  renderSeats();
  syncPeerConnectionsForSeats();
});

socket.on('spectators-updated', (specs) => {
  spectatorsState = specs || [];
  updateHostAndSpectatorControls();
});

socket.on('host-updated', ({ hostId: nextHostId, seats }) => {
  hostId = nextHostId || null;
  if (seats) seatsState = seats;
  updateHostAndSpectatorControls();
  renderSeats();
});

socket.on('seat-confirmed', (data) => {
  selfId = data.selfId;
  selfSeat = data.selfSeat;
  isSpectator = Boolean(data.isSpectator);
  hostId = data.hostId || hostId;
  currentMode = data.mode;
  if (data.targetScore) targetScore = data.targetScore;
  currentPhase = data.phase;
  if (data.trumpSuit !== undefined) currentTrump = data.trumpSuit;
  if (data.scores) latestScores = data.scores;
  seatsState = data.seats || [];
  modeSelect.value = currentMode;

  seatModal.classList.add('hidden');
  roomModal.classList.add('hidden');
  tableApp.classList.remove('hidden');

  updateTrumpDisplay();
  updateTurnUI();
  renderHand();
  renderSeats();
  syncPeerConnectionsForSeats();
});

socket.on('seats-updated', (seats) => {
  seatsState = seats || [];
  renderSeats();
  syncPeerConnectionsForSeats();
});

socket.on('mode-updated', ({ mode, targetScore: ts, trumpSuit, seats }) => {
  currentMode = mode;
  if (ts) targetScore = ts;
  if (trumpSuit !== undefined) currentTrump = trumpSuit;
  if (seats) seatsState = seats;
  modeSelect.value = mode;
  updateTrumpDisplay();
  renderSeats();
});

socket.on('gift-received', ({ fromName, toSeat, toName, gift }) => {
  activeGiftBySeat[toSeat] = { fromName, gift };
  showToast(`${fromName}, ${toName}'a ${gift.icon} ${gift.label} ikram etti!`);
  renderSeats();
});

socket.on('cat-tea-triggered', ({ fromName, toSeat, toName, durationMs }) => {
  showCatTeaOnSeat(toSeat, fromName, durationMs || 4500);
  showToast(`🐱☕ ${fromName}, ${toName}'ın önüne çaylı dans eden kedi bıraktı!`);
});

socket.on('round-started', (data) => {
  clearTrickCollectTimer();
  clearTrickGifts();
  currentMode = data.mode;
  if (data.targetScore) targetScore = data.targetScore;
  currentPhase = data.phase;
  currentTrump = data.trumpSuit || null;
  currentTurnSeat = data.turnSeat;
  highestBid = data.highestBid || 0;
  highestBidderSeat = data.highestBidderSeat || null;
  hasAnyBid = Boolean(data.hasAnyBid);
  contractTeam = data.contractTeam || null;
  contractTarget = data.contractTarget || 0;
  if (data.scores) latestScores = data.scores;
  myHand = isSpectator ? [] : data.hand || [];
  seatsState = data.seats || seatsState;
  currentTrick = [];
  isCollectingTrick = false;
  tricksWonBySeat = { 1: 0, 2: 0, 3: 0, 4: 0 };

  triggerDealAnimation();

  const dealerName = getSeatName(data.dealerSeat);
  if (data.roundNumber > 1) {
    showToast(`Tur #${data.roundNumber} başladı! Dağıtıcı: ${dealerName}`);
  } else {
    showToast(`Oyun başladı! İlk dağıtıcı: ${dealerName} (Bitiş: ${targetScore})`);
  }

  updateTrumpDisplay();
  updateTurnUI();
  renderTrick();
  renderHand();
  renderSeats();
});

socket.on('bid-placed', ({ bidderSeat, bidderName, bid }) => {
  highestBid = bid;
  highestBidderSeat = bidderSeat;
  hasAnyBid = true;
  showToast(`${bidderName} (Koltuk ${bidderSeat}) ${bid} ihale verdi.`);
  renderSeats();
});

socket.on('bid-passed', ({ seat, name }) => {
  showToast(`${name} (Koltuk ${seat}) pas geçti.`);
});

socket.on('bid-turn-changed', ({ turnSeat, highestBid: hb, highestBidderSeat: hbs, hasAnyBid: hab }) => {
  currentTurnSeat = turnSeat;
  highestBid = hb;
  highestBidderSeat = hbs;
  hasAnyBid = hab;
  updateTurnUI();
  renderSeats();
});

socket.on('auction-completed', ({ winnerSeat, winnerName, bid, contractTeam: cTeam, turnSeat }) => {
  currentPhase = 'choosing-trump';
  highestBidderSeat = winnerSeat;
  highestBid = bid;
  contractTarget = bid;
  contractTeam = cTeam;
  currentTurnSeat = turnSeat;
  showToast(`İhale ${bid} ile ${winnerName}'da kaldı!`);
  updateTrumpDisplay();
  updateTurnUI();
  renderSeats();
});

socket.on('trump-chosen', ({ trumpSuit, contractTeam: cTeam, contractTarget: cTarget, turnSeat }) => {
  currentTrump = trumpSuit;
  contractTeam = cTeam;
  contractTarget = cTarget;
  currentPhase = 'playing';
  currentTurnSeat = turnSeat;
  showToast(`Koz seçildi: ${SUIT_SYMBOLS[trumpSuit]} ${SUIT_NAMES[trumpSuit]}`);
  updateTrumpDisplay();
  updateTurnUI();
  renderHand();
  renderSeats();
});

socket.on('hand-updated', (updatedHand) => {
  if (isSpectator) return;
  myHand = updatedHand || [];
  renderHand();
});

socket.on('card-played', ({ playerId, playerName, seat, card }) => {
  if (isCollectingTrick) {
    clearTrickCollectTimer();
    clearTrickGifts();
    isCollectingTrick = false;
    currentTrick = [];
    renderSeats();
  }

  const alreadyExists = currentTrick.some(
    (item) => item.seat === seat && item.card && item.card.id === card.id
  );
  if (!alreadyExists) {
    currentTrick.push({ playerId, playerName, seat, card });
  }
  renderTrick();
});

socket.on('trump-slammed', (payload) => {
  triggerSlamAnimation(payload);
});

socket.on('turn-changed', ({ turnSeat }) => {
  currentTurnSeat = turnSeat;
  updateTurnUI();
  renderHand();
  renderSeats();
});

socket.on('trick-completed', ({ winnerName, tricksWonBySeat: tw, nextTurnSeat }) => {
  clearTrickCollectTimer();
  tricksWonBySeat = tw || tricksWonBySeat;
  showToast(`Eli ${winnerName} aldı!`);
  isCollectingTrick = true;
  renderTrick();

  collectTrickTimer = setTimeout(() => {
    currentTrick = [];
    isCollectingTrick = false;
    clearTrickGifts();
    renderTrick();
    renderSeats();
  }, 550);

  currentTurnSeat = nextTurnSeat;
  updateTurnUI();
  renderHand();
  renderSeats();
});

socket.on('round-ended', ({ tricksWonBySeat: tw, scores, roundSummary }) => {
  tricksWonBySeat = tw || tricksWonBySeat;
  if (scores) latestScores = scores;
  currentPhase = 'round-over';
  currentTurnSeat = null;
  showToast(`${roundSummary || 'Tur bitti!'} Sıradaki dağıtıcı yeni turu açıyor...`);
  updateTrumpDisplay();
  updateTurnUI();
  renderHand();
  renderSeats();
});

socket.on('game-finished', ({ tricksWonBySeat: tw, scores, winnerSummary }) => {
  tricksWonBySeat = tw || tricksWonBySeat;
  if (scores) latestScores = scores;
  currentPhase = 'game-over';
  currentTurnSeat = null;
  showToast(winnerSummary || 'Oyun tamamlandı!');
  updateTrumpDisplay();
  updateTurnUI();
  renderHand();
  renderSeats();
  renderScoreModal();
  scoreModal.classList.remove('hidden');
});

socket.on('game-reset', (msg) => {
  clearTrickCollectTimer();
  clearTrickGifts();
  currentPhase = 'lobby';
  currentTurnSeat = null;
  myHand = [];
  currentTrick = [];
  isCollectingTrick = false;
  showToast(msg || 'Koltuk seçimine dönüldü.');
  updateTurnUI();
  renderTrick();
  renderHand();
  renderSeats();
});

socket.on('game-error', (msg) => {
  showToast(msg);
  if (seatModal && !seatModal.classList.contains('hidden')) {
    statusMsg.textContent = msg || '';
    seatPickBtns.forEach((btn) => {
      const btnSeat = Number(btn.dataset.seat);
      const info = seatsState.find((s) => s.seat === btnSeat);
      btn.disabled = Boolean(info && info.occupied);
    });
    if (joinSpectatorBtn) joinSpectatorBtn.disabled = false;
  }
});

socket.on('webrtc-signal', async ({ senderId, signal }) => {
  const pc = createPeerConnection(senderId, false);
  const polite = String(selfId) < String(senderId);

  try {
    if (signal.sdp) {
      const desc = signal.sdp;

      if (desc.type === 'offer') {
        const offerCollision =
          makingOfferById.get(senderId) || pc.signalingState !== 'stable';
        if (offerCollision) {
          if (!polite) {
            return;
          }
          await pc.setLocalDescription({ type: 'rollback' });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        await flushPendingCandidates(senderId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc-signal', {
          targetId: senderId,
          signal: { sdp: pc.localDescription }
        });
      } else if (desc.type === 'answer') {
        if (pc.signalingState !== 'have-local-offer') {
          return;
        }
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        await flushPendingCandidates(senderId, pc);
      }
    } else if (signal.candidate) {
      if (pc.remoteDescription && pc.remoteDescription.type) {
        await safeAddIceCandidate(pc, signal.candidate);
      } else {
        const queue = pendingCandidatesById.get(senderId) || [];
        queue.push(signal.candidate);
        pendingCandidatesById.set(senderId, queue);
      }
    }
  } catch (err) {
    console.error('Sinyal işleme hatası:', err);
  }
});

socket.on('player-left', ({ leftId, seats }) => {
  seatsState = seats || seatsState;
  remoteStreamsById.delete(leftId);
  pendingCandidatesById.delete(leftId);
  iceStateById.delete(leftId);
  makingOfferById.delete(leftId);
  const pc = peerConnections.get(leftId);
  if (pc) {
    pc.close();
    peerConnections.delete(leftId);
  }
  renderSeats();
});