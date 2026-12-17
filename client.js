const socket = io();
const $ = id => document.getElementById(id);
const canvas = $("game");
const ctx = canvas.getContext("2d");

const WORLD = { width: 1600, height: 1000 };
const VIEW = { width: 800, height: 500 };
const hidingZones = [
  { x: 150, y: 130, w: 190, h: 140 },
  { x: 590, y: 110, w: 220, h: 155 },
  { x: 1160, y: 160, w: 230, h: 160 },
  { x: 250, y: 690, w: 230, h: 160 },
  { x: 850, y: 680, w: 220, h: 170 },
  { x: 1260, y: 710, w: 190, h: 145 }
];
const obstacles = [
  { x: 420, y: 320, w: 130, h: 75 },
  { x: 850, y: 300, w: 180, h: 90 },
  { x: 1030, y: 470, w: 105, h: 180 },
  { x: 550, y: 540, w: 145, h: 105 },
  { x: 190, y: 430, w: 105, h: 125 },
  { x: 1370, y: 430, w: 105, h: 105 }
];

let roomCode = "";
let state = null;
let lastMove = 0;
let joystick = { x: 0, y: 0 };
let activePointer = null;

function say(message) { $("notice").textContent = message || ""; }
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}
function inviteUrl() {
  const url = new URL(location.href);
  url.searchParams.set("room", roomCode);
  return url.toString();
}
function myPlayer() {
  return state && state.players.find(player => player.id === socket.id);
}
function drawMap(cameraX, cameraY) {
  ctx.fillStyle = "#dceccf";
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  ctx.strokeStyle = "#c5d9b6";
  ctx.lineWidth = 2;
  for (let x = 0; x <= WORLD.width; x += 50) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD.height); ctx.stroke();
  }
  for (let y = 0; y <= WORLD.height; y += 50) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD.width, y); ctx.stroke();
  }

  hidingZones.forEach(zone => {
    ctx.fillStyle = "#8fbd83";
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = "#38734a";
    ctx.lineWidth = 4;
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h);
    ctx.fillStyle = "#16452b";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("숨는 장소", zone.x + zone.w / 2, zone.y + zone.h / 2 + 7);
  });

  obstacles.forEach(obstacle => {
    ctx.fillStyle = "#927451";
    ctx.fillRect(obstacle.x, obstacle.y, obstacle.w, obstacle.h);
    ctx.fillStyle = "#6d5236";
    ctx.fillRect(obstacle.x + 8, obstacle.y + 8, obstacle.w - 16, obstacle.h - 16);
  });
}
function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!state || state.players.length === 0) {
    ctx.fillStyle = "#dceccf";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#31435a";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("방을 만들거나 참가해 주세요", canvas.width / 2, canvas.height / 2);
    return;
  }

  const localPlayer = myPlayer() || state.players[0];
  const cameraX = Math.max(0, Math.min(WORLD.width - VIEW.width, localPlayer.x - VIEW.width / 2));
  const cameraY = Math.max(0, Math.min(WORLD.height - VIEW.height, localPlayer.y - VIEW.height / 2));

  ctx.save();
  ctx.translate(-cameraX, -cameraY);
  drawMap(cameraX, cameraY);

  state.players.forEach(player => {
    ctx.beginPath();
    ctx.arc(player.x, player.y, 20, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = player.shielded ? "#facc15" : "#ffffff";
    ctx.stroke();

    ctx.fillStyle = "#102033";
    ctx.font = "bold 15px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(player.id === state.tagger ? "술래" : "도망", player.x, player.y - 31);
    if (player.hidden) ctx.fillText("숨음", player.x, player.y + 40);
    if (player.shielded) ctx.fillText("방어", player.x, player.y + 57);
  });
  ctx.restore();

  if (state.players.length < 2) {
    ctx.fillStyle = "#24364b";
    ctx.font = "bold 20px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("친구가 참가하기를 기다리는 중...", canvas.width / 2, canvas.height - 16);
  }
}
function updateHud() {
  if (!state) return;
  $("timer").textContent = formatTime(state.remaining);
  const player = myPlayer();
  const isTagger = player && player.id === state.tagger;
  $("role").textContent = player ? (isTagger ? "당신은 술래!" : "도망자!") : "관전 중";

  if (state.winner === "tagger") $("message").textContent = "술래가 도망자를 잡았습니다!";
  else if (state.winner === "runner") $("message").textContent = "도망자 승리! 3분 동안 버텼습니다!";
  else if (state.winner === "disconnect") $("message").textContent = "상대방 연결이 끊겼습니다.";
  else $("message").textContent = state.started ? "술래는 공격, 도망자는 방어하며 숨으세요!" : "두 명이 참가하면 자동으로 시작합니다.";

  $("attack").disabled = !isTagger || !state.started;
  $("defend").disabled = !player || isTagger || !state.started;
}
function refresh() { render(); updateHud(); }

socket.on("joined", data => {
  roomCode = data.code;
  $("roomInfo").textContent = `방 코드: ${roomCode} · ${data.player}번 플레이어`;
  $("copy").disabled = false;
  say("방에 들어왔습니다. 친구에게 초대 링크를 보내세요.");
  history.replaceState({}, "", inviteUrl());
});
socket.on("state", newState => { state = newState; refresh(); });
socket.on("notice", say);
socket.on("connect", () => {
  const code = new URLSearchParams(location.search).get("room");
  if (code && !roomCode) {
    $("roomInput").value = code;
    socket.emit("joinRoom", { code, name: "플레이어 2" });
  }
});

$("create").addEventListener("click", () => {
  if (!socket.connected) return say("서버에 연결 중입니다. 잠시 후 다시 시도해 주세요.");
  socket.emit("createRoom", { name: "플레이어 1" });
});
$("join").addEventListener("click", () => {
  const code = $("roomInput").value.trim();
  if (!code) return say("방 코드를 입력해 주세요.");
  socket.emit("joinRoom", { code, name: "플레이어 2" });
});
$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(inviteUrl());
    say("초대 링크를 복사했습니다. 친구에게 보내세요!");
  } catch {
    prompt("아래 링크를 복사해서 친구에게 보내세요:", inviteUrl());
  }
});

function sendMove() {
  const now = performance.now();
  if (now - lastMove < 45) return;
  lastMove = now;
  socket.emit("move", joystick);
}
const stickBase = $("stickBase");
const stickKnob = $("stickKnob");

function updateJoystick(event) {
  const rect = stickBase.getBoundingClientRect();
  let x = (event.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.38);
  let y = (event.clientY - (rect.top + rect.height / 2)) / (rect.height * 0.38);
  const length = Math.hypot(x, y);
  if (length > 1) { x /= length; y /= length; }
  joystick = { x, y };
  stickKnob.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
  sendMove();
}
function releaseJoystick() {
  activePointer = null;
  joystick = { x: 0, y: 0 };
  stickKnob.style.transform = "translate(0, 0)";
  sendMove();
}
stickBase.addEventListener("pointerdown", event => {
  event.preventDefault();
  activePointer = event.pointerId;
  stickBase.setPointerCapture(activePointer);
  updateJoystick(event);
});
stickBase.addEventListener("pointermove", event => {
  if (event.pointerId === activePointer) updateJoystick(event);
});
["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
  stickBase.addEventListener(type, releaseJoystick);
});

$("attack").addEventListener("click", () => socket.emit("attack"));
$("defend").addEventListener("click", () => socket.emit("defend"));

document.addEventListener("keydown", event => {
  const directions = {
    ArrowUp: [0, -1], ArrowDown: [0, 1],
    ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0]
  };
  if (directions[event.key]) {
    event.preventDefault();
    joystick = { x: directions[event.key][0], y: directions[event.key][1] };
    sendMove();
  }
});
document.addEventListener("keyup", event => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d"].includes(event.key)) {
    joystick = { x: 0, y: 0 };
    sendMove();
  }
});
setInterval(() => {
  if (Math.hypot(joystick.x, joystick.y) > 0.05) sendMove();
}, 55);

render();
