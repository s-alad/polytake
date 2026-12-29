export type Quote = { hour: number; bid: number; ask: number }
export type Market = { tick: number; fee: (price: number) => number }
export type Move = { hour: number; mid: number; change: number; kind: number }
export type Trade = { hour: number; lots: number; price: number; mid: number; gap: number }
export type Learned = { fade: number; weights: number[]; size: number; score: number }

export const settings = {
  ahead: 5,
  fades: [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2],
  news: 3,
  least: 100,
  score: 4,
}

const middle = ({ bid, ask }: Quote) => (bid + ask) / 2
const ticksWide = ({ bid, ask }: Quote, { tick }: Market) => Math.round((ask - bid) / tick)
const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i]!, 0)

export const band = (cost: number, size: number) => (cost + Math.sqrt(cost ** 2 + 4 * size ** 2)) / 2

export function toMoves(quotes: Quote[], market: Market): Move[] {
  return quotes.slice(1).flatMap((quote, i) => {
    const before = quotes[i]!
    const mid = middle(quote)
    const change = mid - middle(before)
    if (Math.abs(change) < market.tick / 4) return []
    const isNews = Math.abs(change) > (settings.news - 0.1) * market.tick
    const kind = ticksWide(before, market) > 1 ? 2 : ticksWide(quote, market) > 1 ? 1 : 0
    return [{ hour: quote.hour, mid, change: isNews ? 0 : change, kind }]
  })
}

const push = (sums: number[], fade: number, hours: number, change = 0, kind = 0) =>
  sums.map((sum, i) => sum * Math.exp(-fade * hours) + (i === kind ? change : 0))

export function learn(moves: Move[]): Learned | undefined {
  const first = moves[0]
  const last = moves.at(-1)
  if (!first || !last || moves.length < settings.least) return
  const hours = last.hour - first.hour
  const ahead = (settings.ahead * hours) / moves.length
  let next = 0
  const later = moves.map(({ hour, mid }) => {
    while (moves[next + 1] && moves[next + 1]!.hour <= hour + ahead) next++
    return hour + ahead > last.hour ? undefined : moves[next]!.mid - mid
  })

  const tries = settings.fades.map((times) => {
    const fade = times / ahead
    let sums = [0, 0, 0]
    const table = moves.map((move, i) => {
      sums = push(sums, fade, move.hour - (moves[i - 1] ?? move).hour, move.change, move.kind)
      return { sums, later: later[i], hours: (moves[i + 1] ?? move).hour - move.hour }
    })
    const known = table.flatMap(({ sums, later }) => (later === undefined ? [] : [{ sums, later }]))
    const slopes = solve(
      sums.map((_, a) => sums.map((_, b) => known.reduce((sum, row) => sum + row.sums[a]! * row.sums[b]!, 0))),
      sums.map((_, a) => known.reduce((sum, row) => sum + row.sums[a]! * row.later, 0)),
    ).map((slope) => Math.min(0, slope))
    const total = known.reduce((sum, row) => sum + row.later ** 2, 0)
    const missed = known.reduce((sum, row) => sum + (row.later - dot(slopes, row.sums)) ** 2, 0)
    const weights = slopes.map((slope) => -slope / (1 - Math.exp(-1)))
    const squares = table.reduce(
      (sum, row) => sum + (dot(weights, row.sums) ** 2 * (1 - Math.exp(-2 * fade * row.hours))) / (2 * fade),
      0,
    )
    const score = (known.length / settings.ahead / 2) * Math.log(total / missed)
    return { fade, weights, size: Math.sqrt(squares / hours), score }
  })
  return tries.reduce((a, b) => (b.score > a.score ? b : a))
}

export const costOf = (quote: Quote, market: Market) => (quote.ask - quote.bid) / 2 + market.fee(middle(quote))

export function trade(quotes: Quote[], market: Market, learnedAt: (hour: number) => Learned | undefined, late = 0) {
  const moves = new Map(toMoves(quotes, market).map((move) => [move.hour, move]))
  const trades: Trade[] = []
  let sums = [0, 0, 0]
  let lots = 0
  quotes.forEach((quote, i) => {
    const learned = learnedAt(quote.hour)
    if (!learned) return
    const move = moves.get(quote.hour)
    sums = push(sums, learned.fade, quote.hour - (quotes[i - 1] ?? quote).hour, move?.change, move?.kind)
    const gap = dot(learned.weights, sums)
    const target = -Math.sign(gap)
    const fill = quotes[i + late]
    if (learned.score < settings.score || ticksWide(quote, market) > 1 || target === lots || !fill) return
    if (Math.abs(gap) < band(costOf(quote, market), learned.size)) return
    const price = middle(fill) + target * costOf(fill, market)
    trades.push({ hour: fill.hour, lots: target - lots, price, mid: middle(quote), gap })
    lots = target
  })
  const last = quotes.at(-1)
  const cash = -trades.reduce((sum, { lots, price }) => sum + lots * price, 0)
  return { trades, profit: cash + (last ? lots * middle(last) - Math.abs(lots) * costOf(last, market) : 0) }
}

function solve(table: number[][], right: number[]) {
  const size = ([a, b, c]: number[][]) =>
    a![0]! * (b![1]! * c![2]! - b![2]! * c![1]!) -
    a![1]! * (b![0]! * c![2]! - b![2]! * c![0]!) +
    a![2]! * (b![0]! * c![1]! - b![1]! * c![0]!)
  const steady = table.map((row, i) => row.map((value, j) => (i === j ? value + 1e-9 : value)))
  return right.map((_, column) => size(steady.map((row, i) => row.with(column, right[i]!))) / size(steady))
}
