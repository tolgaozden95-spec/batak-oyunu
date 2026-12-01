const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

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

const playersBySeat = new Map();
const socketToSeat = new Map();

let nextRoundTimeout = null;

const gameState = {
  mode: GAME_MODES.PAIRED_CLOSED,
  phase: 'lobby',
  dealerSeat: 1,
  deck: [],
  trumpSuit: 'spades',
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
  roundNumber: 0
};

function clearNextRoundTimer() {
  if (nextRoundTimeout) {
    clearTimeout(nextRoundTimeout);
    nextRoundTimeout = null;
  }
}

function getRightSeat(seat) {
  return seat === 4 ? 1 : seat + 1;
}

function getTeamBySeat(seat) {
  return seat === 1 || seat === 3 ? 'teamA' : 'teamB';
}

function getOrderedSeatsWithPlayers() {
  return [1, 2, 3, 4]
    .map((s) => playersBySeat.get(s))
    .filter(Boolean);
}

function getPublicSeatsState() {
  return [1, 2, 3, 4].map((seat) => {
    const p = playersBySeat.get(seat);
    return {
      seat,
      team: getTeamBySeat(seat),
      occupied: Boolean(p),
      playerId: p ? p.id : null,
      name: p ? p.name : null,
      handCount: p ? p.hand.length : 0,
      tricksWon: gameState.tricksWonBySeat[seat] || 0
    };
  });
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

function finalizeAuctionWinner(winnerSeat, bidAmount) {
  gameState.highestBidderSeat = winnerSeat;
  gameState.highestBid = bidAmount;
  gameState.contractTarget = bidAmount;
  gameState.contractTeam = getTeamBySeat(winnerSeat);
  gameState.phase = 'choosing-trump';
  gameState.turnSeat = winnerSeat;

  io.emit('auction-completed', {
    winnerSeat,
    winnerName: playersBySeat.get(winnerSeat)?.name || `Koltuk ${winnerSeat}`,
    bid: bidAmount,
    contractTeam: gameState.contractTeam,
    turnSeat: gameState.turnSeat
  });
}

function advanceBidTurn() {
  const activeSeats = [1, 2, 3, 4].filter(
    (s) => playersBySeat.has(s) && !gameState.passedSeats.has(s)
  );

  if (!gameState.hasAnyBid && gameState.passedSeats.size >= MAX_PLAYERS) {
    const fallbackSeat = getRightSeat(gameState.dealerSeat);
    finalizeAuctionWinner(fallbackSeat, 7);
    return;
  }

  if (gameState.hasAnyBid && activeSeats.length === 1 && activeSeats[0] === gameState.highestBidderSeat) {
    finalizeAuctionWinner(gameState.highestBidderSeat, gameState.highestBid);
    return;
  }

  let candidateSeat = getRightSeat(gameState.turnSeat);
  for (let i = 0; i < 4; i++) {
    if (playersBySeat.has(candidateSeat) && !gameState.passedSeats.has(candidateSeat)) {
      gameState.turnSeat = candidateSeat;
      io.emit('bid-turn-changed', {
        turnSeat: gameState.turnSeat,
        highestBid: gameState.highestBid,
        highestBidderSeat: gameState.highestBidderSeat,
        hasAnyBid: gameState.hasAnyBid
      });
      return;
    }
    candidateSeat = getRightSeat(candidateSeat);
  }

  const fallbackSeat = gameState.hasAnyBid
    ? gameState.highestBidderSeat
    : getRightSeat(gameState.dealerSeat);
  const fallbackBid = gameState.hasAnyBid ? gameState.highestBid : 7;
  finalizeAuctionWinner(fallbackSeat, fallbackBid);
}

function calculateAndApplyScores() {
  const tricks = gameState.tricksWonBySeat;
  let roundSummary = '';

  if (gameState.mode === GAME_MODES.PAIRED_CLOSED) {
    const teamAtricks = (tricks[1] || 0) + (tricks[3] || 0);
    const teamBtricks = (tricks[2] || 0) + (tricks[4] || 0);
    const target = gameState.contractTarget || 7;
    const teamLabel = gameState.contractTeam === 'teamA' ? 'Takım A (1-3)' : 'Takım B (2-4)';
    const activeTricks = gameState.contractTeam === 'teamA' ? teamAtricks : teamBtricks;

    if (gameState.contractTeam === 'teamA') {
      if (teamAtricks >= target) {
        gameState.scores.teamA += target * 10 + (teamAtricks - target);
      } else {
        gameState.scores.teamA -= target * 10;
      }
      gameState.scores.teamB += teamBtricks * 10;
    } else {
      if (teamBtricks >= target) {
        gameState.scores.teamB += target * 10 + (teamBtricks - target);
      } else {
        gameState.scores.teamB -= target * 10;
      }
      gameState.scores.teamA += teamAtricks * 10;
    }

    roundSummary =
      activeTricks >= target
        ? `${teamLabel} sözünü tuttu (${activeTricks}/${target})!`
        : `${teamLabel} battı! (${activeTricks}/${target})`;
  } else if (gameState.mode === GAME_MODES.AUCTION) {
    const winnerSeat = gameState.highestBidderSeat;
    const wonByBidder = tricks[winnerSeat] || 0;
    const target = gameState.contractTarget || 7;
    const winnerName = playersBySeat.get(winnerSeat)?.name || `Koltuk ${winnerSeat}`;

    [1, 2, 3, 4].forEach((seat) => {
      if (!playersBySeat.has(seat)) return;
      if (seat === winnerSeat) {
        if (wonByBidder >= target) {
          gameState.scores.soloBySeat[seat] += target * 10 + (wonByBidder - target);
        } else {
          gameState.scores.soloBySeat[seat] -= target * 10;
        }
      } else {
        gameState.scores.soloBySeat[seat] += (tricks[seat] || 0) * 10;
      }
    });

    roundSummary =
      wonByBidder >= target
        ? `${winnerName} ihaleyi çıkardı (${wonByBidder}/${target})!`
        : `${winnerName} battı! (${wonByBidder}/${target})`;
  } else {
    [1, 2, 3, 4].forEach((seat) => {
      if (!playersBySeat.has(seat)) return;
      gameState.scores.soloBySeat[seat] += (tricks[seat] || 0) * 10;
    });
    roundSummary = 'Tur tamamlandı, puanlar eklendi!';
  }

  return { scores: gameState.scores, roundSummary };
}

function startNewRound() {
  clearNextRoundTimer();
  const orderedPlayers = getOrderedSeatsWithPlayers();
  if (orderedPlayers.length !== MAX_PLAYERS) return;

  if (gameState.roundNumber > 0) {
    gameState.dealerSeat = getRightSeat(gameState.dealerSeat);
  }
  gameState.roundNumber += 1;
  gameState.deck = createDeck();
  gameState.trick = [];
  gameState.leadSuit = null;
  gameState.tricksWonBySeat = { 1: 0, 2: 0, 3: 0, 4: 0 };

  gameState.highestBid = 0;
  gameState.highestBidderSeat = null;
  gameState.hasAnyBid = false;
  gameState.passedSeats = new Set();
  gameState.contractTeam = null;
  gameState.contractTarget = 0;

  orderedPlayers.forEach((p, idx) => {
    p.hand = gameState.deck.slice(idx * 13, (idx + 1) * 13);
  });

  if (gameState.mode === GAME_MODES.SPADES) {
    gameState.trumpSuit = 'spades';
    gameState.phase = 'playing';
    gameState.turnSeat = getRightSeat(gameState.dealerSeat);
  } else {
    gameState.trumpSuit = null;
    gameState.phase = 'bidding';
    gameState.turnSeat = getRightSeat(gameState.dealerSeat);
  }

  [1, 2, 3, 4].forEach((seat) => {
    const p = playersBySeat.get(seat);
    if (!p) return;
    io.to(p.id).emit('round-started', {
      roundNumber: gameState.roundNumber,
      mode: gameState.mode,
      phase: gameState.phase,
      dealerSeat: gameState.dealerSeat,
      trumpSuit: gameState.trumpSuit,
      turnSeat: gameState.turnSeat,
      highestBid: gameState.highestBid,
      highestBidderSeat: gameState.highestBidderSeat,
      hasAnyBid: gameState.hasAnyBid,
      contractTeam: gameState.contractTeam,
      contractTarget: gameState.contractTarget,
      scores: gameState.scores,
      hand: p.hand,
      seats: getPublicSeatsState()
    });
  });
}

io.on('connection', (socket) => {
  socket.emit('lobby-state', {
    seats: getPublicSeatsState(),
    mode: gameState.mode,
    phase: gameState.phase,
    trumpSuit: gameState.trumpSuit,
    scores: gameState.scores
  });

  socket.on('select-seat', ({ name, seat }) => {
    const targetSeat = Number(seat);
    if (![1, 2, 3, 4].includes(targetSeat)) {
      socket.emit('game-error', 'Geçersiz koltuk seçimi.');
      return;
    }

    if (socketToSeat.has(socket.id)) {
      socket.emit('game-error', 'Zaten masada bir koltuğa oturdun.');
      return;
    }

    if (playersBySeat.has(targetSeat)) {
      socket.emit('game-error', `Koltuk ${targetSeat} şu an dolu.`);
      return;
    }

    const playerName =
      typeof name === 'string' && name.trim()
        ? name.trim().slice(0, 16)
        : `Oyuncu ${targetSeat}`;

    playersBySeat.set(targetSeat, {
      id: socket.id,
      name: playerName,
      seat: targetSeat,
      hand: []
    });
    socketToSeat.set(socket.id, targetSeat);

    const seatsState = getPublicSeatsState();
    socket.emit('seat-confirmed', {
      selfId: socket.id,
      selfSeat: targetSeat,
      mode: gameState.mode,
      phase: gameState.phase,
      trumpSuit: gameState.trumpSuit,
      scores: gameState.scores,
      seats: seatsState
    });

    io.emit('seats-updated', seatsState);
  });

  socket.on('select-mode', (selectedMode) => {
    if (!Object.values(GAME_MODES).includes(selectedMode)) return;
    gameState.mode = selectedMode;
    if (gameState.mode === GAME_MODES.SPADES) {
      gameState.trumpSuit = 'spades';
    }
    io.emit('mode-updated', {
      mode: gameState.mode,
      trumpSuit: gameState.trumpSuit,
      seats: getPublicSeatsState()
    });
  });

  socket.on('start-game', () => {
    const orderedPlayers = getOrderedSeatsWithPlayers();
    if (orderedPlayers.length < MAX_PLAYERS) {
      socket.emit('game-error', `4 koltuk da dolmalı (${orderedPlayers.length}/4).`);
      return;
    }
    startNewRound();
  });

  socket.on('send-gift', ({ toSeat, giftId }) => {
    const fromSeat = socketToSeat.get(socket.id);
    if (!fromSeat) return;

    const targetSeat = Number(toSeat);
    const gift = GIFTS[giftId];
    if (![1, 2, 3, 4].includes(targetSeat) || !gift) return;

    const targetPlayer = playersBySeat.get(targetSeat);
    if (!targetPlayer) {
      socket.emit('game-error', `Koltuk ${targetSeat} şu an boş.`);
      return;
    }

    const senderPlayer = playersBySeat.get(fromSeat);
    io.emit('gift-received', {
      fromSeat,
      fromName: senderPlayer?.name || `Koltuk ${fromSeat}`,
      toSeat: targetSeat,
      toName: targetPlayer.name,
      gift
    });
  });

  socket.on('place-bid', (rawBid) => {
    if (gameState.phase !== 'bidding') {
      socket.emit('game-error', 'Şu an ihale aşamasında değiliz.');
      return;
    }

    const seat = socketToSeat.get(socket.id);
    if (!seat || seat !== gameState.turnSeat) {
      socket.emit('game-error', 'İhale sırası sende değil.');
      return;
    }

    const bid = Number(rawBid);
    if (!Number.isInteger(bid) || bid < 8 || bid > 13) {
      socket.emit('game-error', 'İhale en az 8 ve en fazla 13 olabilir.');
      return;
    }

    const minRequired = gameState.hasAnyBid ? gameState.highestBid + 1 : 8;
    if (bid < minRequired) {
      socket.emit('game-error', `İhaleyi yükseltmek için en az ${minRequired} demelisin.`);
      return;
    }

    gameState.highestBid = bid;
    gameState.highestBidderSeat = seat;
    gameState.hasAnyBid = true;

    io.emit('bid-placed', {
      bidderSeat: seat,
      bidderName: playersBySeat.get(seat)?.name || `Koltuk ${seat}`,
      bid
    });

    advanceBidTurn();
  });

  socket.on('pass-bid', () => {
    if (gameState.phase !== 'bidding') {
      socket.emit('game-error', 'Şu an ihale aşamasında değiliz.');
      return;
    }

    const seat = socketToSeat.get(socket.id);
    if (!seat || seat !== gameState.turnSeat) {
      socket.emit('game-error', 'İhale sırası sende değil.');
      return;
    }

    gameState.passedSeats.add(seat);

    io.emit('bid-passed', {
      seat,
      name: playersBySeat.get(seat)?.name || `Koltuk ${seat}`
    });

    advanceBidTurn();
  });

  socket.on('choose-trump', (suit) => {
    if (gameState.phase !== 'choosing-trump') {
      socket.emit('game-error', 'Şu an koz seçme aşamasında değiliz.');
      return;
    }

    const seat = socketToSeat.get(socket.id);
    if (!seat || seat !== gameState.turnSeat) {
      socket.emit('game-error', 'Koz seçme sırası sende değil.');
      return;
    }

    if (!SUITS.includes(suit)) {
      socket.emit('game-error', 'Geçersiz koz rengi.');
      return;
    }

    gameState.trumpSuit = suit;
    gameState.phase = 'playing';
    gameState.turnSeat = gameState.highestBidderSeat;

    io.emit('trump-chosen', {
      trumpSuit: gameState.trumpSuit,
      contractTeam: gameState.contractTeam,
      contractTarget: gameState.contractTarget,
      highestBidderSeat: gameState.highestBidderSeat,
      turnSeat: gameState.turnSeat
    });
  });

  socket.on('play-card', (cardId) => {
    if (gameState.phase !== 'playing') {
      socket.emit('game-error', 'Şu an kart atma aşamasında değiliz.');
      return;
    }

    const seat = socketToSeat.get(socket.id);
    if (!seat || seat !== gameState.turnSeat) {
      socket.emit('game-error', 'Sıra sende değil.');
      return;
    }

    const player = playersBySeat.get(seat);
    if (!player) return;

    const card = player.hand.find((c) => c.id === cardId);
    if (!card) {
      socket.emit('game-error', 'Kart bulunamadı.');
      return;
    }

    const check = isValidMove(
      player.hand,
      card,
      gameState.trick,
      gameState.leadSuit,
      gameState.trumpSuit
    );
    if (!check.valid) {
      socket.emit('game-error', check.reason);
      return;
    }

    const victim = doesTrumpSlamOpponent(
      gameState.trick,
      gameState.leadSuit,
      gameState.trumpSuit,
      card,
      seat,
      gameState.mode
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
    if (gameState.trick.length === 0) {
      gameState.leadSuit = card.suit;
    }

    gameState.trick.push({
      playerId: socket.id,
      playerName: player.name,
      seat,
      card
    });

    io.emit('card-played', {
      playerId: socket.id,
      playerName: player.name,
      seat,
      card
    });

    if (slamPayload) {
      io.emit('trump-slammed', slamPayload);
    }

    socket.emit('hand-updated', player.hand);

    const orderedPlayers = getOrderedSeatsWithPlayers();
    if (gameState.trick.length === orderedPlayers.length) {
      const winner = determineTrickWinner(gameState.trick, gameState.leadSuit, gameState.trumpSuit);
      gameState.tricksWonBySeat[winner.seat] = (gameState.tricksWonBySeat[winner.seat] || 0) + 1;

      const finishedTrick = [...gameState.trick];
      gameState.trick = [];
      gameState.leadSuit = null;
      gameState.turnSeat = winner.seat;

      const cardsLeft = player.hand.length;
      io.emit('trick-completed', {
        winnerSeat: winner.seat,
        winnerName: winner.playerName,
        trick: finishedTrick,
        tricksWonBySeat: gameState.tricksWonBySeat,
        nextTurnSeat: gameState.turnSeat,
        cardsLeft
      });

      if (cardsLeft === 0) {
        gameState.phase = 'round-over';
        const { scores, roundSummary } = calculateAndApplyScores();
        io.emit('round-ended', {
          tricksWonBySeat: gameState.tricksWonBySeat,
          scores,
          roundSummary,
          nextRoundInMs: 3600
        });

        clearNextRoundTimer();
        nextRoundTimeout = setTimeout(() => {
          if (getOrderedSeatsWithPlayers().length === MAX_PLAYERS) {
            startNewRound();
          }
        }, 3600);
      }
    } else {
      gameState.turnSeat = getRightSeat(gameState.turnSeat);
      io.emit('turn-changed', {
        turnSeat: gameState.turnSeat,
        leadSuit: gameState.leadSuit
      });
    }
  });

  socket.on('webrtc-signal', ({ targetId, signal }) => {
    if (!targetId || !signal || !io.sockets.sockets.get(targetId)) return;
    io.to(targetId).emit('webrtc-signal', {
      senderId: socket.id,
      signal
    });
  });

  socket.on('disconnect', () => {
    const seat = socketToSeat.get(socket.id);
    if (seat) {
      playersBySeat.delete(seat);
      socketToSeat.delete(socket.id);
      clearNextRoundTimer();

      if (getOrderedSeatsWithPlayers().length < MAX_PLAYERS && gameState.phase !== 'lobby') {
        gameState.phase = 'lobby';
        gameState.trick = [];
        gameState.leadSuit = null;
        io.emit('game-reset', 'Bir oyuncu ayrıldı, koltuk seçimine dönüldü.');
      }
      io.emit('player-left', { leftId: socket.id, seats: getPublicSeatsState() });
    }
  });
});

server.listen(PORT, () => {
  console.log(`Batak sunucusu çalışıyor: http://localhost:${PORT}`);
});