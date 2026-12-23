// A mistake in a live copy ends it, with the reason for its page. Without this Electron would put a dialog over everything.
process.on('uncaughtException', (e) => { console.error(e?.stack ?? e); process.exit(1); });
