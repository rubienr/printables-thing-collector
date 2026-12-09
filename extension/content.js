const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reportedIds = new Set();

function modelIdFromUrl(value) {
  try { return new URL(value, location.href).pathname.match(/^\/model\/(\d+)/)?.[1] || null; }
  catch { return null; }
}

function collectNewCards() {
  const cards = new Map();
  for (const link of document.querySelectorAll('a[href*="/model/"]')) {
    const id = modelIdFromUrl(link.href);
    if (!id || reportedIds.has(id) || !link.querySelector("img")) continue;
    const rect = link.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    cards.set(id, {
      id,
      url: `https://www.printables.com/model/${id}`,
      title: (link.innerText || link.getAttribute("aria-label") || "").trim().slice(0, 200)
    });
  }
  for (const id of cards.keys()) reportedIds.add(id);
  return [...cards.values()];
}

async function reportCards() {
  const cards = collectNewCards();
  if (cards.length) await browser.runtime.sendMessage({ type: "found-cards", cards });
  return cards.length;
}

const currentId = modelIdFromUrl(location.href);
if (currentId) {
  browser.runtime.sendMessage({ type: "detail-ready", modelId: currentId }).catch(() => {});
} else {
  browser.runtime.onMessage.addListener(async (message) => {
    if (message.type === "scan-listing") {
      await reportCards();
      return { ok: true };
    }
    if (message.type === "scroll-listing") {
      // Background requests one scroll after each model detail tab opens.
      window.scrollBy(0, Math.max(Math.floor(window.innerHeight * 0.8), 500));
      await pause(900); // allow Printables' lazy-loaded results to render
      const newCount = await reportCards();
      await browser.runtime.sendMessage({ type: "scroll-complete", newCount });
      return { ok: true, newCount };
    }
    return undefined;
  });
  browser.runtime.sendMessage({ type: "listing-ready" }).catch(() => {});
}
