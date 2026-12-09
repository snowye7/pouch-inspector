export function shortAddress(address: string, start = 8, end = 6) {
  return `${address.slice(0, start)}…${address.slice(-end)}`;
}
