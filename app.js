const formulaInput = document.getElementById("formulaInput");
const playBtn = document.getElementById("playBtn");
const stopBtn = document.getElementById("stopBtn");
const evalBtn = document.getElementById("evalBtn");
const randomBtn = document.getElementById("randomBtn");
const presetButtons = document.getElementById("presetButtons");

const rateRange = document.getElementById("rateRange");
const volRange = document.getElementById("volRange");
const rateValue = document.getElementById("rateValue");
const volValue = document.getElementById("volValue");

const statusStat = document.getElementById("statusStat");
const sampleStat = document.getElementById("sampleStat");
const minStat = document.getElementById("minStat");
const maxStat = document.getElementById("maxStat");

const scopeCanvas = document.getElementById("scopeCanvas");
const sctx = scopeCanvas.getContext("2d");

const PRESETS = [
  {
    name: "Classic",
    expr: "(t*(t>>5|t>>8))>>(t>>16)"
  },
  {
    name: "Arp",
    expr: "((t*5&t>>7)|(t*3&t>>10))"
  },
  {
    name: "Glitch",
    expr: "(t>>6|t|t>>(t>>16))*10+((t>>11)&7)"
  },
  {
    name: "Drone",
    expr: "((t>>4)*(13&(t>>7)))|((t>>5)*(7&(t>>10)))"
  }
];

const state = {
  audioCtx: null,
  processor: null,
  gainNode: null,
  running: false,
  t: 0,
  formula: null,
  sampleRate: Number(rateRange.value),
  volume: Number(volRange.value),
  lastSamples: new Float32Array(1024),
  lastMin: 0,
  lastMax: 0
};

function compileFormula(expr) {
  // expression uses `t` and returns a byte-like integer.
  // eslint-disable-next-line no-new-func
  return new Function("t", `return (${expr});`);
}

function applyFormula() {
  try {
    state.formula = compileFormula(formulaInput.value.trim());
    statusStat.textContent = state.running ? "running" : "ready";
  } catch (err) {
    statusStat.textContent = "formula_error";
  }
}

function byteToAudio(byteVal) {
  const centered = (byteVal & 255) - 128;
  return centered / 128;
}

function ensureAudio() {
  if (!state.audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new AC();
  }

  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume();
  }

  if (!state.processor) {
    // ScriptProcessor is deprecated but still broadly supported and simple for bytebeat generation.
    state.processor = state.audioCtx.createScriptProcessor(1024, 0, 1);
    state.gainNode = state.audioCtx.createGain();
    state.gainNode.gain.value = state.volume;

    state.processor.onaudioprocess = (event) => {
      const out = event.outputBuffer.getChannelData(0);
      const scale = state.sampleRate / state.audioCtx.sampleRate;

      let localMin = 1;
      let localMax = -1;

      for (let i = 0; i < out.length; i += 1) {
        const logicalT = Math.floor(state.t);
        let byte = 0;

        if (state.formula) {
          try {
            byte = state.formula(logicalT);
          } catch {
            byte = 0;
          }
        }

        const sample = byteToAudio(byte);
        out[i] = sample;
        state.lastSamples[i] = sample;

        localMin = Math.min(localMin, sample);
        localMax = Math.max(localMax, sample);
        state.t += scale;
      }

      state.lastMin = localMin;
      state.lastMax = localMax;
      sampleStat.textContent = String(Math.floor(state.t));
      minStat.textContent = localMin.toFixed(3);
      maxStat.textContent = localMax.toFixed(3);
      drawScope();
    };

    state.processor.connect(state.gainNode);
    state.gainNode.connect(state.audioCtx.destination);
  }
}

function startAudio() {
  applyFormula();
  ensureAudio();
  state.running = true;
  statusStat.textContent = "running";
}

function stopAudio() {
  state.running = false;
  if (state.processor) {
    state.processor.disconnect();
    state.gainNode.disconnect();
    state.processor = null;
    state.gainNode = null;
  }
  statusStat.textContent = "idle";
}

function drawScope() {
  const w = scopeCanvas.width;
  const h = scopeCanvas.height;
  sctx.clearRect(0, 0, w, h);

  const grad = sctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#2f1f19");
  grad.addColorStop(1, "#1a110d");
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, w, h);

  sctx.strokeStyle = "rgba(255,215,175,0.2)";
  sctx.beginPath();
  sctx.moveTo(0, h / 2);
  sctx.lineTo(w, h / 2);
  sctx.stroke();

  sctx.strokeStyle = "#7ed7ff";
  sctx.lineWidth = 2;
  sctx.beginPath();

  const n = state.lastSamples.length;
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * w;
    const y = h / 2 - state.lastSamples[i] * (h * 0.38);
    if (i === 0) sctx.moveTo(x, y);
    else sctx.lineTo(x, y);
  }
  sctx.stroke();
}

function setPreset(preset) {
  formulaInput.value = preset.expr;
  applyFormula();
}

function buildPresetButtons() {
  PRESETS.forEach((preset) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = preset.name;
    btn.addEventListener("click", () => setPreset(preset));
    presetButtons.appendChild(btn);
  });
}

playBtn.addEventListener("click", startAudio);
stopBtn.addEventListener("click", stopAudio);
evalBtn.addEventListener("click", applyFormula);

randomBtn.addEventListener("click", () => {
  const pick = PRESETS[Math.floor(Math.random() * PRESETS.length)];
  setPreset(pick);
});

rateRange.addEventListener("input", () => {
  state.sampleRate = Number(rateRange.value);
  rateValue.textContent = String(state.sampleRate);
});

volRange.addEventListener("input", () => {
  state.volume = Number(volRange.value);
  volValue.textContent = state.volume.toFixed(2);
  if (state.gainNode) state.gainNode.gain.value = state.volume;
});

window.addEventListener("beforeunload", stopAudio);

buildPresetButtons();
setPreset(PRESETS[0]);
rateValue.textContent = String(state.sampleRate);
volValue.textContent = state.volume.toFixed(2);
drawScope();
