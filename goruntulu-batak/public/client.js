const socket = io();

const seatModal = document.getElementById('seat-modal');
const nameInput = document.getElementById('name-input');
const seatPickBtns = document.querySelectorAll('.seat-pick-btn');
const statusMsg = document.getElementById('status-msg');
const scoreModal = document.getElementById('score-modal');
const scoreModalBody = document.getElementById('score-modal-body');
const openScoreBtn = document.getElementById('open-score-btn');
const closeScoreBtn = document.getElementById('close-score-btn');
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

const playerCountEl = document.getElementById('player-count');
const modeSelect = document.getElementById('mode-select');
const startGameBtn = document.getElementById('start-game-btn');
const trumpBadge = document.getElementById('trump-badge');
const centerTrumpBanner = document.getElementById('center-trump-banner');
const toastBar = document.getElementById('toast-bar');
const bidPanel = document.getElementById('bid-panel');
const bidPrompt = document.getElementById('bid-prompt');
const bidInput = document.getElementById('bid-input');
const placeBidBtn = document.getElementById('place-bid-btn');
const passBidBtn = document.getElementById('pass-bid-btn');
const trumpPanel = document.getElementById('trump-panel');
const trumpBtns = document.querySelectorAll('.trump-btn');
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
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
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

function isRedSuit(suit) {
  return suit === 'hearts' || suit === 'diamonds';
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

function getVisualSlotBySeat(seatNum) {
  const anchorSeat = selfSeat || 3;
  const offset = (seatNum - anchorSeat + 4) % 4;
  const mapByOffset = {
    0: 3,
    1: 2,
    2: 1,
    3: 4
  };
  return mapByOffset[offset] || seatNum;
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

let localStream = null;
let selfId = null;
let selfSeat = null;
let camEnabled = true;
let micEnabled = true;

let seatsState = [];
let remoteStreamsById = new Map();
let myHand = [];
let currentTurnSeat = null;
let currentMode = 'paired-closed';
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

const peerConnections = new Map();
const pendingCandidatesById = new Map();
const iceStateById = new Map();
const makingOfferById = new Map();

function clearTrickCollectTimer() {
  if (collectTrickTimer) {
    clearTimeout(collectTrickTimer);
    collectTrickTimer = null;
  }
}

function clearTrickGifts() {
  activeGiftBySeat = { 1: null, 2: null, 3: null, 4: null };
}

function setGiftPopoverOpen(open) {
  if (!giftPopover) return;
  giftPopover.classList.toggle('hidden', !open);
}

function showToast(message) {
  toastBar.textContent = message;
  toastBar.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastBar.classList.add('hidden');
  }, 3400);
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
    centerTrumpBanner.textContent = `Koz: ${label} (${modeText})${contractText}`;
  } else {
    trumpBadge.textContent = 'KOZ: BEKLENİYOR';
    centerTrumpBanner.textContent = `Koz: İhale / Seçim Bekleniyor (${modeText})`;
  }
}

function renderScoreModal() {
  scoreModalBody.innerHTML = '';
  const scores = latestScores || { teamA: 0, teamB: 0, soloBySeat: {} };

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
      rowEl.innerHTML = `<span>${r.label}</span><strong>${r.value} puan</strong>`;
      scoreModalBody.appendChild(rowEl);
    });
  } else {
    [1, 2, 3, 4].forEach((s) => {
      const info = seatsState.find((st) => st.seat === s);
      if (!info || !info.occupied) return;
      const rowEl = document.createElement('div');
      rowEl.className = 'score-row';
      rowEl.innerHTML = `<span>${info.name} (Koltuk ${s})</span><strong>${scores.soloBySeat?.[s] ?? 0} puan</strong>`;
      scoreModalBody.appendChild(rowEl);
    });
  }
}

function updateTurnUI() {
  const isMyTurn = currentTurnSeat && currentTurnSeat === selfSeat;
  const turnName = currentTurnSeat ? getSeatName(currentTurnSeat) : 'Oyuncu';

  bidPanel.classList.add('hidden');
  trumpPanel.classList.add('hidden');

  if (currentPhase === 'lobby') {
    turnIndicator.textContent = '4 koltuk dolunca oyunu başlat.';
  } else if (currentPhase === 'bidding') {
    const minBid = hasAnyBid ? highestBid + 1 : 8;
    bidInput.min = String(minBid);
    if (Number(bidInput.value) < minBid) {
      bidInput.value = String(minBid);
    }
    bidPrompt.textContent = hasAnyBid
      ? `Mevcut: ${highestBid} (Min ${minBid}):`
      : 'İlk ihale (Min 8):';

    if (isMyTurn) {
      bidPanel.classList.remove('hidden');
      turnIndicator.textContent = `İhale sırası sende! (En az ${minBid} veya Pas)`;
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
    turnIndicator.textContent = isMyTurn
      ? 'Sıra sende! Kartını seç.'
      : `Hamle sırası: ${turnName}`;
  } else if (currentPhase === 'round-over') {
    turnIndicator.textContent = 'Tur bitti! Yeni tur otomatik dağıtılıyor...';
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

  cards.forEach((card, index) => {
    const cardEl = createCardElement(card, canPlay, (selectedCard) => {
      socket.emit('play-card', selectedCard.id);
    });

    const offset = total > 1 ? (index - mid) / mid : 0;
    const rotDeg = offset * 5;
    const yOffset = Math.pow(offset, 2) * 5;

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
  if (localStream) return true;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 320, max: 480 },
        height: { ideal: 240, max: 360 },
        frameRate: { ideal: 15, max: 20 }
      },
      audio: {
        echoCancellation: true,
        noiseSuppression: true
      }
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

function ensureVideoPlays(videoEl, stream) {
  if (!videoEl || !stream) return;
  if (videoEl.srcObject !== stream) {
    videoEl.srcObject = stream;
  }
  videoEl.onloadedmetadata = () => {
    videoEl.play().catch(() => {});
  };
  if (videoEl.paused) {
    videoEl.play().catch(() => {});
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
    ensureVideoPlays(videoEl, stream);
  }
}

function buildSeatCard(seatInfo) {
  const card = document.createElement('div');
  const isActive = currentTurnSeat && seatInfo.seat === currentTurnSeat;
  card.className = `seat-card ${isActive ? 'active-turn' : ''}`;

  const video = document.createElement('video');
  video.className = 'seat-video';
  video.autoplay = true;
  video.playsInline = true;
  video.muted = seatInfo.playerId === selfId;

  if (seatInfo.playerId === selfId && localStream) {
    ensureVideoPlays(video, localStream);
  } else if (seatInfo.playerId && remoteStreamsById.has(seatInfo.playerId)) {
    ensureVideoPlays(video, remoteStreamsById.get(seatInfo.playerId));
  }

  const teamTag =
    currentMode === 'paired-closed'
      ? ` [T${seatInfo.seat === 1 || seatInfo.seat === 3 ? 'A' : 'B'}]`
      : '';
  const nameLabel = seatInfo.occupied
    ? `${seatInfo.name}${seatInfo.playerId === selfId ? ' (Sen)' : ''}${teamTag}`
    : `Koltuk ${seatInfo.seat}${teamTag} • Boş`;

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
    const targetText =
      contractTeam === teamKey && contractTarget > 0 ? ` / Hedef ${contractTarget}` : '';
    meta.textContent = `Takım El: ${teamTricks}${targetText}`;
  } else {
    const soloTricks = tricksWonBySeat[seatInfo.seat] || 0;
    const bidText =
      highestBidderSeat === seatInfo.seat && highestBid > 0 ? ` • İhale: ${highestBid}` : '';
    meta.textContent = `Alınan: ${soloTricks}${bidText}`;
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

  return card;
}

function renderSeats() {
  const occupiedCount = seatsState.filter((s) => s.occupied).length;
  playerCountEl.textContent = `${occupiedCount}/4`;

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

      if (targetStream) {
        ensureVideoPlays(existingVideo, targetStream);
      } else if (!info.occupied && existingVideo.srcObject) {
        existingVideo.srcObject = null;
      }

      const footerEl = existingCard.querySelector('.seat-footer');
      const metaEl = existingCard.querySelector('.seat-meta');
      const teamTag =
        currentMode === 'paired-closed'
          ? ` [T${info.seat === 1 || info.seat === 3 ? 'A' : 'B'}]`
          : '';
      if (footerEl) {
        footerEl.textContent = info.occupied
          ? `${info.name}${info.playerId === selfId ? ' (Sen)' : ''}${teamTag}`
          : `Koltuk ${info.seat}${teamTag} • Boş`;
      }
      if (metaEl) {
        let baseMeta = '';
        if (currentMode === 'paired-closed') {
          const teamKey = info.seat === 1 || info.seat === 3 ? 'teamA' : 'teamB';
          const teamTricks =
            teamKey === 'teamA'
              ? (tricksWonBySeat[1] || 0) + (tricksWonBySeat[3] || 0)
              : (tricksWonBySeat[2] || 0) + (tricksWonBySeat[4] || 0);
          const targetText =
            contractTeam === teamKey && contractTarget > 0 ? ` / Hedef ${contractTarget}` : '';
          baseMeta = `Takım El: ${teamTricks}${targetText}`;
        } else {
          const soloTricks = tricksWonBySeat[info.seat] || 0;
          const bidText =
            highestBidderSeat === info.seat && highestBid > 0 ? ` • İhale: ${highestBid}` : '';
          baseMeta = `Alınan: ${soloTricks}${bidText}`;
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

      const activeGift = activeGiftBySeat[info.seat];
      const existingGiftStage = existingCard.querySelector('.seat-gift-stage');
      if (activeGift && info.occupied) {
        if (existingGiftStage) {
          existingGiftStage.innerHTML = `
            <div class="gift-art-wrap">${getAnimatedGiftSvg(activeGift.gift.id)}</div>
            <div class="gift-stage-text">
              <span class="gift-stage-title">${activeGift.gift.label}</span>
              <span class="gift-stage-from">${activeGift.fromName}'dan</span>
            </div>
          `;
        } else {
          const stage = document.createElement('div');
          stage.className = 'seat-gift-stage';
          stage.innerHTML = `
            <div class="gift-art-wrap">${getAnimatedGiftSvg(activeGift.gift.id)}</div>
            <div class="gift-stage-text">
              <span class="gift-stage-title">${activeGift.gift.label}</span>
              <span class="gift-stage-from">${activeGift.fromName}'dan</span>
            </div>
          `;
          existingCard.appendChild(stage);
        }
      } else if (existingGiftStage) {
        existingGiftStage.remove();
      }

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
    const existing = peerConnections.get(remoteId);
    if (isInitiator && existing.signalingState === 'stable') {
      sendOfferToPeer(remoteId, existing);
    }
    return existing;
  }

  const pc = new RTCPeerConnection(rtcConfig);
  peerConnections.set(remoteId, pc);
  iceStateById.set(remoteId, pc.iceConnectionState || 'new');

  if (localStream) {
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
    event.track.onunmute = () => {
      attachStreamToSeatVideo(remoteId, stream);
      renderSeats();
    };
    attachStreamToSeatVideo(remoteId, stream);
    renderSeats();
  };

  pc.oniceconnectionstatechange = () => {
    iceStateById.set(remoteId, pc.iceConnectionState);
    if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
      const stream = remoteStreamsById.get(remoteId);
      if (stream) attachStreamToSeatVideo(remoteId, stream);
    } else if (pc.iceConnectionState === 'failed') {
      sendOfferToPeer(remoteId, pc);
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
      const shouldInitiate = String(selfId) > String(s.playerId);
      createPeerConnection(s.playerId, shouldInitiate);
    }
  });
}

openScoreBtn.addEventListener('click', () => {
  renderScoreModal();
  scoreModal.classList.remove('hidden');
});

closeScoreBtn.addEventListener('click', () => {
  scoreModal.classList.add('hidden');
});

seatPickBtns.forEach((btn) => {
  btn.addEventListener('click', async () => {
    const chosenSeat = Number(btn.dataset.seat);
    seatPickBtns.forEach((b) => (b.disabled = true));
    statusMsg.textContent = 'Bağlanılıyor...';

    await initMedia();
    socket.emit('select-seat', {
      name: nameInput.value,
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
  e.stopPropagation();
  syncGiftTargetDropdown();
  const willOpen = giftPopover.classList.contains('hidden');
  setGiftPopoverOpen(willOpen);
});

closeGiftBtn?.addEventListener('click', () => {
  setGiftPopoverOpen(false);
});

document.addEventListener('click', (e) => {
  if (!giftPopover || giftPopover.classList.contains('hidden')) return;
  if (!giftPopover.contains(e.target) && e.target !== openGiftBtn) {
    setGiftPopoverOpen(false);
  }
});

giftBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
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

placeBidBtn.addEventListener('click', () => {
  socket.emit('place-bid', Number(bidInput.value));
});

passBidBtn.addEventListener('click', () => {
  socket.emit('pass-bid');
});

trumpBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    socket.emit('choose-trump', btn.dataset.suit);
  });
});

toggleCamBtn.addEventListener('click', () => {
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

socket.on('lobby-state', ({ seats, mode, phase, trumpSuit, scores }) => {
  seatsState = seats || [];
  currentMode = mode || 'paired-closed';
  currentPhase = phase || 'lobby';
  if (trumpSuit !== undefined) currentTrump = trumpSuit;
  if (scores) latestScores = scores;
  modeSelect.value = currentMode;
  updateTrumpDisplay();
  renderSeats();
});

socket.on('seat-confirmed', ({ selfId: id, selfSeat: seat, mode, phase, trumpSuit, scores, seats }) => {
  selfId = id;
  selfSeat = seat;
  currentMode = mode;
  currentPhase = phase;
  if (trumpSuit !== undefined) currentTrump = trumpSuit;
  if (scores) latestScores = scores;
  seatsState = seats || [];
  modeSelect.value = currentMode;
  statusMsg.textContent = '';

  seatModal.classList.add('hidden');
  tableApp.classList.remove('hidden');

  updateTrumpDisplay();
  updateTurnUI();
  renderSeats();
  syncPeerConnectionsForSeats();
});

socket.on('seats-updated', (seats) => {
  seatsState = seats || [];
  renderSeats();
  syncPeerConnectionsForSeats();
});

socket.on('mode-updated', ({ mode, trumpSuit, seats }) => {
  currentMode = mode;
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

socket.on('round-started', (data) => {
  clearTrickCollectTimer();
  clearTrickGifts();
  currentMode = data.mode;
  currentPhase = data.phase;
  currentTrump = data.trumpSuit || null;
  currentTurnSeat = data.turnSeat;
  highestBid = data.highestBid || 0;
  highestBidderSeat = data.highestBidderSeat || null;
  hasAnyBid = Boolean(data.hasAnyBid);
  contractTeam = data.contractTeam || null;
  contractTarget = data.contractTarget || 0;
  if (data.scores) latestScores = data.scores;
  myHand = data.hand || [];
  seatsState = data.seats || seatsState;
  currentTrick = [];
  isCollectingTrick = false;
  tricksWonBySeat = { 1: 0, 2: 0, 3: 0, 4: 0 };

  if (data.roundNumber > 1) {
    showToast(`Tur #${data.roundNumber} başladı! Kartlar dağıtıldı.`);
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
  showToast(`${roundSummary || 'Tur bitti!'} Yeni tur hazırlanıyor...`);
  updateTurnUI();
  renderHand();
  renderSeats();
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
  statusMsg.textContent = msg;
  showToast(msg);
  seatPickBtns.forEach((btn) => {
    const btnSeat = Number(btn.dataset.seat);
    const info = seatsState.find((s) => s.seat === btnSeat);
    btn.disabled = Boolean(info && info.occupied);
  });
});

socket.on('webrtc-signal', async ({ senderId, signal }) => {
  if (!selfId || !senderId || senderId === selfId) return;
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