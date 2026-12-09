const DEFAULTS = {
  runTarget: 10,
  binCount: 1,
  maxSizeMiB: 5,
  destinationFolder: "printables",
  minDelaySeconds: 4,
  maxDelaySeconds: 8,
  minBinBreakSeconds: 8,
  maxBinBreakSeconds: 16,
  minModelDistance: 2,
  maxModelDistance: 7,
  allowedExtensions: ["3mf", "stl", "step", "stp", "fcstd", "obj"],
  activeIconColor: "orange"
};
const status = document.getElementById("status");
const getNumber = (id) => Number(document.getElementById(id).value);

function formattedDuration(totalSeconds) {
  let seconds = Math.round(totalSeconds);
  const days = Math.floor(seconds / 86400); seconds %= 86400;
  const hours = Math.floor(seconds / 3600); seconds %= 3600;
  const minutes = Math.floor(seconds / 60); seconds %= 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours || days) parts.push(`${hours}h`);
  if (minutes || hours || days) parts.push(`${minutes}m`);
  if (!days && !hours) parts.push(`${seconds}s`);
  return parts.join(" ");
}

function updateEstimate() {
  const target = getNumber("run-target");
  let bins = getNumber("bin-count");
  const minDelay = getNumber("min-delay");
  const maxDelay = getNumber("max-delay");
  const minBreak = getNumber("min-bin-break");
  const maxBreak = getNumber("max-bin-break");
  const minDistance = getNumber("min-distance");
  const maxDistance = getNumber("max-distance");
  const summary = document.getElementById("bin-summary");
  const binInput = document.getElementById("bin-count");
  const binCap = Number.isInteger(target) && target >= 1 ? Math.min(100, target) : 100;
  binInput.max = String(binCap);
  if (Number.isInteger(target) && target >= 1 && bins > binCap) {
    bins = binCap;
    binInput.value = String(binCap);
  }
  if (Number.isInteger(target) && target >= 1 && target <= 10000 && Number.isInteger(bins) && bins >= 1 && bins <= Math.min(100, target)) {
    const base = Math.floor(target / bins);
    const extra = target % bins;
    summary.textContent = extra
      ? `Bins: ${bins}; Bin size: ${base} + 1 model in each of the first ${extra} bins.`
      : `Bins: ${bins}; Bin size: ${base} models.`;
  } else {
    summary.textContent = "Choose 1–100 bins, no more than the run target.";
  }
  const values = [target, bins, minDelay, maxDelay, minBreak, maxBreak];
  if (values.every(Number.isFinite) && target >= 1 && target <= 10000 && bins >= 1 && bins <= Math.min(100, target) &&
      Number.isInteger(minDelay) && minDelay >= 1 && minDelay <= 99 && Number.isInteger(maxDelay) && maxDelay >= minDelay && maxDelay <= 100 &&
      Number.isInteger(minBreak) && minBreak >= 1 && minBreak <= 99 && Number.isInteger(maxBreak) && maxBreak >= minBreak && maxBreak <= 100) {
    const ordinaryGaps = target - bins;
    const binBreaks = bins - 1;
    const averageOrdinary = (minDelay + maxDelay) / 2;
    const averageBreak = (minBreak + maxBreak) / 2;
    const estimate = ordinaryGaps * averageOrdinary + binBreaks * averageBreak;
    document.getElementById("estimate").textContent = `Estimated wait time: ${formattedDuration(estimate)}`;
  } else {
    document.getElementById("estimate").textContent = "Estimated wait time: —";
  }
}

function syncConstraints(changedId) {
  const target = document.getElementById("run-target");
  const bins = document.getElementById("bin-count");
  const targetValue = Number(target.value);
  bins.max = String(Number.isInteger(targetValue) && targetValue >= 1 ? Math.min(100, targetValue) : 100);
  if (Number(target.value) >= 1 && Number(bins.value) > Number(bins.max)) bins.value = bins.max;

  for (const [minId, maxId] of [["min-delay", "max-delay"], ["min-bin-break", "max-bin-break"]]) {
    const min = document.getElementById(minId);
    const max = document.getElementById(maxId);
    min.max = max.value || "100";
    max.min = min.value || "1";
    if (changedId === minId && Number(min.value) > Number(max.value)) max.value = min.value;
    if (changedId === maxId && Number(max.value) < Number(min.value)) min.value = max.value;
  }
  const minDistance = document.getElementById("min-distance");
  const maxDistance = document.getElementById("max-distance");
  minDistance.max = maxDistance.value || "15";
  maxDistance.min = minDistance.value || "1";
  if (changedId === "min-distance" && Number(minDistance.value) > Number(maxDistance.value)) maxDistance.value = minDistance.value;
  if (changedId === "max-distance" && Number(maxDistance.value) < Number(minDistance.value)) minDistance.value = maxDistance.value;
  updateEstimate();
}

function setDefaults() {
  document.getElementById("run-target").value = DEFAULTS.runTarget;
  document.getElementById("bin-count").value = DEFAULTS.binCount;
  document.getElementById("max-size").value = DEFAULTS.maxSizeMiB;
  document.getElementById("folder").value = DEFAULTS.destinationFolder;
  document.getElementById("min-delay").value = DEFAULTS.minDelaySeconds;
  document.getElementById("max-delay").value = DEFAULTS.maxDelaySeconds;
  document.getElementById("min-bin-break").value = DEFAULTS.minBinBreakSeconds;
  document.getElementById("max-bin-break").value = DEFAULTS.maxBinBreakSeconds;
  document.getElementById("min-distance").value = DEFAULTS.minModelDistance;
  document.getElementById("max-distance").value = DEFAULTS.maxModelDistance;
  setAllowedExtensions(DEFAULTS.allowedExtensions);
  setActiveIconColor(DEFAULTS.activeIconColor);
  syncConstraints();
}

async function load() {
  const { settings = {} } = await browser.storage.local.get("settings");
  if (settings.destinationFolder === "foobar") settings.destinationFolder = "printables";
  if (settings.minDelaySeconds === 10 && settings.maxDelaySeconds === 30) {
    settings.minDelaySeconds = DEFAULTS.minDelaySeconds;
    settings.maxDelaySeconds = DEFAULTS.maxDelaySeconds;
  }
  if (settings.minBinBreakSeconds === 60 && settings.maxBinBreakSeconds === 180) {
    settings.minBinBreakSeconds = DEFAULTS.minBinBreakSeconds;
    settings.maxBinBreakSeconds = DEFAULTS.maxBinBreakSeconds;
  }
  if (settings.minDelaySeconds === 2 && settings.maxDelaySeconds === 7) {
    settings.minDelaySeconds = DEFAULTS.minDelaySeconds;
    settings.maxDelaySeconds = DEFAULTS.maxDelaySeconds;
  }
  if (settings.minBinBreakSeconds === 5 && settings.maxBinBreakSeconds === 15) {
    settings.minBinBreakSeconds = DEFAULTS.minBinBreakSeconds;
    settings.maxBinBreakSeconds = DEFAULTS.maxBinBreakSeconds;
  }
  const values = { ...DEFAULTS, ...settings };
  await browser.storage.local.set({ settings: values });
  document.getElementById("run-target").value = values.runTarget;
  document.getElementById("bin-count").value = values.binCount;
  document.getElementById("max-size").value = values.maxSizeMiB;
  document.getElementById("folder").value = values.destinationFolder;
  document.getElementById("min-delay").value = values.minDelaySeconds;
  document.getElementById("max-delay").value = values.maxDelaySeconds;
  document.getElementById("min-bin-break").value = values.minBinBreakSeconds;
  document.getElementById("max-bin-break").value = values.maxBinBreakSeconds;
  document.getElementById("min-distance").value = values.minModelDistance;
  document.getElementById("max-distance").value = values.maxModelDistance;
  setAllowedExtensions(values.allowedExtensions);
  setActiveIconColor(values.activeIconColor);
  syncConstraints();
}

function setAllowedExtensions(extensions) {
  const allowed = new Set(Array.isArray(extensions) ? extensions : DEFAULTS.allowedExtensions);
  for (const checkbox of document.querySelectorAll('input[name="file-type"]')) checkbox.checked = allowed.has(checkbox.value);
}

function setActiveIconColor(color) {
  const inverted = color === "green";
  document.getElementById("invert-icon-colors").checked = inverted;
  document.getElementById("running-icon-example").src = `icons/printables-${inverted ? "green" : "orange"}.svg`;
  document.getElementById("stopped-icon-example").src = `icons/printables-${inverted ? "orange" : "green"}.svg`;
}

document.getElementById("invert-icon-colors").addEventListener("change", (event) => {
  setActiveIconColor(event.target.checked ? "green" : "orange");
  status.textContent = "";
});

const timingPresets = {
  squirrel: { minDelay: 1, maxDelay: 2, minBinBreak: 2, maxBinBreak: 4 },
  cat: { minDelay: 2, maxDelay: 4, minBinBreak: 4, maxBinBreak: 8 },
  human: { minDelay: 4, maxDelay: 8, minBinBreak: 8, maxBinBreak: 16 },
  turtle: { minDelay: 8, maxDelay: 16, minBinBreak: 16, maxBinBreak: 32 }
};

for (const button of document.querySelectorAll(".pace-preset")) {
  button.addEventListener("click", () => {
    const preset = timingPresets[button.dataset.preset];
    document.getElementById("min-delay").value = preset.minDelay;
    document.getElementById("max-delay").value = preset.maxDelay;
    document.getElementById("min-bin-break").value = preset.minBinBreak;
    document.getElementById("max-bin-break").value = preset.maxBinBreak;
    syncConstraints();
    status.textContent = "Timing preset applied; click Save settings to keep it.";
  });
}

for (const input of document.querySelectorAll('input[type="number"]')) {
  input.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1) return;
    if (!/^[0-9]$/.test(event.key)) event.preventDefault();
  });
  input.addEventListener("beforeinput", (event) => {
    if (event.inputType.startsWith("insert") && event.data && /[^0-9]/.test(event.data)) event.preventDefault();
  });
  input.addEventListener("input", () => {
    const digits = input.value.replace(/[^0-9]/g, "");
    if (digits !== input.value) input.value = digits;
  });
}

for (const id of ["run-target", "bin-count", "min-delay", "max-delay", "min-bin-break", "max-bin-break", "min-distance", "max-distance"]) {
  const input = document.getElementById(id);
  input.addEventListener("input", () => {
    status.textContent = "";
    syncConstraints(id);
  });
  input.addEventListener("change", () => {
    status.textContent = "";
    syncConstraints(id);
  });
}

for (const id of ["max-size", "folder"]) {
  document.getElementById(id).addEventListener("input", () => { status.textContent = ""; });
}
for (const checkbox of document.querySelectorAll('input[name="file-type"]')) {
  checkbox.addEventListener("change", () => { status.textContent = ""; });
}
for (const input of document.querySelectorAll('input[type="number"]')) {
  input.addEventListener("wheel", (event) => {
    if (document.activeElement !== input || !input.value) return;
    event.preventDefault();
    const step = Number(input.step) || 1;
    const direction = event.deltaY < 0 ? 1 : -1;
    // Paired maximum fields may step below their current dynamic min; syncConstraints
    // then lowers the corresponding minimum to keep the pair valid.
    const min = input.id === "max-delay" || input.id === "max-bin-break" || input.id === "max-distance"
      ? 1
      : (input.min === "" ? -Infinity : Number(input.min));
    const max = input.max === "" ? Infinity : Number(input.max);
    const value = Math.min(max, Math.max(min, Number(input.value) + direction * step));
    input.value = String(value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, { passive: false });
}

document.getElementById("reset").addEventListener("click", async () => {
  setDefaults();
  await browser.storage.local.set({ settings: { ...DEFAULTS } });
  status.textContent = "Defaults restored.";
});

document.getElementById("save").addEventListener("click", async () => {
  syncConstraints();
  const runTarget = getNumber("run-target");
  const binCount = getNumber("bin-count");
  const maxSizeMiB = getNumber("max-size");
  const rawFolder = document.getElementById("folder").value.trim().replace(/\\/g, "/");
  const destinationFolder = rawFolder.replace(/\/+$/g, "");
  const minDelaySeconds = getNumber("min-delay");
  const maxDelaySeconds = getNumber("max-delay");
  const minBinBreakSeconds = getNumber("min-bin-break");
  const maxBinBreakSeconds = getNumber("max-bin-break");
  const minModelDistance = getNumber("min-distance");
  const maxModelDistance = getNumber("max-distance");
  const allowedExtensions = [...document.querySelectorAll('input[name="file-type"]:checked')].map((input) => input.value);
  const activeIconColor = document.getElementById("invert-icon-colors").checked ? "green" : "orange";
  if (!Number.isInteger(runTarget) || runTarget < 1 || runTarget > 10000) {
    status.textContent = "Choose a run target from 1 to 10000 models.";
    return;
  }
  if (!Number.isInteger(binCount) || binCount < 1 || binCount > 100 || binCount > runTarget) {
    status.textContent = "Choose a bin count from 1 to 100, no more than the run target.";
    return;
  }
  if (!Number.isInteger(maxSizeMiB) || maxSizeMiB < 1 || maxSizeMiB > 100) {
    status.textContent = "Enter a whole-number size from 1 to 100 MiB.";
    return;
  }
  if (rawFolder.startsWith("/") || rawFolder.startsWith("~") || /^[A-Za-z]:/.test(rawFolder) || destinationFolder.split("/").some((part) => part === ".." || part === ".")) {
    status.textContent = "Use a relative subfolder without . or .. path segments.";
    return;
  }
  if (!Number.isInteger(minDelaySeconds) || minDelaySeconds < 1 || minDelaySeconds > 99 || !Number.isInteger(maxDelaySeconds) || maxDelaySeconds < minDelaySeconds || maxDelaySeconds > 100) {
    status.textContent = "Model waits: minimum 1–99 seconds; maximum must be at least the minimum and at most 100.";
    return;
  }
  if (!Number.isInteger(minBinBreakSeconds) || minBinBreakSeconds < 1 || minBinBreakSeconds > 99 || !Number.isInteger(maxBinBreakSeconds) || maxBinBreakSeconds < minBinBreakSeconds || maxBinBreakSeconds > 100) {
    status.textContent = "Bin breaks: minimum 1–99 seconds; maximum must be at least the minimum and at most 100.";
    return;
  }
  if (!Number.isInteger(minModelDistance) || minModelDistance < 1 || minModelDistance > 15 || !Number.isInteger(maxModelDistance) || maxModelDistance < minModelDistance || maxModelDistance > 15) {
    status.textContent = "Model distance must be from 1 to 15; maximum must be at least the minimum.";
    return;
  }
  if (!allowedExtensions.length) {
    status.textContent = "Select at least one file type.";
    return;
  }
  await browser.storage.local.set({ settings: {
    runTarget, binCount, maxSizeMiB, destinationFolder,
    minDelaySeconds, maxDelaySeconds, minBinBreakSeconds, maxBinBreakSeconds, minModelDistance, maxModelDistance, allowedExtensions, activeIconColor
  } });
  status.textContent = "Saved.";
  updateEstimate();
});

load();
