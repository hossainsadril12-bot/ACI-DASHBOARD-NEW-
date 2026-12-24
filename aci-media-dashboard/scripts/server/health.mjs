// The container's health check: Sign in answers, and the store opens (a signed-out request for a backup is refused only
// after the store has been read; a store that cannot open gives 500). Exits 0 or 1.
const base = `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const ask = async (path, method, good) => {
  const res = await fetch(base + path, { method, signal: AbortSignal.timeout(8000) });
  await res.arrayBuffer();
  if (!good.includes(res.status)) throw new Error(`${path} answered ${res.status}`);
};

Promise.all([ask("/sign-in", "GET", [200]), ask("/api/backup", "HEAD", [401, 403])]).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
