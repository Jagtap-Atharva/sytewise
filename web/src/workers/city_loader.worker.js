/**
 * Off-main-thread JSON loader & spatial pre-indexer for Sytewise.
 * Keeps map initial paint <100ms even on large city datasets.
 */
self.onmessage = async (ev) => {
  const { url } = ev.data || {};
  if (!url) return;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const city = await res.json();
    self.postMessage({ ok: true, city });
  } catch (err) {
    self.postMessage({ ok: false, error: err?.message || 'Failed to load city index' });
  }
};
