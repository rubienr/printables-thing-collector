const API = "https://api.printables.com/graphql/";
const DEFAULTS = {
  runTarget: 10, binCount: 1, maxSizeMiB: 5, destinationFolder: "printables",
  minDelaySeconds: 4, maxDelaySeconds: 8, minBinBreakSeconds: 8, maxBinBreakSeconds: 16,
  minModelDistance: 2, maxModelDistance: 7,
  allowedExtensions: ["3mf", "stl", "step", "stp", "fcstd", "obj"],
  activeIconColor: "orange"
};
let settings = { ...DEFAULTS };
let downloadedModels = new Set();
let advanceTimer = null;
let lastTooltipUpdateAt = 0;
let run = {
  active: false, tabId: null, listingTabId: null, maxFiles: 10, saved: 0,
  seen: [], queue: [], busy: false, detailTabId: null, exhausted: false, message: "Idle.",
  positionCounter: 0, lastPosition: null, nextPosition: null, scrolling: false,
  nextEventAt: null, nextEventDuration: 0
};

function normalizedSettings(saved = {}) {
  const result = { ...DEFAULTS, ...saved };
  if (result.destinationFolder === "foobar") result.destinationFolder = "printables";
  if (saved.minDelaySeconds === 10 && saved.maxDelaySeconds === 30) {
    result.minDelaySeconds = DEFAULTS.minDelaySeconds;
    result.maxDelaySeconds = DEFAULTS.maxDelaySeconds;
  }
  if (saved.minBinBreakSeconds === 60 && saved.maxBinBreakSeconds === 180) {
    result.minBinBreakSeconds = DEFAULTS.minBinBreakSeconds;
    result.maxBinBreakSeconds = DEFAULTS.maxBinBreakSeconds;
  }
  if (saved.minDelaySeconds === 2 && saved.maxDelaySeconds === 7) {
    result.minDelaySeconds = DEFAULTS.minDelaySeconds;
    result.maxDelaySeconds = DEFAULTS.maxDelaySeconds;
  }
  if (saved.minBinBreakSeconds === 5 && saved.maxBinBreakSeconds === 15) {
    result.minBinBreakSeconds = DEFAULTS.minBinBreakSeconds;
    result.maxBinBreakSeconds = DEFAULTS.maxBinBreakSeconds;
  }
  return result;
}

browser.storage.local.get(["settings", "downloadedModels"]).then((stored) => {
  settings = normalizedSettings(stored.settings || {});
  browser.storage.local.set({ settings });
  if (!run.active) run.maxFiles = settings.runTarget;
  downloadedModels = new Set(stored.downloadedModels || []);
  updateActionBadge();
});

browser.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.settings) return;
  settings = normalizedSettings(changes.settings.newValue || {});
  if (!run.active) run.maxFiles = settings.runTarget;
  updateActionBadge();
});

function updateMessage(message) {
  if (!run.active && run.startedAt && !run.endedAt) run.endedAt = Date.now();
  run.message = message;
  browser.storage.local.set({ run });
  updateActionBadge();
}

function updateActionBadge() {
  if (!run.active) run.nextEventAt = null;
  const remaining = Math.max(0, run.maxFiles - run.saved);
  const text = run.active ? String(remaining) : "";
  browser.browserAction.setBadgeText({ text });
  const activeColor = settings.activeIconColor === "green" ? "green" : "orange";
  browser.browserAction.setBadgeBackgroundColor({ color: activeColor === "green" ? "#299447" : "#e27546" });
  renderActionIcon();
  const statusText = run.active ? "RUNNING" : (run.tabId == null ? "STOPPED" :
    (/^finished/i.test(run.message) ? "FINISHED" : "STOPPED"));
  const nextEvent = run.active && run.nextEventAt
    ? `in ${Math.max(0, Math.ceil((run.nextEventAt - Date.now()) / 1000))}s`
    : (run.active ? "processing model…" : "—");
  updateActionTooltip(statusText, nextEvent, remaining);
}

function updateActionTooltip(statusText, nextEvent, remaining) {
  browser.browserAction.setTitle({
    title: `Printables Thing Collector\nSTATUS: ${statusText}\nNEXT: ${nextEvent}\nLEFT: ${remaining}`
  });
  lastTooltipUpdateAt = Date.now();
}

const actionCanvas = document.createElement("canvas");
actionCanvas.width = 48;
actionCanvas.height = 48;
const actionContext = actionCanvas.getContext("2d");
const actionImages = {};
for (const color of ["green", "orange"]) {
  const image = new Image();
  image.src = browser.runtime.getURL(`icons/printables-${color}.svg`);
  image.onload = () => renderActionIcon();
  actionImages[color] = image;
}

function renderActionIcon() {
  const activeColor = settings.activeIconColor === "green" ? "green" : "orange";
  const color = run.active ? activeColor : (activeColor === "green" ? "orange" : "green");
  const image = actionImages[color];
  if (!image?.complete || !image.naturalWidth) return;
  actionContext.clearRect(0, 0, 48, 48);
  actionContext.drawImage(image, 0, 0, 48, 48);
  if (run.active && run.nextEventAt && run.nextEventDuration > 0) {
    const fraction = Math.max(0, Math.min(1, (run.nextEventAt - Date.now()) / run.nextEventDuration));
    actionContext.beginPath();
    actionContext.arc(24, 24, 22, 0, Math.PI * 2);
    actionContext.lineWidth = 4;
    actionContext.strokeStyle = "rgba(255,255,255,0.48)";
    actionContext.stroke();
    if (fraction > 0) {
      actionContext.beginPath();
      actionContext.arc(24, 24, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fraction);
      actionContext.lineWidth = 4;
      actionContext.lineCap = "round";
      actionContext.strokeStyle = activeColor === "orange" ? "#43c763" : "#e27546";
      actionContext.stroke();
    }
  }
  browser.browserAction.setIcon({ imageData: actionContext.getImageData(0, 0, 48, 48) });
}

setInterval(() => {
  if (!run.active || !run.nextEventAt) return;
  renderActionIcon();
  if (Date.now() - lastTooltipUpdateAt >= 5000) {
    const remaining = Math.max(0, run.maxFiles - run.saved);
    updateActionTooltip("RUNNING", `in ${Math.max(0, Math.ceil((run.nextEventAt - Date.now()) / 1000))}s`, remaining);
  }
}, 1000);

function randomNormalBetween(minimum, maximum) {
  if (minimum === maximum) return minimum;
  const mean = (minimum + maximum) / 2;
  const deviation = (maximum - minimum) / 6;
  // Rejection sampling gives a normal-shaped distribution strictly inside bounds.
  for (;;) {
    let u = 0;
    let v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    const value = mean + z * deviation;
    if (value >= minimum && value <= maximum) return value;
  }
}

function isBinBoundary(completed, total, binCount) {
  if (completed >= total || binCount <= 1) return false;
  const base = Math.floor(total / binCount);
  const extra = total % binCount;
  let boundary = 0;
  for (let bin = 0; bin < binCount - 1; bin += 1) {
    boundary += base + (bin < extra ? 1 : 0);
    if (boundary === completed) return true;
  }
  return false;
}

function destinationPath(filename) {
  const folder = String(settings.destinationFolder || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return folder ? `${folder}/${filename}` : filename;
}

async function tellListing(type) {
  if (run.listingTabId == null) return;
  try { return await browser.tabs.sendMessage(run.listingTabId, { type }); } catch (_) {}
}

async function requestListingScroll() {
  if (!run.active || run.scrolling) return;
  run.scrolling = true;
  const response = await tellListing("scroll-listing");
  if (!response?.ok) run.scrolling = false;
}

async function getPrint(printId) {
  const response = await fetch(API, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: "query CollectorPrint($id: ID!) { print(id: $id) { id name stls { id name fileSize } } }",
      variables: { id: String(printId) }
    })
  });
  if (!response.ok) throw new Error(`Printables API returned HTTP ${response.status}`);
  const data = await response.json();
  if (data.errors?.length) throw new Error(data.errors[0].message || "Could not read model files");
  return data.data?.print;
}

function eligibleFiles(print) {
  const sizeLimit = Number(settings.maxSizeMiB) * 1024 * 1024;
  const extensions = Array.isArray(settings.allowedExtensions) ? settings.allowedExtensions : DEFAULTS.allowedExtensions;
  return (print?.stls || [])
    .filter((file) => extensions.some((extension) => String(file.name || "").toLowerCase().endsWith(`.${extension}`)) && Number(file.fileSize) > 0 && Number(file.fileSize) < sizeLimit)
    .sort((a, b) => Number(a.fileSize) - Number(b.fileSize));
}

async function getDownloadUrl(printId, fileId) {
  const response = await fetch(API, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: "mutation CollectorDownload($printId: ID!, $files: [DownloadFileInput]!, $source: DownloadSourceEnum!) { getDownloadLink(printId: $printId, files: $files, source: $source) { ok output { link } } }",
      variables: {
        printId: String(printId), source: "model_detail",
        files: [{ fileType: "stl", ids: [String(fileId)] }]
      }
    })
  });
  if (!response.ok) throw new Error(`Download API returned HTTP ${response.status}`);
  const data = await response.json();
  if (data.errors?.length) throw new Error(data.errors[0].message || "Could not get download link");
  const result = data.data?.getDownloadLink;
  if (!result?.ok || !result.output?.link) throw new Error("Printables did not provide a download link");
  return result.output.link;
}

function waitForDownload(downloadId, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      browser.downloads.onChanged.removeListener(onChanged);
      error ? reject(error) : resolve();
    };
    const timer = setTimeout(() => finish(new Error("Timed out waiting for the download")), timeoutMs);
    function onChanged(delta) {
      if (delta.id !== downloadId) return;
      if (delta.state?.current === "complete") finish();
      else if (delta.error?.current) finish(new Error(delta.error.current));
    }
    browser.downloads.onChanged.addListener(onChanged);
    // Cover a very fast download that completed before the listener was attached.
    browser.downloads.search({ id: downloadId }).then((items) => {
      const item = items[0];
      if (item?.state === "complete") finish();
      else if (item?.error) finish(new Error(item.error));
    }).catch(() => {});
  });
}

async function closeDetailTab() {
  if (run.detailTabId != null) {
    try { await browser.tabs.remove(run.detailTabId); } catch (_) {}
    run.detailTabId = null;
  }
}

async function advanceAfterWait() {
  if (!run.active) return;
  processNext();
}

async function completeCandidate(success, modelId, message) {
  await closeDetailTab();
  run.busy = false;
  if (success) {
    run.saved += 1;
    downloadedModels.add(String(modelId));
    await browser.storage.local.set({ downloadedModels: [...downloadedModels] });
  }
  updateMessage(message);
  if (run.active && run.saved >= run.maxFiles) {
    run.active = false;
    clearTimeout(advanceTimer);
    advanceTimer = null;
    updateMessage(`Finished: saved ${run.saved}/${run.maxFiles} models.`);
    return;
  }
  if (!run.active) return;
  if (run.exhausted && !run.queue.length) {
    run.active = false;
    updateMessage(`Finished scanning the loaded results. Saved ${run.saved}/${run.maxFiles} models.`);
    return;
  }
  const binBreak = success && isBinBoundary(run.saved, run.maxFiles, Number(settings.binCount));
  run.nextEventType = binBreak ? "bin-break" : "model-wait";
  if (run.lastPosition != null && run.nextPosition == null) {
    run.nextPosition = run.lastPosition + Math.max(1, Math.round(randomNormalBetween(
      Number(settings.minModelDistance), Number(settings.maxModelDistance)
    )));
  }
  const minimum = Number(binBreak ? settings.minBinBreakSeconds : settings.minDelaySeconds);
  const maximum = Number(binBreak ? settings.maxBinBreakSeconds : settings.maxDelaySeconds);
  const delay = randomNormalBetween(minimum, maximum);
  run.nextEventDuration = delay * 1000;
  run.nextEventAt = Date.now() + run.nextEventDuration;
  updateMessage(`${message} ${binBreak ? "Next bin break" : "Next scroll"} in ${delay.toFixed(1)} seconds…`);
  clearTimeout(advanceTimer);
  advanceTimer = setTimeout(() => {
    advanceTimer = null;
    run.nextEventAt = null;
    updateActionBadge();
    advanceAfterWait();
  }, delay * 1000);
}

async function handleModel(modelId, tabId) {
  if (!run.active || tabId !== run.detailTabId || run.busy !== "loading") return;
  run.busy = true;
  const id = String(modelId);
  try {
    if (downloadedModels.has(id)) {
      await completeCandidate(false, id, `Skipping previously downloaded model ${id}.`);
      return;
    }
    updateMessage(`Checking model ${id} for its smallest eligible file…`);
    const print = await getPrint(id);
    if (!print) throw new Error("Model details were unavailable");
    const files = eligibleFiles(print);
    if (!files.length) {
      await completeCandidate(false, id, `Skipped ${print.name || id}: no eligible file below ${settings.maxSizeMiB} MiB.`);
      return;
    }
    const file = files[0];
    const url = await getDownloadUrl(id, file.id);
    const extension = file.name.split(".").pop().toLowerCase();
    const safeName = `${String(print.name || id).replace(/[\\/:*?"<>|]/g, "_").slice(0, 100)}-${file.id}.${extension}`;
    const downloadId = await browser.downloads.download({
      url,
      filename: destinationPath(safeName),
      conflictAction: "uniquify",
      saveAs: false
    });
    updateMessage(`Downloading ${file.name} (${(Number(file.fileSize) / 1048576).toFixed(2)} MiB)…`);
    await waitForDownload(downloadId);
    await completeCandidate(true, id, `Saved ${file.name} from ${print.name || id}.`);
  } catch (error) {
    await completeCandidate(false, id, `Skipped model ${id}: ${error.message}`);
  }
}

async function processNext() {
  if (!run.active || run.busy || run.detailTabId != null) return;
  run.queue = run.queue.filter((item) => !downloadedModels.has(String(item.id)));
  let next;
  if (run.lastPosition == null) {
    next = run.queue.splice(Math.floor(Math.random() * run.queue.length), 1)[0];
  } else {
    if (run.nextPosition == null) {
      run.nextPosition = run.lastPosition + Math.max(1, Math.round(randomNormalBetween(
        Number(settings.minModelDistance), Number(settings.maxModelDistance)
      )));
    }
    const targetIndex = run.queue.findIndex((item) => item.position >= run.nextPosition);
    if (targetIndex >= 0) {
      run.queue.splice(0, targetIndex);
      next = run.queue.shift();
    } else if (run.exhausted && run.queue.length) {
      // Near the end of the listing, use remaining results even if the configured gap cannot be met.
      next = run.queue.shift();
    } else if (run.exhausted) {
      next = undefined;
    } else {
      updateMessage(`Waiting for ${run.nextPosition - run.lastPosition} result cards of distance…`);
      requestListingScroll();
      return;
    }
  }
  if (!next) {
    if (run.exhausted) {
      run.active = false;
      updateMessage(`Finished scanning the loaded results. Saved ${run.saved}/${run.maxFiles} models.`);
      return;
    }
    updateMessage("Waiting for more filtered results to load…");
    return;
  }
  run.lastPosition = next.position;
  run.nextPosition = null;
  run.nextEventType = null;
  run.nextEventAt = null;
  run.seen.push(String(next.id));
  run.busy = "loading";
  updateMessage(`Opening a random result: ${next.title || next.id}`);
  try {
    const tab = await browser.tabs.create({ url: next.url, active: false, openerTabId: run.listingTabId });
    run.detailTabId = tab.id;
    // Load the next batch while this model page is opening and its file is processed.
    requestListingScroll();
  } catch (error) {
    run.busy = false;
    updateMessage(`Could not open model ${next.id}: ${error.message}`);
    setTimeout(() => { if (run.active) processNext(); }, 1200);
  }
}

async function startRun(message) {
  clearTimeout(advanceTimer);
  advanceTimer = null;
  const stored = await browser.storage.local.get(["settings", "downloadedModels"]);
  settings = normalizedSettings(stored.settings || {});
  await browser.storage.local.set({ settings });
  downloadedModels = new Set(stored.downloadedModels || []);
  run = {
    active: true, tabId: message.tabId, listingTabId: message.tabId, maxFiles: settings.runTarget,
    saved: 0, seen: [], queue: [], busy: false, detailTabId: null, exhausted: false, emptyScrolls: 0,
    message: "Starting. Scrolling your filtered results…", positionCounter: 0,
    lastPosition: null, nextPosition: null, scrolling: false, nextEventAt: null, nextEventDuration: 0,
    startedAt: Date.now(), endedAt: null
  };
  updateMessage(run.message);
  tellListing("scan-listing");
  return { message: run.message };
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (message.type === "get-state") return Promise.resolve({
    message: run.message, active: run.active, saved: run.saved, maxFiles: run.maxFiles,
    startedAt: run.startedAt, endedAt: run.endedAt,
    nextEventAt: run.nextEventAt, nextEventType: run.nextEventType,
    cardsToSkip: run.nextPosition == null || run.lastPosition == null ? null : Math.max(0, run.nextPosition - run.lastPosition - 1)
  });
  if (message.type === "get-run") return Promise.resolve({
    active: run.active, tabId: run.tabId, listingTabId: run.listingTabId,
    seen: run.seen, saved: run.saved, maxFiles: run.maxFiles
  });
  if (message.type === "start") return startRun(message);
  if (message.type === "stop") {
    run.active = false;
    clearTimeout(advanceTimer);
    advanceTimer = null;
    run.queue = [];
    updateMessage(`Stopped after saving ${run.saved} file(s).`);
    closeDetailTab();
    return Promise.resolve({ message: run.message });
  }
  if (message.type === "listing-ready" && sender.tab?.id === run.listingTabId && run.active) {
    tellListing("scan-listing");
    return Promise.resolve({ ok: true });
  }
  if (message.type === "found-cards" && sender.tab?.id === run.listingTabId && run.active) {
    for (const card of message.cards || []) {
      const id = String(card?.id || "");
      const position = run.positionCounter++;
      if (id && !downloadedModels.has(id) && !run.seen.includes(id) && !run.queue.some((item) => String(item.id) === id)) {
        run.queue.push({ ...card, id, position });
      }
    }
    processNext();
    return Promise.resolve({ ok: true });
  }
  if (message.type === "detail-ready" && sender.tab?.id === run.detailTabId) {
    handleModel(message.modelId, sender.tab.id);
    return Promise.resolve({ ok: true });
  }
  if (message.type === "listing-exhausted" && sender.tab?.id === run.listingTabId && run.active) {
    run.exhausted = true;
    if (!run.queue.length && !run.busy) {
      run.active = false;
    updateMessage(`Finished scanning the loaded results. Saved ${run.saved}/${run.maxFiles} models.`);
    }
    return Promise.resolve({ ok: true });
  }
  if (message.type === "scroll-complete" && sender.tab?.id === run.listingTabId && run.active) {
    run.scrolling = false;
    run.emptyScrolls = message.newCount > 0 ? 0 : run.emptyScrolls + 1;
    if (run.emptyScrolls >= 12) {
      run.exhausted = true;
      if (!run.queue.length && !run.busy) {
        run.active = false;
        updateMessage(`Finished scanning the loaded results. Saved ${run.saved}/${run.maxFiles} models.`);
      }
    }
    if (run.active) processNext();
    return Promise.resolve({ ok: true });
  }
  if (message.type === "status" && sender.tab?.id === run.listingTabId) {
    updateMessage(message.message);
    return Promise.resolve({ ok: true });
  }
  return undefined;
});

browser.tabs.onRemoved.addListener((tabId) => {
  if (tabId === run.listingTabId && run.active) {
    run.active = false;
    updateMessage("Stopped because the results tab was closed.");
  }
});
