/**
 * Tower of Hanoi — Interactive Puzzle Game
 * Architecture: State-driven Vanilla JavaScript with Web Audio API & LocalStorage
 */

"use strict";

/* =========================================================
   1. SOUND ENGINE (Web Audio API — Zero External Files)
   ========================================================= */
class SoundEngine {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  initContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playTone(freq, type, duration, startTimeOffset = 0, volume = 0.15) {
    if (!this.enabled) return;
    this.initContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + startTimeOffset;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  playSelect() {
    this.playTone(520, "sine", 0.09, 0, 0.12);
  }

  playMove() {
    this.playTone(340, "triangle", 0.12, 0, 0.16);
    this.playTone(480, "sine", 0.1, 0.04, 0.1);
  }

  playError() {
    this.playTone(150, "sawtooth", 0.18, 0, 0.14);
    this.playTone(125, "sawtooth", 0.2, 0.08, 0.14);
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    notes.forEach((freq, idx) => {
      this.playTone(freq, "triangle", 0.28, idx * 0.11, 0.16);
    });
  }
}

/* =========================================================
   2. GAME STATE & CONFIGURATION
   ========================================================= */
const STORAGE_KEY = "towerOfHanoi_bestScores_v1";

const DIFFICULTY_NAMES = {
  3: "Easy",
  4: "Medium",
  5: "Hard",
  6: "Expert",
};

const DISK_COLORS = {
  1: "var(--disk-1)",
  2: "var(--disk-2)",
  3: "var(--disk-3)",
  4: "var(--disk-4)",
  5: "var(--disk-5)",
  6: "var(--disk-6)",
};

const gameState = {
  diskCount: 3,
  rods: [[], [], []], // Arrays representing Rod A (0), Rod B (1), Rod C (2)
  selectedRod: null,  // Index of currently selected rod (0, 1, 2) or null
  moves: 0,
  score: 1000,
  status: "IDLE",     // "IDLE" | "PLAYING" | "WON"
  secondsElapsed: 0,
  timerInterval: null,
  lastMovedDisk: null,
};

const sound = new SoundEngine();

/* =========================================================
   3. DOM ELEMENT REFERENCES
   ========================================================= */
const dom = {
  // Telemetry
  scoreDisplay: document.getElementById("scoreDisplay"),
  movesDisplay: document.getElementById("movesDisplay"),
  minMovesDisplay: document.getElementById("minMovesDisplay"),
  timerDisplay: document.getElementById("timerDisplay"),
  bestScoreDisplay: document.getElementById("bestScoreDisplay"),
  bestDiffLabel: document.getElementById("bestDiffLabel"),

  // Controls
  difficultySelect: document.getElementById("difficultySelect"),
  startBtn: document.getElementById("startBtn"),
  restartBtn: document.getElementById("restartBtn"),
  resetBtn: document.getElementById("resetBtn"),
  soundToggle: document.getElementById("soundToggle"),
  themeToggle: document.getElementById("themeToggle"),

  // Status & Board
  statusBanner: document.getElementById("statusBanner"),
  rodColumns: document.querySelectorAll(".rod-column"),
  rodStacks: [
    document.getElementById("rod-0"),
    document.getElementById("rod-1"),
    document.getElementById("rod-2"),
  ],

  // Modal
  resultModal: document.getElementById("resultModal"),
  resultBadge: document.getElementById("resultBadge"),
  resultTitle: document.getElementById("resultTitle"),
  resultMessage: document.getElementById("resultMessage"),
  finalScore: document.getElementById("finalScore"),
  finalTime: document.getElementById("finalTime"),
  finalMoves: document.getElementById("finalMoves"),
  finalOptimal: document.getElementById("finalOptimal"),
  modalActionBtn: document.getElementById("modalActionBtn"),
};

/* =========================================================
   4. PURE HELPER & ALGORITHM FUNCTIONS
   ========================================================= */

/**
 * Calculates minimum required moves using formula: 2^n - 1
 */
function calculateMinMoves(n) {
  return Math.pow(2, n) - 1;
}

/**
 * Formats seconds into MM:SS string
 */
function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Calculates live dynamic score based on efficiency and elapsed time
 */
function calculateCurrentScore() {
  const minMoves = calculateMinMoves(gameState.diskCount);
  const extraMoves = Math.max(0, gameState.moves - minMoves);
  const movePenalty = extraMoves * 25;
  const timePenalty = gameState.secondsElapsed * 2;
  return Math.max(100, 1000 - movePenalty - timePenalty);
}

/**
 * Retrieves best scores object from LocalStorage
 */
function loadBestScores() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    console.warn("LocalStorage unavailable:", err);
    return {};
  }
}

/**
 * Saves new high score if it beats existing best for current difficulty
 */
function saveBestScore(diskCount, newScore) {
  const scores = loadBestScores();
  const key = String(diskCount);
  if (!scores[key] || newScore > scores[key]) {
    scores[key] = newScore;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(scores));
    } catch (err) {
      console.warn("Unable to persist high score:", err);
    }
    return true; // New record!
  }
  return false;
}

/* =========================================================
   5. TIMER MANAGEMENT
   ========================================================= */
function startTimer() {
  stopTimer();
  gameState.timerInterval = setInterval(() => {
    gameState.secondsElapsed += 1;
    gameState.score = calculateCurrentScore();
    updateTelemetryUI();
  }, 1000);
}

function stopTimer() {
  if (gameState.timerInterval) {
    clearInterval(gameState.timerInterval);
    gameState.timerInterval = null;
  }
}

/* =========================================================
   6. UI RENDERING & DOM MANIPULATION
   ========================================================= */

function setStatusBanner(message, type = "info") {
  dom.statusBanner.innerHTML = message;
  dom.statusBanner.className = `status-banner ${type}`;
}

function updateTelemetryUI() {
  const minMoves = calculateMinMoves(gameState.diskCount);
  const bestScores = loadBestScores();
  const bestForDiff = bestScores[String(gameState.diskCount)];

  dom.scoreDisplay.textContent = gameState.score;
  dom.movesDisplay.textContent = gameState.moves;
  dom.minMovesDisplay.textContent = minMoves;
  dom.timerDisplay.textContent = formatTime(gameState.secondsElapsed);
  dom.bestDiffLabel.textContent = DIFFICULTY_NAMES[gameState.diskCount];
  dom.bestScoreDisplay.textContent = bestForDiff !== undefined ? bestForDiff : "—";
}

/**
 * Dynamically clears and rebuilds all disks across all three rods
 */
function renderBoard() {
  dom.rodStacks.forEach((stackEl, rodIndex) => {
    stackEl.innerHTML = "";
    const disksOnRod = gameState.rods[rodIndex];

    disksOnRod.forEach((diskSize, idx) => {
      const diskEl = document.createElement("div");
      diskEl.className = "disk";
      diskEl.textContent = diskSize;

      // Proportional width calculation (34% for disk 1 up to 92% for disk 6)
      const widthPercent = 28 + diskSize * 10.5;
      diskEl.style.width = `${widthPercent}%`;
      diskEl.style.backgroundColor = DISK_COLORS[diskSize];

      // Highlight topmost disk if this rod is currently selected
      const isTopDisk = idx === disksOnRod.length - 1;
      if (gameState.selectedRod === rodIndex && isTopDisk) {
        diskEl.classList.add("selected");
      }

      // Trigger drop animation on newly moved disk
      if (gameState.lastMovedDisk === diskSize && isTopDisk) {
        diskEl.classList.add("just-placed");
      }

      stackEl.appendChild(diskEl);
    });
  });

  // Update visual border state on rod containers
  dom.rodColumns.forEach((colEl, rodIndex) => {
    colEl.classList.toggle("active-source", gameState.selectedRod === rodIndex);
  });

  // Reset transient animation flag after render
  gameState.lastMovedDisk = null;
}

/* =========================================================
   7. CORE GAMEPLAY & TOWER OF HANOI RULES
   ========================================================= */

/**
 * Populates Rod A with N disks ordered largest (bottom) to smallest (top)
 */
function populateInitialDisks(count) {
  const sourceStack = [];
  for (let size = count; size >= 1; size--) {
    sourceStack.push(size);
  }
  gameState.rods = [sourceStack, [], []];
}

/**
 * Starts a fresh active session
 */
function startGame() {
  stopTimer();
  gameState.diskCount = parseInt(dom.difficultySelect.value, 10);
  populateInitialDisks(gameState.diskCount);
  gameState.selectedRod = null;
  gameState.moves = 0;
  gameState.secondsElapsed = 0;
  gameState.score = 1000;
  gameState.status = "PLAYING";

  dom.startBtn.disabled = true;
  dom.restartBtn.disabled = false;
  dom.resultModal.classList.add("hidden");

  setStatusBanner("Game active! Click a rod to select its top disk.", "info");
  updateTelemetryUI();
  renderBoard();
  startTimer();
  sound.playSelect();
}

/**
 * Restarts the current difficulty immediately
 */
function restartGame() {
  startGame();
  setStatusBanner("Board restarted. Good luck!", "info");
}

/**
 * Resets board back to clean IDLE pre-game state
 */
function resetGame() {
  stopTimer();
  gameState.diskCount = parseInt(dom.difficultySelect.value, 10);
  populateInitialDisks(gameState.diskCount);
  gameState.selectedRod = null;
  gameState.moves = 0;
  gameState.secondsElapsed = 0;
  gameState.score = 1000;
  gameState.status = "IDLE";

  dom.startBtn.disabled = false;
  dom.restartBtn.disabled = true;
  dom.resultModal.classList.add("hidden");

  setStatusBanner('Board reset. Click <strong>Start Game</strong> when ready.', "info");
  updateTelemetryUI();
  renderBoard();
}

/**
 * Triggers visual & audio feedback on illegal actions
 */
function triggerInvalidMoveFeedback(rodIndex, reason) {
  sound.playError();
  setStatusBanner(`<strong>Invalid Move:</strong> ${reason}`, "error");

  const rodCol = dom.rodColumns[rodIndex];
  rodCol.classList.remove("shake");
  void rodCol.offsetWidth; // Force reflow to restart CSS keyframe animation
  rodCol.classList.add("shake");
}

/**
 * Handles clicking or pressing Enter/Space on any of the three rods
 */
function handleRodInteraction(rodIndex) {
  if (gameState.status === "IDLE") {
    setStatusBanner('Click <strong>Start Game</strong> first to unlock the board.', "info");
    return;
  }

  if (gameState.status !== "PLAYING") return;

  const clickedStack = gameState.rods[rodIndex];

  // Case 1: No disk currently selected -> Attempt to select topmost disk
  if (gameState.selectedRod === null) {
    if (clickedStack.length === 0) {
      triggerInvalidMoveFeedback(rodIndex, "That rod is empty. Pick a rod with disks.");
      return;
    }

    gameState.selectedRod = rodIndex;
    const topDisk = clickedStack[clickedStack.length - 1];
    sound.playSelect();
    setStatusBanner(`Selected <strong>Disk ${topDisk}</strong>. Choose a destination rod.`, "info");
    renderBoard();
    return;
  }

  // Case 2: Clicked the same rod again -> Deselect disk
  if (gameState.selectedRod === rodIndex) {
    gameState.selectedRod = null;
    sound.playSelect();
    setStatusBanner("Selection cancelled. Choose a rod to pick up a disk.", "info");
    renderBoard();
    return;
  }

  // Case 3: Attempt to move selected disk onto target rod
  const sourceStack = gameState.rods[gameState.selectedRod];
  const movingDisk = sourceStack[sourceStack.length - 1];
  const targetTopDisk = clickedStack.length > 0 ? clickedStack[clickedStack.length - 1] : null;

  // Rule 3 Check: Larger disk cannot be placed on a smaller disk
  if (targetTopDisk !== null && movingDisk > targetTopDisk) {
    triggerInvalidMoveFeedback(
      rodIndex,
      `Disk ${movingDisk} cannot be placed on smaller Disk ${targetTopDisk}.`
    );
    return;
  }

  // Execute Valid Move
  sourceStack.pop();
  clickedStack.push(movingDisk);
  gameState.lastMovedDisk = movingDisk;
  gameState.selectedRod = null;
  gameState.moves += 1;
  gameState.score = calculateCurrentScore();

  sound.playMove();
  setStatusBanner(`Moved <strong>Disk ${movingDisk}</strong> cleanly.`, "info");
  updateTelemetryUI();
  renderBoard();

  checkWinCondition();
}

/**
 * Advances to the next disk count (up to max 6) and starts the level immediately
 */
function advanceToNextLevel() {
  const MAX_DISKS = 6;
  const nextDiskCount = Math.min(MAX_DISKS, gameState.diskCount + 1);

  gameState.diskCount = nextDiskCount;
  dom.difficultySelect.value = String(nextDiskCount);
  startGame();
  setStatusBanner(
    `Level up! Now playing with <strong>${nextDiskCount} disks</strong> (${calculateMinMoves(nextDiskCount)} min moves).`,
    "info"
  );
}

/**
 * Evaluates whether all disks have been transferred to Destination (Rod C / index 2)
 */
function checkWinCondition() {
  if (gameState.rods[2].length === gameState.diskCount) {
    gameState.status = "WON";
    stopTimer();
    sound.playWin();

    const minMoves = calculateMinMoves(gameState.diskCount);
    const isNewBest = saveBestScore(gameState.diskCount, gameState.score);
    const isOptimalOrBetter = gameState.moves <= minMoves;
    const isAtMaxDisks = gameState.diskCount >= 6;
    updateTelemetryUI();

    let badgeText = "PUZZLE SOLVED";
    let titleText = "Well Done!";
    let perfMessage = `You solved the puzzle in ${gameState.moves} moves (minimum is ${minMoves}).`;

    if (isOptimalOrBetter && !isAtMaxDisks) {
      badgeText = isNewBest ? "NEW RECORD • LEVEL CLEARED" : "LEVEL CLEARED";
      titleText = "Optimal Run!";
      perfMessage = `Solved in ${gameState.moves}/${minMoves} moves! Ready for ${gameState.diskCount + 1} disks?`;
      dom.modalActionBtn.textContent = `Next Level (${gameState.diskCount + 1} Disks)`;
      dom.modalActionBtn.dataset.action = "next-level";
    } else if (isOptimalOrBetter && isAtMaxDisks) {
      badgeText = isNewBest ? "NEW RECORD • GRAND MASTER" : "GRAND MASTER";
      titleText = "6-Disk Mastery!";
      perfMessage = `Solved the 6-disk puzzle in ${gameState.moves}/${minMoves} moves! Play again to beat your score.`;
      dom.modalActionBtn.textContent = "Play Again";
      dom.modalActionBtn.dataset.action = "play-again";
    } else {
      badgeText = isNewBest ? "NEW PERSONAL BEST" : "EXTRA MOVES USED";
      titleText = "Try For Minimum Moves";
      perfMessage = `You took ${gameState.moves} moves (minimum required is ${minMoves}). Play again to unlock the next level!`;
      dom.modalActionBtn.textContent = "Play Again";
      dom.modalActionBtn.dataset.action = "play-again";
    }

    dom.resultBadge.textContent = badgeText;
    dom.resultTitle.textContent = titleText;
    dom.resultMessage.textContent = perfMessage;
    dom.finalScore.textContent = gameState.score;
    dom.finalTime.textContent = formatTime(gameState.secondsElapsed);
    dom.finalMoves.textContent = gameState.moves;
    dom.finalOptimal.textContent = minMoves;

    dom.startBtn.disabled = false;
    setStatusBanner("<strong>Congratulations!</strong> Tower transferred to Destination (C).", "success");
    dom.resultModal.classList.remove("hidden");
  }
}

/* =========================================================
   8. EVENT LISTENERS & INITIALIZATION
   ========================================================= */

// Game control buttons
dom.startBtn.addEventListener("click", startGame);
dom.restartBtn.addEventListener("click", restartGame);
dom.resetBtn.addEventListener("click", resetGame);
dom.modalActionBtn.addEventListener("click", () => {
  if (dom.modalActionBtn.dataset.action === "next-level") {
    advanceToNextLevel();
  } else {
    startGame();
  }
});

// Difficulty change updates preview board immediately
dom.difficultySelect.addEventListener("change", () => {
  resetGame();
});

// Rod click and keyboard accessibility events
dom.rodColumns.forEach((rodCol) => {
  const rodIndex = parseInt(rodCol.dataset.rod, 10);

  rodCol.addEventListener("click", () => handleRodInteraction(rodIndex));

  rodCol.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleRodInteraction(rodIndex);
    }
  });
});

// Sound toggle
dom.soundToggle.addEventListener("click", () => {
  sound.enabled = !sound.enabled;
  const label = dom.soundToggle.querySelector(".btn-label");
  const iconOn = document.getElementById("soundIconOn");
  const iconOff = document.getElementById("soundIconOff");

  if (sound.enabled) {
    label.textContent = "Sound On";
    iconOn.classList.remove("hidden");
    iconOff.classList.add("hidden");
    sound.playSelect();
  } else {
    label.textContent = "Muted";
    iconOn.classList.add("hidden");
    iconOff.classList.remove("hidden");
  }
});

// Theme toggle (Light / Dark)
dom.themeToggle.addEventListener("click", () => {
  const htmlEl = document.documentElement;
  const isDark = htmlEl.getAttribute("data-theme") === "dark";
  const nextTheme = isDark ? "light" : "dark";
  htmlEl.setAttribute("data-theme", nextTheme);

  const label = dom.themeToggle.querySelector(".btn-label");
  const iconDark = document.getElementById("themeIconDark");
  const iconLight = document.getElementById("themeIconLight");

  if (nextTheme === "dark") {
    label.textContent = "Light";
    iconDark.classList.add("hidden");
    iconLight.classList.remove("hidden");
  } else {
    label.textContent = "Dark";
    iconDark.classList.remove("hidden");
    iconLight.classList.add("hidden");
  }
});

// Initialize default board preview on page load
resetGame();