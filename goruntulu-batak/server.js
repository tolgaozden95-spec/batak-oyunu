const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;

const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

const GAME_MODES = {
  PAIRED_CLOSED: 'paired-closed',
  AUCTION: 'auction',
  SPADES: 'spades'
};

const GIFTS = {
  tea: { id: 'tea', label: 'Çay', icon: '🍵' },
  coffee: { id: 'coffee', label: 'Türk Kahvesi', icon: '☕' },
  zurna: { id: 'zurna', label: 'Zurna Dürüm', icon: '🌯' }
};

app.use(express.static(path.join(__dirname, 'public')));

const rooms = new Map();
const socketToRoom = new Map();

function sanitizeTargetScore(rawScore) {
  const num = Number(rawScore);
  if (!Number.isFinite(num)) return 101;
  return Math.max(10, Math.min(2000, Math.round(num)));
}

function createInitialGameState(mode = GAME_MODES.PAIRED_CLOSED, targetScore = 101) {
  return {
    mode,
    targetScore: sanitizeTargetScore(targetScore),
    phase: 'lobby',
    dealerSeat: 1,
    deck: [],
    trumpSuit: mode === GAME_MODES.SPADES ? 'spades' : null,
    leadSuit: null,
    turnSeat: null,
    trick: [],
    highestBid: 0,
    highestBidderSeat: null,
    hasAnyBid: false,
    passedSeats: new Set(),
    contractTeam: null,
    contractTarget: 0,
    tricksWonBySeat: { 1: 0, 2: 0, 3: 0, 4: 0 },
    scores: { teamA: 0, teamB: 0, soloBySeat: { 1: 0, 2: 0, 3: 0, 4: 0 } },
    roundNumber: 0,
    gameOver: false,
    winnerSummary: null
  };
}

function createRoom({ name, password, mode, targetScore, creatorSocketId }) {
  const id = `masa-${crypto.randomBytes(3).toString('hex')}`;
  const cleanName =
    typeof name === 'string' && name.trim()
      ? name.trim().slice(0, 24)
      : 'Özel Masa';
  const cleanPassword =
    typeof password === 'string' && password.trim() ? password.trim().slice(0, 20) : '';
  const initialMode = Object.values(GAME_MODES).includes(mode)
    ? mode
    : GAME_MODES.PAIRED_CLOSED;

  const room = {
    id,
    name: cleanName,
    password: cleanPassword,
    hasPassword: Boolean(cleanPassword),
    hostId: creatorSocketId || null,
    playersBySeat: new Map(),
    socketToSeat: new Map(),
    spectators: new Map(),
    nextRoundTimeout: null,
    gameState: createInitialGameState(initialMode, targetScore)
  };

  rooms.set(id, room);
  return room;
}

function clearNextRoundTimer(room) {
  if (!room) return;
  if (room.nextRoundTimeout) {
    clearTimeout(room.nextRoundTimeout);
    room.nextRoundTimeout = null;
  }
}

function getRightSeat(seat) {
  return seat === 4 ? 1 : seat + 1;
}

function getTeamBySeat(seat) {
  return seat === 1 || seat === 3 ? 'teamA' : 'teamB';
}

function getOrderedSeatsWithPlayers(room) {
  return [1, 2, 3, 4]
    .map((s) => room.playersBySeat.get(s))
    .filter(Boolean);
}

function getHostSeat(room) {
  if (!room || !room.hostId) return null;
  const seat = room.socketToSeat.get(room.hostId);
  return seat || null;
}

function getPublicSeatsState(room) {
  return [1, 2, 3, 4].map((seat) => {
    const p = room.playersBySeat.get(seat);
    return {
      seat,
      team: getTeamBySeat(seat),
      occupied: Boolean(p),
      playerId: p ? p.id : null,
      name: p ? p.name : null,
      isHost: Boolean(p && p.id === room.hostId),
      isDealer: room.gameState.dealerSeat === seat,
      handCount: p ? p.hand.length : 0,
      tricksWon: room.gameState.tricksWonBySeat[seat] || 0
    };
  });
}

function getSpectatorsList(room) {
  return Array.from(room.spectators.values());
}

function getRoomListPayload() {
  const list = [];
  for (const room of rooms.values()) {
    const occupiedCount = room.playersBySeat.size;
    const hostPlayer = Array.from(room.playersBySeat.values()).find((p) => p.id === room.hostId);
    list.push({
      id: room.id,
      name: room.name,
      hasPassword: room.hasPassword,
      mode: room.gameState.mode,
      targetScore: room.gameState.targetScore,
      phase: room.gameState.phase,
      playerCount: occupiedCount,
      maxPlayers: MAX_PLAYERS,
      spectatorCount: room.spectators.size,
      hostName: hostPlayer ? hostPlayer.name : 'Kurucu Bekleniyor'
    });
  }
  return list;
}

function broadcastRoomList() {
  io.emit('rooms-updated', getRoomListPayload());
}

function ensureHostIsValid(room) {
  if (!room) return;
  const hostInSeat =
    room.hostId && Array.from(room.playersBySeat.values()).some((p) => p.id === room.hostId);
  if (hostInSeat) return;

  const ordered = getOrderedSeatsWithPlayers(room);
  room.hostId = ordered.length > 0 ? ordered[0].id : null;
}

function getRoomPayloadForClient(room, socketId) {
  const seat = room.socketToSeat.get(socketId) || null;
  const isSpectator = room.spectators.has(socketId);
  return {
    roomId: room.id,
    roomName: room.name,
    hasPassword: room.hasPassword,
    hostId: room.hostId,
    isHost: room.hostId === socketId,
    isSpectator,
    selfId: socketId,
    selfSeat: seat,
    mode: room.gameState.mode,
    targetScore: room.gameState.targetScore,
    phase: room.gameState.phase,
    trumpSuit: room.gameState.trumpSuit,
    scores: room.gameState.scores,
    seats: getPublicSeatsState(room),
    spectators: getSpectatorsList(room)
  };
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function getHighestRankInTrick(trick, suit) {
  let highest = 0;
  for (const item of trick) {
    if (item.card.suit === suit && item.card.rank > highest) {
      highest = item.card.rank;
    }
  }
  return highest;
}

function isValidMove(hand, card, trick, leadSuit, trumpSuit) {
  if (!hand.some((c) => c.id === card.id)) {
    return { valid: false, reason: 'Bu kart elinde yok.' };
  }
  if (!leadSuit || trick.length === 0) {
    return { valid: true };
  }

  const hasLeadSuit = hand.some((c) => c.suit === leadSuit);
  if (hasLeadSuit) {
    if (card.suit !== leadSuit) {
      return { valid: false, reason: 'Yerdeki kartın renginden kart atmalısın.' };
    }

    const trumpPlayedInTrick = Boolean(
      trumpSuit && trick.some((item) => item.card.suit === trumpSuit)
    );
    if (trumpPlayedInTrick) {
      return { valid: true };
    }

    const highestLeadRank = getHighestRankInTrick(trick, leadSuit);
    const hasHigherLeadCard = hand.some((c) => c.suit === leadSuit && c.rank > highestLeadRank);
    if (hasHigherLeadCard && card.rank <= highestLeadRank) {
      return {
        valid: false,
        reason: 'Elinde yerdeki en büyük karttan daha yükseği var, yükseltmek zorundasın!'
      };
    }
    return { valid: true };
  }

  return { valid: true };
}

function determineTrickWinner(trick, leadSuit, trumpSuit) {
  let winner = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const candidate = trick[i];
    const winCard = winner.card;
    const candCard = candidate.card;
    const winIsTrump = winCard.suit === trumpSuit;
    const candIsTrump = candCard.suit === trumpSuit;

    if (candIsTrump && !winIsTrump) {
      winner = candidate;
    } else if (candIsTrump && winIsTrump) {
      if (candCard.rank > winCard.rank) winner = candidate;
    } else if (!winIsTrump && candCard.suit === leadSuit && winCard.suit === leadSuit) {
      if (candCard.rank > winCard.rank) winner = candidate;
    }
  }
  return winner;
}

function doesTrumpSlamOpponent(trick, leadSuit, trumpSuit, trumpCard, attackerSeat, mode) {
  if (!trick || trick.length === 0 || !trumpSuit || trumpCard.suit !== trumpSuit) {
    return null;
  }
  const currentLeader = determineTrickWinner(trick, leadSuit, trumpSuit);
  if (!currentLeader) return null;

  const leaderIsTrump = currentLeader.card.suit === trumpSuit;
  if (leaderIsTrump) {
    return null;
  }

  if (mode === GAME_MODES.PAIRED_CLOSED) {
    if (getTeamBySeat(currentLeader.seat) === getTeamBySeat(attackerSeat)) {
      return null;
    }
  } else if (currentLeader.seat === attackerSeat) {
    return null;
  }

  return currentLeader;
}

function finalizeAuctionWinner(room, bidAmount) {
  const gs = room.gameState;
  const winnerSeat = gs.highestBidderSeat;
  gs.highestBid = bidAmount;
  gs.contractTarget = bidAmount;
  gs.contractTeam = getTeamBySeat(winnerSeat);
  gs.phase = 'choosing-trump';
  gs.turnSeat = winnerSeat;

  io.to(room.id).emit('auction-completed', {
    winnerSeat,
    winnerName: room.playersBySeat.get(winnerSeat)?.name || `Koltuk ${winnerSeat}`,
    bid: bidAmount,
    contractTeam: gs.contractTeam,
    turnSeat: gs.turnSeat
  });
}

function advanceBidTurn(room) {
  const gs = room.gameState;
  const activeSeats = [1, 2, 3, 4].filter(
    (s) => room.playersBySeat.has(s) && !gs.passedSeats.has(s)
  );

  if (!gs.hasAnyBid && gs.passedSeats.size >= MAX_PLAYERS) {
    const fallbackSeat = getRightSeat(gs.dealerSeat);
    gs.highestBidderSeat = fallbackSeat;
    finalizeAuctionWinner(room, 7);
    return;
  }

  if (gs.hasAnyBid && activeSeats.length === 1 && activeSeats[0] === gs.highestBidderSeat) {
    finalizeAuctionWinner(room, gs.highestBid);
    return;
  }

  let candidateSeat = getRightSeat(gs.turnSeat);
  for (let i = 0; i < 4; i++) {
    if (room.playersBySeat.has(candidateSeat) && !gs.passedSeats.has(candidateSeat)) {
      gs.turnSeat = candidateSeat;
      io.to(room.id).emit('bid-turn-changed', {
        turnSeat: gs.turnSeat,
        highestBid: gs.highestBid,
        highestBidderSeat: gs.highestBidderSeat,
        hasAnyBid: gs.hasAnyBid
      });
      return;
    }
    candidateSeat = getRightSeat(candidateSeat);
  }

  const fallbackSeat = gs.hasAnyBid ? gs.highestBidderSeat : getRightSeat(gs.dealerSeat);
  const fallbackBid = gs.hasAnyBid ? gs.highestBid : 7;
  gs.highestBidderSeat = fallbackSeat;
  finalizeAuctionWinner(room, fallbackBid);
}

// Her el alınan el sayısı doğrudan puana eklenir (10 katı yok)
function calculateAndApplyScores(room) {
  const gs = room.gameState;
  const tricks = gs.tricksWonBySeat;
  let roundSummary = '';
  let gameOver = false;
  let winnerSummary = null;

  if (gs.mode === GAME_MODES.PAIRED_CLOSED) {
    const teamAtricks = (tricks[1] || 0) + (tricks[3] || 0);
    const teamBtricks = (tricks[2] || 0) + (tricks[4] || 0);
    const target = gs.contractTarget || 7;
    const teamLabel = gs.contractTeam === 'teamA' ? 'Takım A (1-3)' : 'Takım B (2-4)';
    const activeTricks = gs.contractTeam === 'teamA' ? teamAtricks : teamBtricks;

    if (gs.contractTeam === 'teamA') {
      if (teamAtricks >= target) {
        gs.scores.teamA += teamAtricks;
      } else {
        gs.scores.teamA -= target;
      }
      gs.scores.teamB += teamBtricks;
    } else {
      if (teamBtricks >= target) {
        gs.scores.teamB += teamBtricks;
      } else {
        gs.scores.teamB -= target;
      }
      gs.scores.teamA += teamAtricks;
    }

    roundSummary =
      activeTricks >= target
        ? `${teamLabel} sözünü tuttu (+${activeTricks} puan)!`
        : `${teamLabel} battı! (${activeTricks}/${target}, -${target} puan)`;

    if (gs.scores.teamA >= gs.targetScore || gs.scores.teamB >= gs.targetScore) {
      gameOver = true;
      if (gs.scores.teamA > gs.scores.teamB) {
        winnerSummary = `Oyun Bitti! Kazanan: Takım A (${gs.scores.teamA} / ${gs.targetScore} puan)`;
      } else if (gs.scores.teamB > gs.scores.teamA) {
        winnerSummary = `Oyun Bitti! Kazanan: Takım B (${gs.scores.teamB} / ${gs.targetScore} puan)`;
      } else {
        winnerSummary = `Oyun Bitti! Berabere (${gs.scores.teamA} puan)`;
      }
    }
  } else if (gs.mode === GAME_MODES.AUCTION) {
    const winnerSeat = gs.highestBidderSeat;
    const wonByBidder = tricks[winnerSeat] || 0;
    const target = gs.contractTarget || 7;
    const winnerName = room.playersBySeat.get(winnerSeat)?.name || `Koltuk ${winnerSeat}`;

    [1, 2, 3, 4].forEach((seat) => {
      if (!room.playersBySeat.has(seat)) return;
      if (seat === winnerSeat) {
        if (wonByBidder >= target) {
          gs.scores.soloBySeat[seat] += wonByBidder;
        } else {
          gs.scores.soloBySeat[seat] -= target;
        }
      } else {
        gs.scores.soloBySeat[seat] += tricks[seat] || 0;
      }
    });

    roundSummary =
      wonByBidder >= target
        ? `${winnerName} ihaleyi çıkardı (+${wonByBidder} puan)!`
        : `${winnerName} battı! (${wonByBidder}/${target}, -${target} puan)`;

    const reachedSeats = [1, 2, 3, 4].filter(
      (s) => room.playersBySeat.has(s) && (gs.scores.soloBySeat[s] || 0) >= gs.targetScore
    );
    if (reachedSeats.length > 0) {
      gameOver = true;
      reachedSeats.sort((a, b) => (gs.scores.soloBySeat[b] || 0) - (gs.scores.soloBySeat[a] || 0));
      const champSeat = reachedSeats[0];
      const champName = room.playersBySeat.get(champSeat)?.name || `Koltuk ${champSeat}`;
      winnerSummary = `Oyun Bitti! Kazanan: ${champName} (${gs.scores.soloBySeat[champSeat]} / ${gs.targetScore} puan)`;
    }
  } else {
    [1, 2, 3, 4].forEach((seat) => {
      if (!room.playersBySeat.has(seat)) return;
      gs.scores.soloBySeat[seat] += tricks[seat] || 0;
    });
    roundSummary = 'Tur tamamlandı, alınan el kadar puan eklendi!';

    const reachedSeats = [1, 2, 3, 4].filter(
      (s) => room.playersBySeat.has(s) && (gs.scores.soloBySeat[s] || 0) >= gs.targetScore
    );
    if (reachedSeats.length > 0) {
      gameOver = true;
      reachedSeats.sort((a, b) => (gs.scores.soloBySeat[b] || 0) - (gs.scores.soloBySeat[a] || 0));
      const champSeat = reachedSeats[0];
      const champName = room.playersBySeat.get(champSeat)?.name || `Koltuk ${champSeat}`;
      winnerSummary = `Oyun Bitti! Kazanan: ${champName} (${gs.scores.soloBySeat[champSeat]} / ${gs.targetScore} puan)`;
    }
  }

  gs.gameOver = gameOver;
  gs.winnerSummary = winnerSummary;

  return {
    scores: gs.scores,
    roundSummary,
    gameOver,
    winnerSummary,
    targetScore: gs.targetScore
  };
}

// İlk dağıtımda masa kurucusu dağıtır; sonraki her elde kurucunun/önceki dağıtıcının sağı dağıtır
function startNewRound(room, isFreshMatch = false) {
  clearNextRoundTimer(room);
  const orderedPlayers = getOrderedSeatsWithPlayers(room);
  if (orderedPlayers.length !== MAX_PLAYERS) return;

  const gs = room.gameState;

  if (isFreshMatch || gs.roundNumber === 0) {
    gs.roundNumber = 1;
    gs.gameOver = false;
    gs.winnerSummary = null;
    gs.scores = { teamA: 0, teamB: 0, soloBySeat: { 1: 0, 2: 0, 3: 0, 4: 0 } };
    const hostSeat = getHostSeat(room);
    gs.dealerSeat = hostSeat || orderedPlayers[0].seat || 1;
  } else {
    gs.roundNumber += 1;
    gs.dealerSeat = getRightSeat(gs.dealerSeat);
  }

  gs.deck = createDeck();
  gs.trick = [];
  gs.leadSuit = null;
  gs.tricksWonBySeat = { 1: 0, 2: 0, 3: 0, 4: 0 };

  gs.highestBid = 0;
  gs.highestBidderSeat = null;
  gs.hasAnyBid = false;
  gs.passedSeats = new Set();
  gs.contractTeam = null;
  gs.contractTarget = 0;

  orderedPlayers.forEach((p, idx) => {
    p.hand = gs.deck.slice(idx * 13, (idx + 1) * 13);
  });

  if (gs.mode === GAME_MODES.SPADES) {
    gs.trumpSuit = 'spades';
    gs.phase = 'playing';
    gs.turnSeat = getRightSeat(gs.dealerSeat);
  } else {
    gs.trumpSuit = null;
    gs.phase = 'bidding';
    gs.turnSeat = getRightSeat(gs.dealerSeat);
  }

  const seatsSnapshot = getPublicSeatsState(room);
  [1, 2, 3, 4].forEach((seat) => {
    const p = room.playersBySeat.get(seat);
    if (!p) return;
    io.to(p.id).emit('round-started', {
      roundNumber: gs.roundNumber,
      mode: gs.mode,
      targetScore: gs.targetScore,
      phase: gs.phase,
      dealerSeat: gs.dealerSeat,
      trumpSuit: gs.trumpSuit,
      turnSeat: gs.turnSeat,
      highestBid: gs.highestBid,
      highestBidderSeat: gs.highestBidderSeat,
      hasAnyBid: gs.hasAnyBid,
      contractTeam: gs.contractTeam,
      contractTarget: gs.contractTarget,
      scores: gs.scores,
      hand: p.hand,
      seats: seatsSnapshot
    });
  });

  room.spectators.forEach((_, specId) => {
    io.to(specId).emit('round-started', {
      roundNumber: gs.roundNumber,
      mode: gs.mode,
      targetScore: gs.targetScore,
      phase: gs.phase,
      dealerSeat: gs.dealerSeat,
      trumpSuit: gs.trumpSuit,
      turnSeat: gs.turnSeat,
      highestBid: gs.highestBid,
      highestBidderSeat: gs.highestBidderSeat,
      hasAnyBid: gs.hasAnyBid,
      contractTeam: gs.contractTeam,
      contractTarget: gs.contractTarget,
      scores: gs.scores,
      hand: [],
      seats: seatsSnapshot
    });
  });

  broadcastRoomList();
}

function getCurrentRoomForSocket(socketId) {
  const roomId = socketToRoom.get(socketId);
  if (!roomId) return null;
  return rooms.get(roomId) || null;
}

function removeSocketFromCurrentRoom(socket, reasonMessage = null) {
  const room = getCurrentRoomForSocket(socket.id);
  if (!room) return;

  socket.leave(room.id);
  socketToRoom.delete(socket.id);

  const wasSpectator = room.spectators.has(socket.id);
  if (wasSpectator) {
    room.spectators.delete(socket.id);
  }

  const seat = room.socketToSeat.get(socket.id);
  if (seat) {
    room.playersBySeat.delete(seat);
    room.socketToSeat.delete(socket.id);
    clearNextRoundTimer(room);

    if (room.hostId === socket.id) {
      room.hostId = null;
      ensureHostIsValid(room);
    }

    if (getOrderedSeatsWithPlayers(room).length < MAX_PLAYERS && room.gameState.phase !== 'lobby') {
      room.gameState.phase = 'lobby';
      room.gameState.trick = [];
      room.gameState.leadSuit = null;
      io.to(room.id).emit(
        'game-reset',
        reasonMessage || 'Bir oyuncu ayrıldı, koltuk seçimine dönüldü.'
      );
    }

    io.to(room.id).emit('host-updated', {
      hostId: room.hostId,
      seats: getPublicSeatsState(room)
    });
    io.to(room.id).emit('player-left', {
      leftId: socket.id,
      seats: getPublicSeatsState(room)
    });
  } else if (wasSpectator) {
    io.to(room.id).emit('spectators-updated', getSpectatorsList(room));
  }

  if (room.playersBySeat.size === 0 && room.spectators.size === 0) {
    clearNextRoundTimer(room);
    rooms.delete(room.id);
  }

  broadcastRoomList();
}

io.on('connection', (socket) => {
  socket.emit('rooms-updated', getRoomListPayload());

  socket.on('get-rooms', () => {
    socket.emit('rooms-updated', getRoomListPayload());
  });

  socket.on('create-room', ({ name, password, mode, targetScore }) => {
    removeSocketFromCurrentRoom(socket);

    const room = createRoom({
      name,
      password,
      mode,
      targetScore,
      creatorSocketId: socket.id
    });

    socket.join(room.id);
    socketToRoom.set(socket.id, room.id);

    socket.emit('room-joined', getRoomPayloadForClient(room, socket.id));
    broadcastRoomList();
  });

  socket.on('join-room', ({ roomId, password }) => {
    const room = rooms.get(roomId);
    if (!room) {
      socket.emit('room-error', 'Seçilen masa bulunamadı veya kapatıldı.');
      socket.emit('rooms-updated', getRoomListPayload());
      return;
    }

    if (room.hasPassword) {
      const provided = typeof password === 'string' ? password.trim() : '';
      if (provided !== room.password) {
        socket.emit('room-error', 'Masa şifresi hatalı.');
        return;
      }
    }

    removeSocketFromCurrentRoom(socket);

    socket.join(room.id);
    socketToRoom.set(socket.id, room.id);

    socket.emit('room-joined', getRoomPayloadForClient(room, socket.id));
    broadcastRoomList();
  });

  socket.on('leave-room', () => {
    removeSocketFromCurrentRoom(socket);
    socket.emit('left-room');
    socket.emit('rooms-updated', getRoomListPayload());
  });

  socket.on('join-spectator', ({ name }) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) {
      socket.emit('game-error', 'Önce bir masaya katılmalısın.');
      return;
    }

    if (room.socketToSeat.has(socket.id)) {
      socket.emit('game-error', 'Zaten bir koltukta oturuyorsun.');
      return;
    }

    const specName =
      typeof name === 'string' && name.trim()
        ? name.trim().slice(0, 16)
        : `İzleyici ${room.spectators.size + 1}`;

    room.spectators.set(socket.id, {
      id: socket.id,
      name: specName
    });

    socket.emit('spectator-confirmed', {
      selfId: socket.id,
      roomId: room.id,
      roomName: room.name,
      hostId: room.hostId,
      isHost: room.hostId === socket.id,
      isSpectator: true,
      mode: room.gameState.mode,
      targetScore: room.gameState.targetScore,
      phase: room.gameState.phase,
      trumpSuit: room.gameState.trumpSuit,
      scores: room.gameState.scores,
      seats: getPublicSeatsState(room),
      spectators: getSpectatorsList(room)
    });

    io.to(room.id).emit('spectators-updated', getSpectatorsList(room));
    broadcastRoomList();
  });

  socket.on('select-seat', ({ name, seat }) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) {
      socket.emit('game-error', 'Önce bir masaya katılmalısın.');
      return;
    }

    const targetSeat = Number(seat);
    if (![1, 2, 3, 4].includes(targetSeat)) {
      socket.emit('game-error', 'Geçersiz koltuk seçimi.');
      return;
    }

    if (room.socketToSeat.has(socket.id)) {
      socket.emit('game-error', 'Zaten masada bir koltuğa oturdun.');
      return;
    }

    if (room.playersBySeat.has(targetSeat)) {
      socket.emit('game-error', `Koltuk ${targetSeat} şu an dolu.`);
      return;
    }

    if (room.spectators.has(socket.id)) {
      room.spectators.delete(socket.id);
      io.to(room.id).emit('spectators-updated', getSpectatorsList(room));
    }

    const playerName =
      typeof name === 'string' && name.trim()
        ? name.trim().slice(0, 16)
        : `Oyuncu ${targetSeat}`;

    room.playersBySeat.set(targetSeat, {
      id: socket.id,
      name: playerName,
      seat: targetSeat,
      hand: []
    });
    room.socketToSeat.set(socket.id, targetSeat);

    if (!room.hostId) {
      room.hostId = socket.id;
    }

    const seatsState = getPublicSeatsState(room);
    socket.emit('seat-confirmed', {
      selfId: socket.id,
      selfSeat: targetSeat,
      isSpectator: false,
      hostId: room.hostId,
      isHost: room.hostId === socket.id,
      mode: room.gameState.mode,
      targetScore: room.gameState.targetScore,
      phase: room.gameState.phase,
      trumpSuit: room.gameState.trumpSuit,
      scores: room.gameState.scores,
      seats: seatsState
    });

    io.to(room.id).emit('host-updated', {
      hostId: room.hostId,
      seats: seatsState
    });
    io.to(room.id).emit('seats-updated', seatsState);
    broadcastRoomList();
  });

  socket.on('select-mode', (selectedMode) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;
    if (room.hostId !== socket.id) {
      socket.emit('game-error', 'Modu yalnızca masa kurucusu değiştirebilir.');
      return;
    }
    if (!Object.values(GAME_MODES).includes(selectedMode)) return;

    room.gameState.mode = selectedMode;
    if (room.gameState.mode === GAME_MODES.SPADES) {
      room.gameState.trumpSuit = 'spades';
    }
    io.to(room.id).emit('mode-updated', {
      mode: room.gameState.mode,
      targetScore: room.gameState.targetScore,
      trumpSuit: room.gameState.trumpSuit,
      seats: getPublicSeatsState(room)
    });
    broadcastRoomList();
  });

  socket.on('start-game', () => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) {
      socket.emit('game-error', 'Masa bulunamadı.');
      return;
    }
    if (room.hostId !== socket.id) {
      socket.emit('game-error', 'Oyunu yalnızca masa kurucusu başlatabilir.');
      return;
    }

    const orderedPlayers = getOrderedSeatsWithPlayers(room);
    if (orderedPlayers.length < MAX_PLAYERS) {
      socket.emit('game-error', `4 koltuk da dolmalı (${orderedPlayers.length}/4).`);
      return;
    }
    startNewRound(room, true);
  });

  socket.on('send-gift', ({ toSeat, giftId }) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;

    const fromSeat = room.socketToSeat.get(socket.id);
    const spectator = room.spectators.get(socket.id);
    if (!fromSeat && !spectator) return;

    const targetSeat = Number(toSeat);
    const gift = GIFTS[giftId];
    if (![1, 2, 3, 4].includes(targetSeat) || !gift) return;

    const targetPlayer = room.playersBySeat.get(targetSeat);
    if (!targetPlayer) {
      socket.emit('game-error', `Koltuk ${targetSeat} şu an boş.`);
      return;
    }

    const senderName = fromSeat
      ? room.playersBySeat.get(fromSeat)?.name || `Koltuk ${fromSeat}`
      : spectator?.name || 'İzleyici';

    io.to(room.id).emit('gift-received', {
      fromSeat: fromSeat || null,
      fromName: senderName,
      toSeat: targetSeat,
      toName: targetPlayer.name,
      gift
    });
  });

  socket.on('place-bid', (rawBid) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;
    if (room.spectators.has(socket.id)) {
      socket.emit('game-error', 'İzleyiciler ihale veremez.');
      return;
    }

    const gs = room.gameState;
    if (gs.phase !== 'bidding') {
      socket.emit('game-error', 'Şu an ihale aşamasında değiliz.');
      return;
    }

    const seat = room.socketToSeat.get(socket.id);
    if (!seat || seat !== gs.turnSeat) {
      socket.emit('game-error', 'İhale sırası sende değil.');
      return;
    }

    const bid = Number(rawBid);
    if (!Number.isInteger(bid) || bid < 8 || bid > 13) {
      socket.emit('game-error', 'İhale en az 8 ve en fazla 13 olabilir.');
      return;
    }

    const minRequired = gs.hasAnyBid ? gs.highestBid + 1 : 8;
    if (bid < minRequired) {
      socket.emit('game-error', `İhaleyi yükseltmek için en az ${minRequired} demelisin.`);
      return;
    }

    gs.highestBid = bid;
    gs.highestBidderSeat = seat;
    gs.hasAnyBid = true;

    io.to(room.id).emit('bid-placed', {
      bidderSeat: seat,
      bidderName: room.playersBySeat.get(seat)?.name || `Koltuk ${seat}`,
      bid
    });

    advanceBidTurn(room);
  });

  socket.on('pass-bid', () => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;
    if (room.spectators.has(socket.id)) {
      socket.emit('game-error', 'İzleyiciler pas geçemez.');
      return;
    }

    const gs = room.gameState;
    if (gs.phase !== 'bidding') {
      socket.emit('game-error', 'Şu an ihale aşamasında değiliz.');
      return;
    }

    const seat = room.socketToSeat.get(socket.id);
    if (!seat || seat !== gs.turnSeat) {
      socket.emit('game-error', 'İhale sırası sende değil.');
      return;
    }

    gs.passedSeats.add(seat);

    io.to(room.id).emit('bid-passed', {
      seat,
      name: room.playersBySeat.get(seat)?.name || `Koltuk ${seat}`
    });

    advanceBidTurn(room);
  });

  socket.on('choose-trump', (suit) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;
    if (room.spectators.has(socket.id)) {
      socket.emit('game-error', 'İzleyiciler koz seçemez.');
      return;
    }

    const gs = room.gameState;
    if (gs.phase !== 'choosing-trump') {
      socket.emit('game-error', 'Şu an koz seçme aşamasında değiliz.');
      return;
    }

    const seat = room.socketToSeat.get(socket.id);
    if (!seat || seat !== gs.turnSeat) {
      socket.emit('game-error', 'Koz seçme sırası sende değil.');
      return;
    }

    if (!SUITS.includes(suit)) {
      socket.emit('game-error', 'Geçersiz koz rengi.');
      return;
    }

    gs.trumpSuit = suit;
    gs.phase = 'playing';
    gs.turnSeat = gs.highestBidderSeat;

    io.to(room.id).emit('trump-chosen', {
      trumpSuit: gs.trumpSuit,
      contractTeam: gs.contractTeam,
      contractTarget: gs.contractTarget,
      highestBidderSeat: gs.highestBidderSeat,
      turnSeat: gs.turnSeat
    });
  });

  socket.on('play-card', (cardId) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room) return;
    if (room.spectators.has(socket.id)) {
      socket.emit('game-error', 'İzleyiciler kart atamaz.');
      return;
    }

    const gs = room.gameState;
    if (gs.phase !== 'playing') {
      socket.emit('game-error', 'Şu an kart atma aşamasında değiliz.');
      return;
    }

    const seat = room.socketToSeat.get(socket.id);
    if (!seat || seat !== gs.turnSeat) {
      socket.emit('game-error', 'Sıra sende değil.');
      return;
    }

    const player = room.playersBySeat.get(seat);
    if (!player) return;

    const card = player.hand.find((c) => c.id === cardId);
    if (!card) {
      socket.emit('game-error', 'Kart bulunamadı.');
      return;
    }

    const check = isValidMove(player.hand, card, gs.trick, gs.leadSuit, gs.trumpSuit);
    if (!check.valid) {
      socket.emit('game-error', check.reason);
      return;
    }

    const victim = doesTrumpSlamOpponent(
      gs.trick,
      gs.leadSuit,
      gs.trumpSuit,
      card,
      seat,
      gs.mode
    );

    let slamPayload = null;
    if (victim) {
      slamPayload = {
        attackerName: player.name,
        attackerSeat: seat,
        victimName: victim.playerName,
        victimSeat: victim.seat,
        victimCard: victim.card,
        trumpCard: card
      };
    }

    player.hand = player.hand.filter((c) => c.id !== cardId);
    if (gs.trick.length === 0) {
      gs.leadSuit = card.suit;
    }

    gs.trick.push({
      playerId: socket.id,
      playerName: player.name,
      seat,
      card
    });

    io.to(room.id).emit('card-played', {
      playerId: socket.id,
      playerName: player.name,
      seat,
      card
    });

    if (slamPayload) {
      io.to(room.id).emit('trump-slammed', slamPayload);
    }

    socket.emit('hand-updated', player.hand);

    const orderedPlayers = getOrderedSeatsWithPlayers(room);
    if (gs.trick.length === orderedPlayers.length) {
      const winner = determineTrickWinner(gs.trick, gs.leadSuit, gs.trumpSuit);
      gs.tricksWonBySeat[winner.seat] = (gs.tricksWonBySeat[winner.seat] || 0) + 1;

      const finishedTrick = [...gs.trick];
      gs.trick = [];
      gs.leadSuit = null;
      gs.turnSeat = winner.seat;

      const cardsLeft = player.hand.length;
      io.to(room.id).emit('trick-completed', {
        winnerSeat: winner.seat,
        winnerName: winner.playerName,
        trick: finishedTrick,
        tricksWonBySeat: gs.tricksWonBySeat,
        nextTurnSeat: gs.turnSeat,
        cardsLeft
      });

      if (cardsLeft === 0) {
        const { scores, roundSummary, gameOver, winnerSummary, targetScore } =
          calculateAndApplyScores(room);

        if (gameOver) {
          gs.phase = 'game-over';
          io.to(room.id).emit('game-finished', {
            tricksWonBySeat: gs.tricksWonBySeat,
            scores,
            roundSummary,
            winnerSummary,
            targetScore
          });
        } else {
          gs.phase = 'round-over';
          io.to(room.id).emit('round-ended', {
            tricksWonBySeat: gs.tricksWonBySeat,
            scores,
            roundSummary,
            targetScore,
            nextRoundInMs: 3600
          });

          clearNextRoundTimer(room);
          room.nextRoundTimeout = setTimeout(() => {
            if (getOrderedSeatsWithPlayers(room).length === MAX_PLAYERS && !gs.gameOver) {
              startNewRound(room, false);
            }
          }, 3600);
        }
      }
    } else {
      gs.turnSeat = getRightSeat(gs.turnSeat);
      io.to(room.id).emit('turn-changed', {
        turnSeat: gs.turnSeat,
        leadSuit: gs.leadSuit
      });
    }
  });

  socket.on('webrtc-signal', ({ targetId, signal }) => {
    const room = getCurrentRoomForSocket(socket.id);
    if (!room || !targetId || !signal || !io.sockets.sockets.get(targetId)) return;
    if (!socketToRoom.has(targetId) || socketToRoom.get(targetId) !== room.id) return;

    io.to(targetId).emit('webrtc-signal', {
      senderId: socket.id,
      signal
    });
  });

  socket.on('disconnect', () => {
    removeSocketFromCurrentRoom(socket);
  });
});

server.listen(PORT, () => {
  console.log(`Batak sunucusu çalışıyor: http://localhost:${PORT}`);
});