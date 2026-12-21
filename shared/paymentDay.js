// All approval dates are calendar days in India, regardless of the viewer's timezone.
export function indiaDay(time = Date.now()) {
  return new Date(time + 330 * 60_000).toISOString().slice(0, 10)
}

export function dayStart(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN
  const start = Date.parse(day + 'T00:00:00+05:30')
  return Number.isFinite(start) && indiaDay(start) === day ? start : NaN
}

export const dayMs = 86_400_000
