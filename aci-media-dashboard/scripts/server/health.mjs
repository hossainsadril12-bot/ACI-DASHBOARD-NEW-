// The container's health check: Sign in answers, and the store can be read. The backup request carries a made-up session,
// so the app looks it up in the store (one small read) before it refuses; a store that is broken gives 500. Exits 0 or 1.
const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const headers = { cookie: "mm_admin=health-check" }; // SESSION_COOKIE in src/auth/session.ts
const ask = async (path, method, good) => {
  const res = await fetch(base + path, { method, headers, signal: AbortSignal.timeout(8000) });
  await res.arrayBuffer();
  if (!good.includes(res.status)) throw new Error(`${path} answered ${res.status}`);
};

Promise.all([ask("/sign-in", "GET", [200]), ask("/api/backup", "HEAD", [401, 403])]).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
