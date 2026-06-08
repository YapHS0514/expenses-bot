export function formatAmount(amount: number | string, currency: string): string {
  const n = Number(amount)
  if (currency === 'SGD') return `$${n.toFixed(2)}`
  return `RM ${n.toFixed(2)}`
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-SG', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  })
}
