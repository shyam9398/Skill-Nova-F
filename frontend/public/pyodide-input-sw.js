// Service Worker for SkillNova Python Code Lab Interactive stdin
// Intercepts synchronous XHR requests from pyodide-worker.js to /__pyodide_input__
// and holds them open until the main UI thread submits the user's input.

const pendingInputs = new Map();
const earlyResponses = new Map();
const stdinChannel = typeof BroadcastChannel !== 'undefined'
  ? new BroadcastChannel('skillnova-pyodide-stdin')
  : null;

function buildInputResponse(data) {
  if (data && data.type === 'INPUT_CANCEL') {
    return new Response(JSON.stringify({ ok: false, value: '' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response(JSON.stringify({ ok: true, value: String(data?.value ?? '') }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function resolvePendingInput(data) {
  if (!data || !data.requestId) return;
  const entry = pendingInputs.get(data.requestId);
  if (!entry) {
    // Store early response in case INPUT_SUBMIT arrives before the SW fetch event
    const cleanupTimer = setTimeout(() => earlyResponses.delete(data.requestId), 30000);
    earlyResponses.set(data.requestId, { data, cleanupTimer });
    return;
  }
  clearTimeout(entry.timer);
  pendingInputs.delete(data.requestId);
  entry.resolve(buildInputResponse(data));
}

if (stdinChannel) {
  stdinChannel.onmessage = (event) => {
    resolvePendingInput(event.data);
  };
}

self.addEventListener('message', (event) => {
  resolvePendingInput(event.data);
});

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname !== '/__pyodide_input__') {
    return;
  }

  const requestId = url.searchParams.get('id') || `req-${Date.now()}`;
  const early = earlyResponses.get(requestId);
  if (early) {
    clearTimeout(early.cleanupTimer);
    earlyResponses.delete(requestId);
    event.respondWith(Promise.resolve(buildInputResponse(early.data)));
    return;
  }

  event.respondWith(
    new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingInputs.delete(requestId);
        resolve(
          new Response(JSON.stringify({ ok: false, value: '' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }, 120000);

      pendingInputs.set(requestId, { resolve, timer });
    }),
  );
});
