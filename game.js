const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const startScreen = document.getElementById("start-screen");
const endScreen = document.getElementById("end-screen");
const hud = document.getElementById("hud");
const startButton = document.getElementById("start-button");
const restartButton = document.getElementById("restart-button");
const endTitle = document.getElementById("end-title");
const endKicker = document.getElementById("end-kicker");
const endSummary = document.getElementById("end-summary");

const hudScore = document.getElementById("hud-score");
const hudStage = document.getElementById("hud-stage");
const hudNodes = document.getElementById("hud-nodes");
const hudCombo = document.getElementById("hud-combo");
const hudStability = document.getElementById("hud-stability");
const hudStabilityBar = document.getElementById("hud-stability-bar");

const TAU = Math.PI * 2;
const MAX_STAGES = 6;
const CORE_POS = { x: canvas.width * 0.5, y: canvas.height * 0.52 };
const LANE_RADII = [88, 136];
const keyState = { left: false, right: false };
const inputQueue = { flip: false, weave: false };

const state = {
  mode: "start",
  time: 0,
  stageIndex: 0,
  score: 0,
  stability: 100,
  combo: 0,
  comboTimer: 0,
  scorePulse: 0,
  flash: 0,
  shake: 0,
  message: "",
  messageTimer: 0,
  transition: null,
  player: {
    angle: -1.52,
    angularVelocity: 1.1,
    lane: 1,
    laneFrom: 1,
    laneTo: 1,
    laneAnim: 1
  },
  stage: null,
  particles: [],
  popups: []
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function wrapAngle(angle) {
  const wrapped = angle % TAU;
  return wrapped < 0 ? wrapped + TAU : wrapped;
}

function angleDiff(a, b) {
  let diff = wrapAngle(a) - wrapAngle(b);
  if (diff > Math.PI) diff -= TAU;
  if (diff < -Math.PI) diff += TAU;
  return diff;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function laneRadius() {
  const { laneFrom, laneTo, laneAnim } = state.player;
  return LANE_RADII[laneFrom] + (LANE_RADII[laneTo] - LANE_RADII[laneFrom]) * easeOutCubic(laneAnim);
}

function spawnParticles(x, y, amount, color, speed = 1) {
  for (let i = 0; i < amount; i += 1) {
    const angle = Math.random() * TAU;
    const velocity = (1.2 + Math.random() * 2.8) * speed;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity,
      life: 0.35 + Math.random() * 0.4,
      maxLife: 0.35 + Math.random() * 0.4,
      color
    });
  }
}

function pushPopup(text, color) {
  state.popups.push({
    text,
    color,
    life: 0.9,
    maxLife: 0.9,
    y: canvas.height * 0.22
  });
}

function setMessage(text, duration = 1.2) {
  state.message = text;
  state.messageTimer = duration;
}

function buildStage(stageIndex) {
  const nodeCount = 4 + stageIndex;
  const gateAngles = [0.32, 1.62, -0.88, 2.24, -2.18, -0.12];
  const nodeSeed = [-0.84, -0.22, 0.38, 1.08, 1.72, 2.38, 3.02, 3.72, 4.26];
  const nodes = [];
  for (let i = 0; i < nodeCount; i += 1) {
    const lane = i % 3 === 1 ? 0 : 1;
    nodes.push({
      angle: wrapAngle(nodeSeed[i] + stageIndex * 0.28 + (lane === 0 ? -0.12 : 0.18)),
      lane,
      collected: false
    });
  }

  const lasers = Array.from({ length: 1 + Math.floor(stageIndex / 2) }, (_, i) => ({
    baseAngle: stageIndex * 0.48 + i * (TAU / (2 + stageIndex)),
    spin: 0.66 + stageIndex * 0.12 + i * 0.16,
    cycle: 2.35 - stageIndex * 0.12,
    offset: i * 0.23
  }));

  const collapse = stageIndex === 0
    ? null
    : {
        lane: stageIndex % 2,
        angle: wrapAngle(1.4 + stageIndex * 0.65),
        width: 0.48 + stageIndex * 0.04,
        timer: 0,
        warn: Math.max(0.95 - stageIndex * 0.08, 0.52),
        active: Math.max(0.8 - stageIndex * 0.05, 0.42),
        gap: Math.max(1.55 - stageIndex * 0.08, 0.95)
      };

  return {
    index: stageIndex,
    gateAngle: gateAngles[stageIndex],
    driftSpeed: 1.08 + stageIndex * 0.04,
    turnSpeed: 2.35 + stageIndex * 0.18,
    drain: 4.8 + stageIndex * 0.28,
    nodeBonus: 12,
    damageCooldown: 0,
    nodes,
    lasers,
    collapse,
    cleared: false
  };
}

function resetRun() {
  keyState.left = false;
  keyState.right = false;
  inputQueue.flip = false;
  inputQueue.weave = false;
  state.mode = "start";
  state.time = 0;
  state.stageIndex = 0;
  state.score = 0;
  state.stability = 100;
  state.combo = 0;
  state.comboTimer = 0;
  state.scorePulse = 0;
  state.flash = 0;
  state.shake = 0;
  state.message = "";
  state.messageTimer = 0;
  state.transition = null;
  state.particles.length = 0;
  state.popups.length = 0;
  state.player.angle = -1.52;
  state.player.angularVelocity = 1.1;
  state.player.lane = 1;
  state.player.laneFrom = 1;
  state.player.laneTo = 1;
  state.player.laneAnim = 1;
  state.stage = buildStage(0);
  syncHud();
}

function startRun() {
  resetRun();
  state.mode = "playing";
  hud.classList.remove("hidden");
  startScreen.classList.add("hidden");
  endScreen.classList.add("hidden");
  setMessage("Harvest the ring. Flip clean.");
}

function finishRun(win) {
  state.mode = win ? "won" : "lost";
  endKicker.textContent = win ? "Run Complete" : "Field Collapse";
  endTitle.textContent = win ? "Gravity Woven" : "Probe Lost";
  endSummary.textContent = win
    ? `You cleared ${MAX_STAGES} cores and banked ${state.score} points with ${Math.round(state.stability)} stability left.`
    : `The probe broke at stage ${state.stageIndex + 1} with ${state.score} points banked. Restart and tighten the weave.`;
  endScreen.classList.remove("hidden");
}

function syncHud() {
  const stage = state.stage;
  const nodesLeft = stage ? stage.nodes.filter((node) => !node.collected).length : 0;
  hudScore.textContent = String(state.score);
  hudStage.textContent = `${state.stageIndex + 1} / ${MAX_STAGES}`;
  hudNodes.textContent = stage && stage.cleared ? "Gate Open" : String(nodesLeft);
  hudCombo.textContent = `x${state.combo}`;
  hudStability.textContent = String(Math.round(state.stability));
  hudStabilityBar.style.width = `${clamp(state.stability, 0, 100)}%`;
}

function applyDamage(amount, reason) {
  if (state.stage.damageCooldown > 0 || state.mode !== "playing") return;
  state.stability = clamp(state.stability - amount, 0, 100);
  state.combo = 0;
  state.comboTimer = 0;
  state.stage.damageCooldown = 0.52;
  state.flash = Math.max(state.flash, 0.46);
  state.shake = Math.max(state.shake, 16);
  setMessage(reason, 0.9);
  pushPopup("BREAK", "#ff6a8f");
  const pos = playerPosition();
  spawnParticles(pos.x, pos.y, 14, "#ff6a8f", 1.8);
  if (state.stability <= 0) finishRun(false);
}

function collectNode(node) {
  if (node.collected) return;
  node.collected = true;
  state.combo = clamp(state.combo + 1, 0, 9);
  state.comboTimer = 1.8;
  const bonus = 100 + (state.combo - 1) * 30 + state.stage.index * 25;
  state.score += bonus;
  state.stability = clamp(state.stability + state.stage.nodeBonus, 0, 100);
  state.flash = Math.max(state.flash, 0.24);
  state.scorePulse = 1;
  const pos = playerPosition();
  spawnParticles(pos.x, pos.y, 18, "#8ef0ff", 1.4);
  pushPopup(`+${bonus}`, "#8ef0ff");
  setMessage(state.combo >= 3 ? `Sync x${state.combo}` : "Node harvested", 0.8);
  if (state.stage.nodes.every((entry) => entry.collected)) {
    state.stage.cleared = true;
    state.score += 250 + state.stage.index * 50;
    state.flash = 0.5;
    setMessage("Gate open. Weave out.");
    pushPopup("GATE OPEN", "#89ffb1");
  }
}

function flipLane() {
  if (state.player.laneAnim < 1 || state.mode !== "playing") return;
  const nextLane = state.player.laneTo === 1 ? 0 : 1;
  state.player.laneFrom = state.player.laneTo;
  state.player.laneTo = nextLane;
  state.player.laneAnim = 0;
  state.player.lane = nextLane;
  state.flash = Math.max(state.flash, 0.32);
  setMessage(nextLane === 0 ? "Inner lane locked" : "Outer lane locked", 0.55);
  const pos = playerPosition();
  spawnParticles(pos.x, pos.y, 12, "#a1fbff", 1);
}

function tryWeave() {
  if (state.mode !== "playing" || !state.stage.cleared || state.transition) return;
  if (state.player.lane !== 1) {
    setMessage("Gate rides on the outer lane.", 0.6);
    return;
  }
  if (Math.abs(angleDiff(state.player.angle, state.stage.gateAngle)) > 0.24) {
    setMessage("Missed the weave window.", 0.5);
    return;
  }
  state.transition = { timer: 0, duration: 0.92 };
  state.flash = 0.8;
  state.score += 180 + state.stage.index * 35;
  state.shake = 8;
  setMessage("Core transfer", 0.8);
  const pos = playerPosition();
  spawnParticles(pos.x, pos.y, 26, "#89ffb1", 2.1);
}

function updateTransition(dt) {
  state.transition.timer += dt;
  if (state.transition.timer >= state.transition.duration) {
    if (state.stageIndex === MAX_STAGES - 1) {
      finishRun(true);
    } else {
      state.stageIndex += 1;
      state.stage = buildStage(state.stageIndex);
      state.player.angle = -1.52;
      state.player.angularVelocity = 1.12 + state.stageIndex * 0.04;
      state.player.lane = 1;
      state.player.laneFrom = 1;
      state.player.laneTo = 1;
      state.player.laneAnim = 1;
      state.transition = null;
      setMessage(`Core ${state.stageIndex + 1} online`, 1);
    }
  }
}

function playerPosition() {
  const radius = laneRadius();
  return {
    x: CORE_POS.x + Math.cos(state.player.angle) * radius,
    y: CORE_POS.y + Math.sin(state.player.angle) * radius
  };
}

function updatePlaying(dt) {
  const stage = state.stage;
  stage.damageCooldown = Math.max(0, stage.damageCooldown - dt);
  state.time += dt;
  state.stability = clamp(state.stability - stage.drain * dt, 0, 100);
  if (state.stability <= 0) return finishRun(false);

  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
  state.scorePulse = Math.max(0, state.scorePulse - dt * 2.4);
  state.flash = Math.max(0, state.flash - dt * 1.8);
  state.shake = Math.max(0, state.shake - dt * 30);
  state.messageTimer = Math.max(0, state.messageTimer - dt);

  if (state.player.laneAnim < 1) {
    state.player.laneAnim = Math.min(1, state.player.laneAnim + dt * 5.8);
  }

  const steer = (keyState.right ? 1 : 0) - (keyState.left ? 1 : 0);
  const targetVelocity = steer === 0 ? stage.driftSpeed : steer * stage.turnSpeed;
  state.player.angularVelocity += (targetVelocity - state.player.angularVelocity) * dt * 7.2;
  state.player.angle = wrapAngle(state.player.angle + state.player.angularVelocity * dt);

  if (inputQueue.flip) {
    inputQueue.flip = false;
    flipLane();
  }
  if (inputQueue.weave) {
    inputQueue.weave = false;
    tryWeave();
  }

  if (state.transition) {
    updateTransition(dt);
    syncHud();
    return;
  }

  for (const node of stage.nodes) {
    if (!node.collected && node.lane === state.player.lane && Math.abs(angleDiff(state.player.angle, node.angle)) < 0.18) {
      collectNode(node);
    }
  }

  for (const laser of stage.lasers) {
    const phase = ((state.time / laser.cycle) + laser.offset) % 1;
    if (phase >= 0.58 && phase < 0.84) {
      const beamAngle = wrapAngle(laser.baseAngle + state.time * laser.spin);
      if (Math.abs(angleDiff(state.player.angle, beamAngle)) < 0.11) {
        applyDamage(22, "Sweep laser cut through the tether.");
      }
    }
  }

  if (stage.collapse) {
    stage.collapse.timer += dt;
    const cycle = stage.collapse.warn + stage.collapse.active + stage.collapse.gap;
    if (stage.collapse.timer >= cycle) {
      stage.collapse.timer -= cycle;
      stage.collapse.angle = wrapAngle(stage.collapse.angle + 1.25);
      stage.collapse.lane = stage.collapse.lane === 0 ? 1 : 0;
    }
    if (
      stage.collapse.timer > stage.collapse.warn &&
      stage.collapse.timer < stage.collapse.warn + stage.collapse.active &&
      state.player.lane === stage.collapse.lane &&
      Math.abs(angleDiff(state.player.angle, stage.collapse.angle)) < stage.collapse.width * 0.5
    ) {
      applyDamage(32 * dt, "The lane collapsed under the probe.");
    }
  }

  syncHud();
}

function updateParticles(dt) {
  state.particles = state.particles.filter((particle) => {
    particle.life -= dt;
    particle.x += particle.vx * 60 * dt;
    particle.y += particle.vy * 60 * dt;
    particle.vx *= 0.97;
    particle.vy *= 0.97;
    return particle.life > 0;
  });

  state.popups = state.popups.filter((popup) => {
    popup.life -= dt;
    popup.y -= 26 * dt;
    return popup.life > 0;
  });
}

function update(dt) {
  if (state.mode === "playing") updatePlaying(dt);
  updateParticles(dt);
}

function drawBackground() {
  const gradient = ctx.createRadialGradient(CORE_POS.x, CORE_POS.y, 40, CORE_POS.x, CORE_POS.y, 520);
  gradient.addColorStop(0, "rgba(29, 83, 132, 0.18)");
  gradient.addColorStop(0.5, "rgba(10, 18, 34, 0.72)");
  gradient.addColorStop(1, "#050913");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.globalAlpha = 0.28;
  for (let i = 0; i < 80; i += 1) {
    const x = (i * 131 + state.time * 18) % (canvas.width + 60) - 30;
    const y = (i * 67) % canvas.height;
    const size = 1 + (i % 3);
    ctx.fillStyle = i % 7 === 0 ? "#89ffb1" : "#8ddcff";
    ctx.fillRect(x, y, size, size);
  }
  ctx.restore();

  ctx.save();
  ctx.translate(0, canvas.height * 0.5);
  ctx.strokeStyle = "rgba(91, 150, 190, 0.09)";
  ctx.lineWidth = 1;
  for (let i = -4; i < 5; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, i * 42 + Math.sin(state.time * 0.8 + i) * 10);
    ctx.lineTo(canvas.width, i * 28 + Math.cos(state.time * 0.7 + i) * 12);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCore(stage) {
  ctx.save();
  ctx.translate(CORE_POS.x, CORE_POS.y);

  ctx.strokeStyle = "rgba(126, 249, 255, 0.14)";
  ctx.lineWidth = 2;
  for (let lane = 0; lane < LANE_RADII.length; lane += 1) {
    ctx.beginPath();
    ctx.arc(0, 0, LANE_RADII[lane], 0, TAU);
    ctx.stroke();
  }

  if (stage.cleared) {
    ctx.strokeStyle = "rgba(137, 255, 177, 0.9)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, LANE_RADII[1], stage.gateAngle - 0.2, stage.gateAngle + 0.2);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "rgba(255, 179, 77, 0.35)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, LANE_RADII[1], stage.gateAngle - 0.18, stage.gateAngle + 0.18);
    ctx.stroke();
  }

  if (stage.collapse) {
    const timer = stage.collapse.timer;
    const warning = timer < stage.collapse.warn;
    ctx.strokeStyle = warning ? "rgba(255, 179, 77, 0.55)" : "rgba(255, 77, 122, 0.8)";
    ctx.lineWidth = warning ? 11 : 14;
    ctx.beginPath();
    ctx.arc(
      0,
      0,
      LANE_RADII[stage.collapse.lane],
      stage.collapse.angle - stage.collapse.width * 0.5,
      stage.collapse.angle + stage.collapse.width * 0.5
    );
    ctx.stroke();
  }

  for (const laser of stage.lasers) {
    const phase = ((state.time / laser.cycle) + laser.offset) % 1;
    const beamAngle = wrapAngle(laser.baseAngle + state.time * laser.spin);
    const telegraphAlpha = phase < 0.58 ? 0.22 + phase * 0.45 : 0.1;
    const beamActive = phase >= 0.58 && phase < 0.84;
    ctx.rotate(beamAngle);
    ctx.strokeStyle = beamActive ? "rgba(255, 77, 122, 0.9)" : `rgba(255, 179, 77, ${telegraphAlpha})`;
    ctx.lineWidth = beamActive ? 7 : 3;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(196, 0);
    ctx.stroke();
    ctx.rotate(-beamAngle);
  }

  const pulse = 0.7 + Math.sin(state.time * 2.4) * 0.08;
  const glow = ctx.createRadialGradient(0, 0, 18, 0, 0, 80);
  glow.addColorStop(0, "rgba(159, 250, 255, 0.95)");
  glow.addColorStop(0.36, `rgba(63, 182, 226, ${0.58 * pulse})`);
  glow.addColorStop(1, "rgba(8, 28, 54, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 80, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#dffaff";
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#154768";
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawNodes(stage) {
  ctx.save();
  ctx.translate(CORE_POS.x, CORE_POS.y);
  for (const node of stage.nodes) {
    if (node.collected) continue;
    const radius = LANE_RADII[node.lane];
    const x = Math.cos(node.angle) * radius;
    const y = Math.sin(node.angle) * radius;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.time * 1.5 + node.angle);
    ctx.fillStyle = node.lane === 0 ? "#ffc561" : "#88f8ff";
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawPlayer() {
  const pos = playerPosition();
  ctx.save();
  ctx.strokeStyle = "rgba(126, 249, 255, 0.58)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(CORE_POS.x, CORE_POS.y);
  ctx.lineTo(pos.x, pos.y);
  ctx.stroke();

  ctx.translate(pos.x, pos.y);
  ctx.rotate(state.player.angle + Math.PI / 2);
  ctx.fillStyle = "#f8feff";
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(10, 8);
  ctx.lineTo(0, 4);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#7ef9ff";
  ctx.beginPath();
  ctx.arc(0, 2, 4.8, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const particle of state.particles) {
    ctx.save();
    ctx.globalAlpha = particle.life / particle.maxLife;
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x, particle.y, 3, 3);
    ctx.restore();
  }

  for (const popup of state.popups) {
    ctx.save();
    ctx.globalAlpha = popup.life / popup.maxLife;
    ctx.fillStyle = popup.color;
    ctx.font = '700 22px "Arial Black", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(popup.text, canvas.width * 0.5, popup.y);
    ctx.restore();
  }
}

function drawHudText() {
  if (state.mode === "start") return;
  ctx.save();
  ctx.textAlign = "center";
  if (state.messageTimer > 0) {
    ctx.fillStyle = "rgba(224, 246, 255, 0.9)";
    ctx.font = '700 18px Verdana, sans-serif';
    ctx.fillText(state.message, canvas.width * 0.5, 44);
  }
  if (state.transition) {
    ctx.fillStyle = "rgba(137, 255, 177, 0.95)";
    ctx.font = '700 28px "Arial Black", sans-serif';
    ctx.fillText("WEAVING", canvas.width * 0.5, canvas.height * 0.26);
  }
  ctx.restore();
}

function drawFlash() {
  if (state.flash <= 0) return;
  ctx.save();
  ctx.globalAlpha = state.flash * 0.28;
  ctx.fillStyle = state.mode === "lost" ? "#ff4d7a" : "#8ef0ff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function render() {
  const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
  const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake : 0;
  ctx.save();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.translate(shakeX, shakeY);
  drawBackground();
  if (state.stage) {
    drawCore(state.stage);
    drawNodes(state.stage);
    drawPlayer();
  }
  drawParticles();
  drawHudText();
  ctx.restore();
  drawFlash();
}

let previous = 0;
function frame(timestamp) {
  const dt = Math.min((timestamp - previous) / 1000 || 0, 0.033);
  previous = timestamp;
  update(dt);
  render();
  requestAnimationFrame(frame);
}

function onKeyChange(event, down) {
  const key = event.key.toLowerCase();
  if (["arrowleft", "a"].includes(key)) keyState.left = down;
  if (["arrowright", "d"].includes(key)) keyState.right = down;
  if (down && [" ", "arrowup", "w"].includes(key)) inputQueue.flip = true;
  if (down && ["enter", "shift", "x"].includes(key)) inputQueue.weave = true;

  if (down && ["enter", " "].includes(key) && state.mode === "start") {
    event.preventDefault();
    startRun();
  }
  if (down && key === "r" && (state.mode === "lost" || state.mode === "won")) {
    event.preventDefault();
    startRun();
  }
}

document.addEventListener("keydown", (event) => onKeyChange(event, true));
document.addEventListener("keyup", (event) => onKeyChange(event, false));

for (const button of document.querySelectorAll(".touch-btn")) {
  const hold = button.dataset.hold;
  const press = button.dataset.press;
  if (hold) {
    const setHold = (down) => {
      keyState[hold] = down;
    };
    button.addEventListener("pointerdown", () => setHold(true));
    button.addEventListener("pointerup", () => setHold(false));
    button.addEventListener("pointerleave", () => setHold(false));
    button.addEventListener("pointercancel", () => setHold(false));
  }
  if (press) {
    button.addEventListener("pointerdown", () => {
      inputQueue[press] = true;
    });
  }
}

startButton.addEventListener("click", startRun);
restartButton.addEventListener("click", startRun);

window.__GW__ = {
  snapshot() {
    return {
      mode: state.mode,
      score: state.score,
      stageIndex: state.stageIndex,
      stability: Number(state.stability.toFixed(2)),
      combo: state.combo,
      nodesLeft: state.stage ? state.stage.nodes.filter((node) => !node.collected).length : 0,
      gateOpen: Boolean(state.stage?.cleared)
    };
  }
};

resetRun();
requestAnimationFrame(frame);
