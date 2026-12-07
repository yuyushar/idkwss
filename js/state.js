// =========================================================
// GLOBAL GAME, MULTIPLAYER ROOM (CO-OP & PVP) & QUIZ STATE
// =========================================================

let state = {
  studentName: "",
  gameMode: "SOLO", // 'SOLO', 'COOP', 'PVP'
  aiDifficulty: "normal", // 'normal', 'hard', 'nightmare'
  multiSubMode: "COOP", // 'COOP' or 'PVP' inside Room Lobby
  coopRole: "NONE", // 'HOST' (P1) or 'GUEST' (P2)
  roomCode: "",
  sheetsUrl:
    localStorage.getItem("cs_sheets_url") ||
    "https://script.google.com/macros/s/AKfycbyMByPxJfUV_VMJL4rKuFwAGFBcpmRyBKmsePD3tzcMNLZJyKOA2umLaB-OxIYUPaXUDA/exec",
  cmd: COMMANDERS[0],
  commanderChoices: [],
  cmdAssistFlash: 0,
  partnerAssistFlash: 0,
  coins: 14,
  livesLeft: 0, // 0 = unlimited (Normal), >0 = nyawa terbatas (Hard/Taktis)
  stageIdx: 0,
  pvpRound: 0,
  pvpMyWins: 0,
  pvpPartnerWins: 0,
  pvpEnemyLineup: null,
  pvpPartnerLineupReady: false,
  lineup: [null, null, null, null, null],
  shop: [],
  trackedPetIds: [], // Bisa track bocil-bocil pet (Basic/Rare/Epic) maupun bahan resep!
  trackedRecipeId: "PLASMA_FENRIR",
  totalSwaps: 0,
  optimalSwaps: 0,
  bubCursor: { pass: 1, idx: 0, swappedInPass: false, endOfPass: false, finalized: false, gapSkipIdx: 0 },
  seqBattleScoreSum: 0,
  seqBattleCount: 0,
  seqComboHits: 0,
  seqComboChecks: 0,
  battlesWon: 0,
  arenaPhase: "PREP",
  battleSpeed: 1,
  battleRunId: 0,
  activeStepIdx: -1,
  activeEnemyStepIdx: -1,
  battleBanner: "",
  enemies: [],
  vfx: [],
  floatTexts: [],
  shieldWaves: [],
  auraRings: [],
  shakeTime: 0,
  soundMuted: false,
  myReady: false,
  partner: {
    connected: false,
    name: "Teman Room",
    cmd: COMMANDERS[1],
    ready: false,
  },
};

// Materi & Tutorial states
let seqAnimTimer = null;
let bubAnimArr = [65, 25, 80, 18];
let bubAnimI = 0;
let bubAnimPass = 1;
let bubAnimSwaps = 0;
let bubAnimPhase = "COMPARE";
let bubAnimSorted = false;
let bubAnimRunning = false;
let bubAnimTimer = null;
let tutStepIdx = 0;

// Quiz states
let activeQuizList = [];
let activeQuizIdx = 0;
let activeQuizAnswers = {};
let latestReport = null;
