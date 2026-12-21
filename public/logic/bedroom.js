// Slots run from 07:00 MYT the previous day to 06:55 on the wake date.
const interval = 300000;
export const bands = ["Under 50%", "50 to <60%", "60 to <70%", "70% or more"];
export function roomDay({ date, samples }, now = Date.now()) {
  const end = Date.parse(date + "T07:00:00+08:00");
  if (!Number.isFinite(end)) return null;
  const points = [];
  let latest = null;
  for (let i = 0; i < 288; i++) {
    const pair = samples?.["s" + i], at = end - (287 - i) * interval;
    if (!Array.isArray(pair) || at > now) continue;
    const [rh, c] = pair;
    if (!Number.isFinite(rh) || !Number.isFinite(c) || rh < 0 || rh > 100 || c < -40 || c > 125) continue;
    latest = { at, rh, c, i };
    if (i >= 180) points.push(latest);
  }
  const stats = key => {
    const values = points.map(p => p[key]);
    return values.length ? { min: Math.min(...values), max: Math.max(...values),
      avg: values.reduce((sum, v) => sum + v, 0) / values.length } : null;
  };
  return { date, latest, points, rh: stats("rh"), c: stats("c"), complete: end <= now && points.length >= 87 };
}

export function compareNights(days, ratings, person) {
  const groups = bands.map(() => []);
  const scores = new Map(ratings.filter(h => h.person === person && Number.isInteger(h.sleepQuality)
    && h.sleepQuality >= 1 && h.sleepQuality <= 5).map(h => [h.date, h.sleepQuality]));
  let count = 0;
  for (const night of days) {
    if (!night.complete || !scores.has(night.date)) continue;
    const rh = night.rh.avg;
    groups[rh < 50 ? 0 : rh < 60 ? 1 : rh < 70 ? 2 : 3].push(scores.get(night.date));
    count++;
  }
  return { count, groups: groups.map(g => ({ n: g.length,
    mean: count >= 30 && g.length ? g.reduce((a, b) => a + b, 0) / g.length : null })) };
}
