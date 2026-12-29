# Parameter guide

How to estimate every parameter of the book-only trading strategy, version 1.

Model: [Optimal Trading of Microstructure Mean Reversion](https://arxiv.org/abs/2608.00885) ("the paper"). Items marked (ours) are our own choices or derivations, not the paper's.

Status: tested on simulated order books only. No real market has clearly passed the test in step 4.

## Model

- `M` is the mid, (best bid + best ask) / 2. Observed.
- `X` is the efficient price, a driftless random walk with volatility `sigma_X`. Hidden.
- `G = M - X` is the gap. Hidden. It closes at speed `alpha`: `E[G(t+u)] = G(t) * exp(-alpha * u)`.
- The strategy sells when the estimated gap is high and buys when it is low.

## Parameters

| Name | Meaning | Source |
|---|---|---|
| `A[j]` | activity in hour of day `j`, average 1 | estimated, step 1 (ours) |
| `sigma_M` | volatility of the mid, counting every move | estimated, step 2 |
| `alpha` | speed at which the gap closes; `1/alpha` is the reversion time | estimated, step 3 |
| `K` | gain, the permanent share of a surprise move; `K = sigma_X / sigma_M` | estimated, step 3 |
| `sigma_X` | volatility of the efficient price | calculated, step 5 |
| `s` | standard deviation of the estimated gap | calculated, step 5 |
| `theta` | band, the gap at which to trade | calculated, step 6 |
| `S`, `p`, `f` | spread, price, taker fee rate | read from the market |
| `phi` | trading cost per share | calculated, step 6 |
| `h` | step length, 1/20 of the average wait between mid moves | chosen (ours) |
| `T` | history length, at least 1,000 mid moves | chosen (ours) |
| `G_max` | cutoff for extreme gaps, `4 * s` | chosen (ours) |

Units: prices in dollars, time in average hours on the activity clock from step 1. So `alpha` is per hour and `sigma_M`, `sigma_X` are dollars per square root of an hour.

## Data

Input: the time, best bid and best ask at every change of either. Trades are not used.

1. Check that the spread is one tick about 99% of the time. If it is often two ticks, use [two-tick-spreads.md](two-tick-spreads.md) instead.
2. Remove quotes that flicker on a fixed schedule. They look like reversion but cannot be traded.
3. Cut the history at recording breaks and at single moves of three ticks or more (news). No step, change or sum may span a cut.

## Steps

### 1. Activity clock

```
n[j] = average number of mid moves in hour of day j, j = 0..23
m[j] = (n[j-1] + n[j] + n[j+1]) / 3        hours wrap around midnight
A[j] = m[j] / mean(m)
tau(t) = integral of A from 0 to t
```

Use `tau` as time in every later step. For a game, use hours to the start instead of hour of day.

### 2. Volatility of the mid

```
sigma_M^2 = sum over all mid moves of (change in M)^2 / T        T measured in tau
```

### 3. Speed and gain

Sample `M` every `h` units of `tau`. The model implies that the changes follow an ARMA(1,1) (ours):

```
r[i] = M[i] - M[i-1]
a = exp(-alpha * h)
b = 1 - K * (1 - a)
e[i] = r[i] - a * r[i-1] + b * e[i-1]        r[0] = e[0] = 0, reset at every cut
choose alpha, K to minimise SSE = sum of e[i]^2
```

- Search over `(log(alpha), K)`: coarse grid, then a local optimiser from the best three points. There can be several local minima.
- Bounds: `1/alpha` from 0.1 average waits between moves to `T/20`; `K` from 0 to 2.
- Keep `h` short. `K` equals `sigma_X / sigma_M` only for short steps.
- Refit with `5 * h`. If `alpha` leaves its range from step 8, the model is wrong for this market.

### 4. Test for a gap

```
LR = (n / 2) * ln(sum of r[i]^2 / SSE)        n = number of steps
continue only if LR > 3.6 and K < 1
```

If it fails, do not trade. Without a gap, `alpha` is not identified and the fit invents one. `K > 1` means the mid lags, which version 1 does not trade.

Pass rate in simulation with 1,000 moves: 3% with no gap, 35% at `K = 0.91`, 91% at `K = 0.83`, 100% at `K <= 0.71`.

### 5. Filter

```
sigma_X = K * sigma_M
s = (1 - K) * sigma_M / sqrt(2 * alpha)
```

`M_bar` is an exponential moving average of the mid. At each mid move, in this order:

```
u = time in tau since the previous move
M_bar = M_old + (M_bar - M_old) * exp(-alpha * K * u)        M_old is the mid before the move
G_hat = (1 - K) * (M_new - M_bar)
X_hat = M_new - G_hat
```

Between moves, apply the same decay to get the current `G_hat`. Start with `M_bar = M` and wait `3 / (alpha * K)` before trading.

### 6. Cost and band

```
phi = S / 2 + f * p * (1 - p)
theta = (phi + sqrt(phi^2 + 4 * s^2)) / 2
```

Read `f` from the market itself, since rates differ by category and change ([Polymarket fees](https://docs.polymarket.com/trading/fees)). Recompute when `S` or `p` changes. `s` and `theta` do not depend on the time of day.

Expected profit per share per hour, order of magnitude only:

```
R = alpha * s * sqrt(2 / pi) * exp(-theta^2 / (2 * s^2))
```

### 7. Trading rule

```
G_max = 4 * s
if theta <= G_hat <= G_max: sell
if -G_max <= G_hat <= -theta: buy
otherwise: no new trade
```

If `theta > G_max`, the market is too expensive to trade. What to do with an open position beyond `G_max` is undecided.

### 8. Ranges and refitting (ours)

1. Split the history into 20 equal blocks of `tau`.
2. Draw 20 blocks with replacement. The weight of a block is how often it was drawn.
3. Refit with each block's squared `e` and squared mid moves multiplied by its weight. Run the recursion for `e` through the full history in its original order.
4. Repeat 200 times. The 10th to 90th percentile is the range. In simulation it held the true value 69% to 84% of the time.

Refit daily on the latest 1,000 moves or more. If an estimate leaves its last range, drop older data. This refit rule is untested.

## Checks

1. Variance curve. The left side, measured from data, should match the fitted right side at every horizon `u`:

```
E[(M(tau+u) - M(tau))^2] = sigma_X^2 * u + (sigma_M^2 - sigma_X^2) * (1 - exp(-alpha * u)) / alpha
```

2. New data. On data not used in the fit, regress `M(tau+u) - M(tau)` on `G_hat(tau)`. The slope should be `-(1 - exp(-alpha * u))`, about -0.95 at `u = 3 / alpha`.

## Common mistakes

- Using clock time instead of `tau`. With a tenfold daily pattern, `alpha` came out 30% to 60% too high and `s` 20% to 30% too small.
- Using long steps `h`, which makes `K` too high.
- Trusting `R`. Small errors in `K` barely move `theta` but can change `R` threefold.

## Not in version 1

The exact filter uses six more parameters, the base rates and slopes of the three kinds of mid move in the paper's (2.5). It is worth fitting only if the gap exceeds about 1.5 ticks. For a spread that is often two ticks, use [two-tick-spreads.md](two-tick-spreads.md).
