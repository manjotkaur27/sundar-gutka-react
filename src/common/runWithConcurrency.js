// Minimal promise pool: processes `items` with at most `limit` in flight, so a
// sweep over many banis never fans out dozens of requests at once on a low-end
// device.
const runWithConcurrency = async (items, limit, worker) => {
  const queue = [...items];
  const size = Math.max(1, Math.min(limit || 1, queue.length));
  const runners = Array.from({ length: size }, async () => {
    while (queue.length) {
      const item = queue.shift();
      // eslint-disable-next-line no-await-in-loop
      await worker(item);
    }
  });
  await Promise.all(runners);
};

export default runWithConcurrency;
