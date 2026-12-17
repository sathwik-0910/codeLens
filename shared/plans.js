export const plans = Object.freeze({
  pro: { name: 'Pro', amount: 900, months: 2 },
  max: { name: 'Max', amount: 4900, months: 10 },
})
export const planFor = (id) => (typeof id === 'string' && Object.hasOwn(plans, id) ? plans[id] : null)
