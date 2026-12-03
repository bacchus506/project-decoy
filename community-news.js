(() => {
  "use strict";
  const section = document.querySelector("#community-news");
  if (!section) return;
  const status = section.querySelector("[data-news-status]");
  const entries = section.querySelector("[data-news-entries]");
  const source = "https://account.swgprojectdecoy.com/decoy-info/v1/news.json";
  const categories = new Set(["general", "development", "patchNotes", "scheduledMaintenance", "emergency", "community"]);
  let lastFeed = null;
  let lastRefresh = 0;
  let cached = false;
  const utc = s => typeof s === "string" && /(?:Z|\+00:00)$/.test(s) && Number.isFinite(Date.parse(s));

  function safeLink(value) {
    if (typeof value !== "string" || value.length > 2048 || /[\s\\]/.test(value)) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          !url.hostname.includes(".") || /^\d|^\[/.test(url.hostname)) return null;
      return url;
    } catch { return null; }
  }

  function validFeed(feed) {
    const ids = new Set();
    return feed?.schemaVersion === 1 && utc(feed.generatedAt) && Array.isArray(feed.entries) && feed.entries.length <= 100 &&
      feed.entries.every(item => {
        if (!item || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(item.id) || ids.has(item.id)) return false;
        ids.add(item.id);
        return item.publicationStatus === "published" && typeof item.headline === "string" &&
          item.headline.length > 0 && item.headline.length <= 120 && typeof item.description === "string" &&
          item.description.length > 0 && item.description.length <= 360 && typeof item.pinned === "boolean" &&
          categories.has(item.category) && utc(item.publishedAt) && utc(item.modifiedAt) &&
          (item.expiresAt == null || utc(item.expiresAt)) && (item.content == null || typeof item.content === "string" &&
            item.content.length <= 6000) &&
          (item.articleUrl == null || safeLink(item.articleUrl)) && (item.externalUrl == null || safeLink(item.externalUrl));
      });
  }

  function render() {
    section.hidden = lastFeed === null;
    const now = Date.now();
    const items = lastFeed?.entries.filter(item => Date.parse(item.publishedAt) <= now &&
      (item.expiresAt == null || Date.parse(item.expiresAt) > now)).sort((a, b) =>
      Number(b.pinned) - Number(a.pinned) || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)) ?? [];
    entries.replaceChildren(...items.map(item => {
      const article = document.createElement("article");
      const heading = document.createElement("h3");
      const link = safeLink(item.articleUrl);
      const title = link ? document.createElement("a") : heading;
      title.textContent = (item.pinned ? "Pinned · " : "") + item.headline;
      if (link) { title.href = link.href; title.rel = "noopener noreferrer"; heading.append(title); }
      const time = document.createElement("time");
      time.dateTime = item.publishedAt;
      time.textContent = new Date(item.publishedAt).toLocaleDateString();
      const desc = document.createElement("p");
      desc.textContent = item.description;
      article.append(heading, time, desc);
      if (item.content) {
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "Read announcement";
        const body = document.createElement("p");
        body.textContent = item.content;
        details.append(summary, body);
        article.append(details);
      }
      if (safeLink(item.externalUrl)) {
        const related = document.createElement("a");
        related.href = safeLink(item.externalUrl).href;
        related.rel = "noopener noreferrer";
        related.textContent = "Related link";
        article.append(related);
      }
      return article;
    }));
    status.textContent = !lastFeed ? "News is unavailable." : cached ?
      "Cached news · Last checked " + new Date(lastRefresh).toLocaleString() :
      items.length === 0 ? "No current announcements." : "";
  }

  async function refresh() {
    try {
      const response = await fetch(source, { cache: "no-cache", credentials: "omit", redirect: "error",
        signal: AbortSignal.timeout(8000) });
      if (!response.ok || !response.headers.get("Content-Type")?.startsWith("application/json")) throw new Error();
      const input = response.body.getReader();
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let bytes = 0;
      let json = "";
      try {
        for (;;) {
          const item = await input.read();
          if (item.done) break;
          bytes += item.value.byteLength;
          if (bytes > 512 * 1024) throw new Error();
          json += decoder.decode(item.value, { stream: true });
        }
      } finally { await input.cancel(); }
      const feed = JSON.parse(json + decoder.decode());
      if (!validFeed(feed)) throw new Error();
      lastFeed = feed;
      lastRefresh = Date.now();
      cached = false;
    } catch { cached = true; }
    render();
  }

  void refresh();
  setInterval(refresh, 5 * 60 * 1000);
  setInterval(render, 15000);
})();
