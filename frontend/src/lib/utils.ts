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

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-SG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}
