// Local stand-in for the Worker's per-minute Cron Trigger. `wrangler dev --test-scheduled` never fires
// crons on its own, so without this the local snapshot freezes and the app shows "data is old".
// Usage: npm run dev:cron   (needs `npm run dev:edge` running)
const url = process.env.EDGE_URL ?? 'http://127.0.0.1:8787';

async function tick() {
  const at = new Date().toLocaleTimeString();
  try {
    const r = await fetch(`${url}/__scheduled?cron=*+*+*+*+*`);
    console.log(`${at} cron ${r.status}`);
  } catch (e) {
    console.log(`${at} cron failed: ${e.message} (is \`npm run dev:edge\` running?)`);
  }
}

await tick();
// Align to the top of each minute, like Cloudflare does.
setTimeout(() => { tick(); setInterval(tick, 60_000); }, 60_000 - (Date.now() % 60_000));
