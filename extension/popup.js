const runInfoNode = document.getElementById("run-info");
const settingsNode = document.getElementById("settings");
const folderStatsNode = document.getElementById("folder-stats");
const startButton = document.getElementById("start");
const startWrapNode = document.getElementById("start-wrap");
const stopButton = document.getElementById("stop");
const tabNoteNode = document.getElementById("tab-note");
const openFolderButton = document.getElementById("open-folder");
const settingsDetails = document.getElementById("settings-details");
let latestFolderDownloadId = null;
let popupNotice = "";
let activeIconColor = "orange";
let currentSettings = {};
let currentFolder = "";
let runActive = false;

function isResultsTabUrl(rawUrl) {
  if (!rawUrl) return false;
  try {
    const url = new URL(rawUrl);
    return url.origin === "https://www.printables.com" && !/^\/model\/\d+(?:\/|$)/.test(url.pathname);
  } catch (_) {
    return false;
  }
}

async function refreshStartAvailability() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const validResultsTab = isResultsTabUrl(tab?.url);
  startButton.disabled = runActive || !validResultsTab;
  startButton.classList.toggle("is-primary", !startButton.disabled);
  tabNoteNode.hidden = validResultsTab || runActive;
  const startTitle = runActive
    ? "A run is already active"
    : (validResultsTab ? "Start collecting from this Printables results tab" : "Open a Printables results tab to start");
  startButton.title = startTitle;
  startWrapNode.title = startTitle;
}

const savedSettingsExpanded = localStorage.getItem("settingsExpanded");
if (savedSettingsExpanded !== null) settingsDetails.open = savedSettingsExpanded === "true";
settingsDetails.addEventListener("toggle", () => {
  localStorage.setItem("settingsExpanded", String(settingsDetails.open));
});

function renderRows(container, rows) {
  container.replaceChildren();
  for (const [label, value, valueClass = "", title = ""] of rows) {
    const labelNode = document.createElement("span");
    labelNode.className = "info-label";
    labelNode.textContent = label;
    const valueNode = document.createElement("span");
    valueNode.className = `info-value ${valueClass}`;
    valueNode.textContent = value;
    if (title) valueNode.title = title;
    container.append(labelNode, valueNode);
  }
}

function activityFor(message, active) {
  if (!active) {
    if (/^finished/i.test(message)) return "Finished";
    if (/^stopped/i.test(message)) return "Stopped";
    if (/results tab was closed/i.test(message)) return "Results tab closed";
    return "Idle";
  }
  if (/^Starting/i.test(message)) return "Loading filtered results";
  if (/^Opening a random result/i.test(message)) return "Opening a model";
  if (/^Checking model/i.test(message)) return "Checking model files";
  if (/^Downloading/i.test(message)) return "Downloading a file";
  if (/^Waiting for .*result cards/i.test(message) || /^Waiting for more filtered results/i.test(message)) return "Loading more results";
  if (/^Saved/i.test(message)) return "Waiting before next model";
  if (/^Skipped/i.test(message)) return "Skipping model";
  if (/^Could not/i.test(message)) return "Could not open model";
  return "Working";
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days) return `${days}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  if (minutes) return `${minutes}m ${total % 60}s`;
  return `${total}s`;
}

function estimatedInitialRunSeconds(target) {
  const bins = Math.max(1, Math.min(currentSettings.binCount ?? 1, target, 100));
  const normalAverage = ((currentSettings.minDelaySeconds ?? 4) + (currentSettings.maxDelaySeconds ?? 8)) / 2;
  const binAverage = ((currentSettings.minBinBreakSeconds ?? 8) + (currentSettings.maxBinBreakSeconds ?? 16)) / 2;
  const configuredWaits = (target - bins) * normalAverage + (bins - 1) * binAverage;
  return Math.round(target * 4 + configuredWaits);
}

function estimatedRunSeconds(startedAt, elapsedSeconds, saved, target) {
  const initialAverage = estimatedInitialRunSeconds(target) / Math.max(1, target);
  let averageState = null;
  try { averageState = JSON.parse(localStorage.getItem("runEstimate")); } catch (_) {}
  if (!averageState || averageState.startedAt !== startedAt) {
    averageState = { startedAt, averageSecondsPerModel: initialAverage, sampledDownloads: 0 };
  }
  if (elapsedSeconds != null && saved > averageState.sampledDownloads) {
    const observedAverage = elapsedSeconds / saved;
    const newSamples = saved - averageState.sampledDownloads;
    const damping = 1 - Math.pow(0.75, newSamples); // 25% adjustment per completed download
    averageState.averageSecondsPerModel += damping * (observedAverage - averageState.averageSecondsPerModel);
    averageState.sampledDownloads = saved;
    localStorage.setItem("runEstimate", JSON.stringify(averageState));
  }
  return saved >= target && elapsedSeconds != null
    ? elapsedSeconds
    : averageState.averageSecondsPerModel * target;
}

async function refreshSettings() {
  const { settings = {} } = await browser.storage.local.get("settings");
  currentSettings = settings;
  currentFolder = settings.destinationFolder || "";
  const target = settings.runTarget ?? 10;
  const bins = Math.max(1, Math.min(settings.binCount ?? 1, target, 100));
  const base = Math.floor(target / bins);
  const extra = target % bins;
  const fileTypes = (settings.allowedExtensions || ["3mf", "stl", "step", "stp", "fcstd", "obj"])
    .map((ext) => ext.toUpperCase()).join(", ");
  const preset = [
    { id: "squirrel", icon: "🐿️", name: "Speedy Squirrel", values: [1, 2, 2, 4] },
    { id: "cat", icon: "🐈", name: "Crazy Cat", values: [2, 4, 4, 8] },
    { id: "human", icon: "🧍", name: "Hasty Human", values: [4, 8, 8, 16] },
    { id: "turtle", icon: "🐢", name: "Tranquil Turtle", values: [8, 16, 16, 32] }
  ].find(({ values }) => values[0] === settings.minDelaySeconds && values[1] === settings.maxDelaySeconds &&
    values[2] === settings.minBinBreakSeconds && values[3] === settings.maxBinBreakSeconds);
  activeIconColor = settings.activeIconColor === "green" ? "green" : "orange";
  const stoppedIconColor = activeIconColor === "green" ? "orange" : "green";
  renderRows(settingsNode, [
    ["Models per run", String(target)],
    ["Bins", String(bins)],
    ["Bin size", extra ? `${base} + 1 in first ${extra}` : `${base} each`],
    ["Maximum file size", `< ${settings.maxSizeMiB ?? 5} MiB`],
    ["File types", fileTypes],
    ["Destination", settings.destinationFolder || "Firefox download folder"],
    ["Model distance", `${settings.minModelDistance ?? 2}–${settings.maxModelDistance ?? 7} cards`],
    ...(preset ? [["Pace", `${preset.icon} ${preset.name}`]] : []),
    ["Normal wait", `${settings.minDelaySeconds ?? 4}–${settings.maxDelaySeconds ?? 8}s`],
    ["Bin break", `${settings.minBinBreakSeconds ?? 8}–${settings.maxBinBreakSeconds ?? 16}s`],
    ["Icon colors", `${activeIconColor} running / ${stoppedIconColor} stopped`]
  ]);
  refreshFolderStats(settings.destinationFolder || "");
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(1)} ${units[unit]}`;
}

function renderFolderStats(count, size) {
  folderStatsNode.replaceChildren();
  folderStatsNode.append(document.createTextNode("History: "));
  const countNode = document.createElement("span");
  countNode.className = "stats-value";
  countNode.textContent = String(count);
  folderStatsNode.append(countNode, document.createTextNode(" files · "));
  const sizeNode = document.createElement("span");
  sizeNode.className = "stats-value";
  sizeNode.textContent = size;
  folderStatsNode.append(sizeNode);
}

async function refreshFolderStats(folder) {
  const normalized = String(folder).replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!normalized) {
    latestFolderDownloadId = null;
    openFolderButton.disabled = true;
    folderStatsNode.textContent = "Folder totals unavailable when saving directly to Firefox’s download folder.";
    return;
  }
  const segments = normalized.split("/");
  const folderPath = `/${normalized}/`.toLowerCase();
  try {
    const items = await browser.downloads.search({ query: [segments[segments.length - 1]] });
    const matching = items.filter((item) => item.state === "complete" &&
      String(item.filename || "").replace(/\\/g, "/").toLowerCase().includes(folderPath));
    matching.sort((a, b) => String(b.startTime || "").localeCompare(String(a.startTime || "")));
    latestFolderDownloadId = matching[0]?.id ?? null;
    openFolderButton.disabled = latestFolderDownloadId == null;
    const bytes = matching.reduce((sum, item) => {
      const size = Number(item.fileSize >= 0 ? item.fileSize : item.totalBytes);
      return sum + (Number.isFinite(size) && size > 0 ? size : 0);
    }, 0);
    renderFolderStats(matching.length, formatBytes(bytes));
  } catch (error) {
    latestFolderDownloadId = null;
    openFolderButton.disabled = true;
    folderStatsNode.textContent = `Could not read Firefox download history: ${error.message}`;
  }
}

async function refreshStatus() {
  const state = await browser.runtime.sendMessage({ type: "get-state" });
  const active = Boolean(state?.active);
  runActive = active;
  const maxFiles = state?.maxFiles ?? 10;
  const saved = state?.saved ?? 0;
  const remaining = Math.max(0, maxFiles - saved);
  const nextEvent = active && state?.nextEventAt
    ? `in ${Math.max(0, Math.ceil((state.nextEventAt - Date.now()) / 1000))}s`
    : (active ? "When current model is ready" : "—");
  const status = active ? "RUNNING" : (/^finished/i.test(state?.message || "") ? "FINISHED" : "STOPPED");
  const statusClass = active
    ? `status-running-${activeIconColor}`
    : `status-${status === "FINISHED" ? "finished" : "stopped"}-${activeIconColor === "green" ? "orange" : "green"}`;
  const cardsToSkip = state?.cardsToSkip == null ? "—" : String(state.cardsToSkip);
  const popupStart = Number(localStorage.getItem("lastRunStartedAt"));
  const startedAt = state?.startedAt || (state?.active && popupStart ? popupStart : null);
  const elapsedAt = state?.active ? Date.now() : (state?.endedAt || startedAt);
  const elapsedSeconds = startedAt ? Math.max(0, (elapsedAt - startedAt) / 1000) : null;
  const elapsed = elapsedSeconds == null ? "—" : formatDuration(elapsedSeconds);
  const estimatedTotal = estimatedRunSeconds(startedAt, elapsedSeconds, saved, maxFiles);
  const estimate = formatDuration(estimatedTotal);
  const bins = Math.max(1, Math.min(currentSettings.binCount ?? 1, maxFiles, 100));
  let nextBinPause = "Not used (1 bin)";
  if (bins > 1) {
    const minPause = currentSettings.minBinBreakSeconds ?? 5;
    const maxPause = currentSettings.maxBinBreakSeconds ?? 15;
    nextBinPause = state?.nextEventType === "bin-break" && state?.nextEventAt
      ? `Scheduled; in ${Math.max(0, Math.ceil((state.nextEventAt - Date.now()) / 1000))}s`
      : `${minPause}–${maxPause}s at next bin boundary`;
  }
  renderRows(runInfoNode, [
    ["Status", status, statusClass],
    ["Downloaded", `${saved} / ${maxFiles}`],
    ["Downloads left", String(remaining)],
    ["Time Elapsed/Est.", `${elapsed} / ${estimate}`, "", "Starts with 4 seconds per model plus configured waits. After each download, the average elapsed time per model moves 25% toward the observed average, including page loading and waits."],
    ["Next event", nextEvent],
    ["Card skip", cardsToSkip],
    ["Next bin pause", nextBinPause],
    ["Activity", popupNotice || activityFor(state?.message || "Idle.", active)]
  ]);
  stopButton.classList.toggle("is-active", active);
  await refreshStartAvailability();
}

startButton.addEventListener("click", async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !isResultsTabUrl(tab.url)) {
    popupNotice = "Open Printables results first";
    await refreshStatus();
    return;
  }
  localStorage.setItem("lastRunStartedAt", String(Date.now()));
  await browser.runtime.sendMessage({ type: "start", tabId: tab.id });
  popupNotice = "";
  await refreshStatus();
});

stopButton.addEventListener("click", async () => {
  await browser.runtime.sendMessage({ type: "stop" });
  popupNotice = "";
  await refreshStatus();
  window.close();
});

document.getElementById("options").addEventListener("click", async () => {
  await browser.runtime.openOptionsPage();
  window.close();
});

openFolderButton.addEventListener("click", async () => {
  if (latestFolderDownloadId == null) return;
  try {
    await browser.downloads.show(latestFolderDownloadId);
  } catch (error) {
    popupNotice = `Could not open destination: ${error.message}`;
    refreshStatus();
  }
});

refreshStatus();
refreshSettings();
setInterval(refreshStatus, 1000);

browser.downloads.onChanged.addListener((delta) => {
  if (delta.state?.current === "complete") {
    refreshFolderStats(currentFolder);
    refreshStatus();
  }
});

browser.tabs.onActivated.addListener(() => refreshStartAvailability());
browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if ((changeInfo.url || changeInfo.status === "complete") && tab.active) refreshStartAvailability();
});
