// m:ss, and h:mm:ss from an hour up, so a long recording reads 1:32:10 rather
// than 92:10. Anything that is not a finite, non-negative number reads 0:00.
const formatClock = (seconds) => {
  const n = Number(seconds);
  const safe = Number.isFinite(n) && n > 0 ? n : 0;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60)
    .toString()
    .padStart(2, "0");
  return hours > 0 ? `${hours}:${mins.toString().padStart(2, "0")}:${secs}` : `${mins}:${secs}`;
};

export default formatClock;
