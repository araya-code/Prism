// Runs as a worker: Chromium slows page timers while the window is minimized, but not worker timers.
setInterval(() => postMessage(null), 1000)
