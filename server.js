const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;

app.use(express.static(__dirname));
app.get("/", (_req, res) => res.sendFile(__dirname + "/index.html"));

const rooms = new Map();
const WORLD = { width: 1600, height: 1000 };
const PLAYER_RADIUS = 20;
const MOVE_SPEED = 5;
const ROUND_SECONDS = 180;
const ATTACK_RANGE = 105;
const ATTACK_COOLDOWN_MS = 1100;
const DEFENSE_DURATION_MS = 1800;
const DEFENSE_COOLDOWN_MS = 5000;

const hidingZones = [
  { x: 150, y: 130, w: 190, h: 140 },
  { x: 590, y: 110, w: 220, h: 155 },
  { x: 1160, y: 160, w: 230, h: 160 },
  { x: 250, y: 690, w: 230, h: 160 },
  { x: 850, y: 680, w: 220, h: 170 },
  { x: 1260, y: 710, w: 190, h: 145 }
];

function cleanCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}
function makeCode() {
  let code;
  do { code = crypto.randomBytes(3).toString("hex").toUpperCase(); }
  while (rooms.has(code));
  return code;
}
function getHideIndex(player) {
  return hidingZones.findIndex(z =>
    player.x >= z.x && player.x <= z.x + z.w &&
    player.y >= z.y && player.y <= z.y + z.h
  );
}
function publicState(room) {
  const now = Date.now();
  return {
    code: room.code,
    players: [...room.players.values()].map(p => ({
      id: p.id,
      x: p.x,
      y: p.y,
      color: p.color,
      name: p.name,
      hidden: getHideIndex(p) !== -1,
      shielded: now < p.shieldUntil
    })),
    started: room.started,
    remaining: room.remaining,
    tagger: room.tagger,
    winner: room.winner
  };
}
function emitRoom(room) {
  io.to(room.code).emit("state", publicState(room));
}
function endRoom(room, winner) {
  if (room.timer) clearInterval(room.timer);
  room.timer = null;
  room.started = false;
  room.winner = winner;
  emitRoom(room);
}
function startRoom(room) {
  if (room.players.size !== 2 || room.started) return;
  room.started = true;
  room.remaining = ROUND_SECONDS;
  room.winner = "";
  room.tagger = [...room.players.keys()][0];
  emitRoom(room);
  room.timer = setInterval(() => {
    if (!rooms.has(room.code) || !room.started) return;
    room.remaining -= 1;
    if (room.remaining <= 0) {
      room.remaining = 0;
      endRoom(room, "runner");
    } else {
      emitRoom(room);
    }
  }, 1000);
}

io.on("connection", socket => {
  socket.on("createRoom", ({ name } = {}) => {
    const code = makeCode();
    const room = {
      code,
      players: new Map(),
      started: false,
      remaining: ROUND_SECONDS,
      tagger: "",
      winner: "",
      timer: null
    };
    room.players.set(socket.id, {
      id: socket.id, x: 110, y: WORLD.height / 2,
      color: "#1976d2", name: String(name || "플레이어 1").slice(0, 16),
      shieldUntil: 0, lastAttack: 0, lastDefense: 0
    });
    rooms.set(code, room);
    socket.join(code);
    socket.data.room = code;
    socket.emit("joined", { code, player: 1 });
    emitRoom(room);
  });

  socket.on("joinRoom", ({ code, name } = {}) => {
    code = cleanCode(code);
    const room = rooms.get(code);
    if (!room) return socket.emit("notice", "방을 찾을 수 없습니다. 초대 링크를 확인해 주세요.");
    if (room.players.size >= 2) return socket.emit("notice", "이미 두 명이 참가한 방입니다.");
    if (room.players.has(socket.id)) return;
    room.players.set(socket.id, {
      id: socket.id, x: WORLD.width - 110, y: WORLD.height / 2,
      color: "#e53935", name: String(name || "플레이어 2").slice(0, 16),
      shieldUntil: 0, lastAttack: 0, lastDefense: 0
    });
    socket.join(code);
    socket.data.room = code;
    socket.emit("joined", { code, player: 2 });
    startRoom(room);
    emitRoom(room);
  });

  socket.on("move", value => {
    const room = rooms.get(socket.data.room);
    const player = room && room.players.get(socket.id);
    if (!room || !room.started || !player) return;

    let dx = Number(value && value.dx) || 0;
    let dy = Number(value && value.dy) || 0;
    const magnitude = Math.hypot(dx, dy);
    if (magnitude > 1) {
      dx /= magnitude;
      dy /= magnitude;
    }
    player.x = Math.max(PLAYER_RADIUS, Math.min(WORLD.width - PLAYER_RADIUS, player.x + dx * MOVE_SPEED));
    player.y = Math.max(PLAYER_RADIUS, Math.min(WORLD.height - PLAYER_RADIUS, player.y + dy * MOVE_SPEED));
    emitRoom(room);
  });

  socket.on("attack", () => {
    const room = rooms.get(socket.data.room);
    const tagger = room && room.players.get(socket.id);
    if (!room || !room.started || socket.id !== room.tagger || !tagger) return;

    const now = Date.now();
    if (now - tagger.lastAttack < ATTACK_COOLDOWN_MS) {
      return socket.emit("notice", "공격은 잠시 기다린 뒤 다시 사용할 수 있습니다.");
    }
    tagger.lastAttack = now;
    const runner = [...room.players.values()].find(p => p.id !== socket.id);
    if (!runner) return;

    const distance = Math.hypot(tagger.x - runner.x, tagger.y - runner.y);
    const taggerHide = getHideIndex(tagger);
    const runnerHide = getHideIndex(runner);
    const protectedByHide = runnerHide !== -1 && runnerHide !== taggerHide;
    const protectedByShield = now < runner.shieldUntil;

    if (distance <= ATTACK_RANGE && !protectedByHide && !protectedByShield) {
      endRoom(room, "tagger");
    } else if (protectedByShield) {
      socket.emit("notice", "상대가 방어 중입니다!");
    } else if (protectedByHide) {
      socket.emit("notice", "상대가 숨는 장소에 있습니다!");
    } else {
      socket.emit("notice", "상대가 공격 범위 밖에 있습니다!");
    }
  });

  socket.on("defend", () => {
    const room = rooms.get(socket.data.room);
    const player = room && room.players.get(socket.id);
    if (!room || !room.started || !player || socket.id === room.tagger) return;

    const now = Date.now();
    if (now - player.lastDefense < DEFENSE_COOLDOWN_MS) {
      return socket.emit("notice", "방어는 잠시 기다린 뒤 다시 사용할 수 있습니다.");
    }
    player.lastDefense = now;
    player.shieldUntil = now + DEFENSE_DURATION_MS;
    socket.emit("notice", "방어 성공! 잠시 공격을 막습니다.");
    emitRoom(room);
  });

  socket.on("disconnect", () => {
    const code = socket.data.room;
    const room = rooms.get(code);
    if (!room) return;
    if (room.timer) clearInterval(room.timer);
    room.players.delete(socket.id);
    if (room.players.size === 0) {
      rooms.delete(code);
    } else {
      room.started = false;
      room.winner = "disconnect";
      emitRoom(room);
    }
  });
});

server.listen(PORT, () => console.log(`TAG RUN listening on port ${PORT}`));
