export const plans = Object.freeze({
  pro: { name: 'Pro', amount: 900, months: 2 },
  max: { name: 'Max', amount: 4900, months: 12 },
})
export const planFor = (id) => (typeof id === 'string' && Object.hasOwn(plans, id) ? plans[id] : null)

// A pending review can unlock features, but never creates a paid subscription.
export function provisionalPlan(review) {
  return review?.status === 'pending' && review.instantAccess === true && planFor(review.plan)
    ? review.plan : null
}
