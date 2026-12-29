# Two-tick spreads

The complete method for a market whose spread is one tick part of the time and two ticks the rest, from raw quotes to the trade decision.

It extends [parameter-guide.md](parameter-guide.md), which assumes a one-tick spread about 99% of the time. Everything needed is repeated here. For these markets this file replaces the guide's data check 1, its cost in step 6 and its trading rule in step 7. Steps 1 to 5 and 8 are the same.

Model: [Optimal Trading of Microstructure Mean Reversion](https://arxiv.org/abs/2608.00885) ("the paper"). Items marked (ours) are our own choices or derivations, not the paper's.

Status: tested on simulated order books only. No profit has been shown in a real market.

## The answer

1. The paper's condition (2.8) requires the gap to close at the same speed at both spreads. Drop it. Let `alpha` be the time-weighted average of the two speeds, the paper's own (2.10). The fit in step 4 already returns this number, so no formula changes.
2. Trade only while the spread is one tick. Hold the position while it is two ticks.

No new parameter has to be estimated. In simulation this earns 17% to 61% more than trading at both spreads, and 64% to 86% of what the exact filter earns under the same trading rule.

Optional upgrade once there are about 4,000 mid moves: weight each move by its type (see "Upgrade: three weights"). It earns 89% to 96% of the exact filter in the tests below.

## Model

- `d` is the tick. `S` is the spread, `d` or `2d`. Three ticks or more must be negligible.
- `M` is the mid, (best bid + best ask) / 2. Observed.
- `X` is the efficient price, a driftless Brownian motion with volatility `sigma_X`. Hidden.
- `G = M - X` is the gap. Hidden.

The mid moves in six ways. With `neg = max(-G, 0)` and `pos = max(G, 0)`, the rates are the paper's (2.5):

| Move | Possible when | Change in `M` | Rate up | Rate down | Spread after |
|---|---|---|---|---|---|
| slide | `S = d` | `d` | `mu_s + (2 a_s / d) neg` | `mu_s + (2 a_s / d) pos` | `d` |
| open | `S = d` | `d/2` | `mu_o + (2 a_o / d) neg` | `mu_o + (2 a_o / d) pos` | `2d` |
| close | `S = 2d` | `d/2` | `mu_c + (2 a_c / d) neg` | `mu_c + (2 a_c / d) pos` | `d` |

The mid sits on half ticks at a one-tick spread and on whole ticks at a two-tick spread, so the spread can be read from the mid alone.

## What replaces the balance condition

The drift of the mid at each spread is the paper's (2.11):

```
S = d:   E[dM] = -alpha_1 * G * dt        alpha_1 = 2 a_s + a_o
S = 2d:  E[dM] = -alpha_2 * G * dt        alpha_2 = a_c
```

The paper imposes `alpha_1 = alpha_2`. Instead define, with `q` the share of time at two ticks:

```
alpha = (1 - q) * alpha_1 + q * alpha_2
```

Still exact for any `q` and any two positive speeds (ours):

- The efficient price is the long-run forecast of the mid. Proof: `L(G^2) = -2 alpha_S G^2 + sigma_X^2 + sum of (squared move * rate) <= -2 min(alpha_1, alpha_2) G^2 + c0 + c1 |G|`, so the gap forgets its start. The law is unchanged under `G -> -G`, so its stationary mean is 0. Hence `E[M(t+u)] = X(t) + E[G(t+u)] -> X(t)`.
- The variance of the gap is `(sigma_X^2 + sigma_M^2) / (2 alpha_v)`, where `alpha_v = (1 - w) alpha_1 + w alpha_2` and `w` is the share of `G^2` accumulated at two ticks, `E[G^2; S = 2d] / E[G^2]`.
- `sigma_M^2` and `sigma_X^2` are still the short-run and long-run variance rates of the mid.

Now approximate: the gap closes at one exponential speed `alpha`. The average is justified by the spread flipping fast compared with the reversion, not by `q` being small. Measure this with

```
flips = (opens per unit of time) / (q * (1 - q))        compare with alpha
```

How well one speed holds in simulation. The variance curve is the one in "Checks", evaluated with the true average:

| Scenario | `flips / alpha` | True average speed | Speed fitted in step 4 | Largest error of the variance curve |
|---|---|---|---|---|
| fast, equal speeds | 20 | 1.00 | 0.99 | 1% |
| fast, two ticks 3x faster | 13 | 2.01 | 1.92 | 2% |
| slow, equal speeds | 4 | 1.00 | 1.01 | 1% |
| slow, two ticks 3x faster | 4 | 1.99 | 1.78 | 5% |
| slow, two ticks 3x slower | 4 | 0.73 | 0.74 | 3% |
| very slow, two ticks 3x slower | 1.4 | 0.72 | 0.81 | 4% |

A very fast one-tick speed with rare flips does break it. With `alpha_2 / alpha_1 = 0.1` and `flips / alpha = 0.6`, the formula put the variance of the gap 20% too low.

## Parameters

| Name | Meaning | Source |
|---|---|---|
| `A[j]` | activity in hour of day `j`, average 1 | estimated, step 1 (ours) |
| `q` | share of time at a two-tick spread | counted, step 2. Used in checks only |
| `sigma_M` | volatility of the mid, counting every move | estimated, step 3 |
| `alpha` | average speed at which the gap closes | estimated, step 4 |
| `K` | gain, `sigma_X / sigma_M` | estimated, step 4 |
| `sigma_X` | volatility of the efficient price | calculated, step 6 |
| `s` | standard deviation of the estimated gap | calculated, step 6 |
| `phi` | trading cost per share at a one-tick spread | calculated, step 7 |
| `theta` | band, the gap at which to trade | calculated, step 7 |
| `d`, `S`, `P`, `f` | tick, spread, price, taker fee rate | read from the market |
| `h` | step length, 1/20 of the average wait between mid moves | chosen (ours) |
| `T` | history length, at least 1,000 mid moves | chosen (ours) |
| `G_max` | cutoff for extreme gaps, `4 * s` | chosen (ours) |

`P` is the price (`p` in the parameter guide). Units: prices in dollars, time in average hours on the activity clock.

## Data

Input: time, best bid and best ask at every change of either. Trades are not used.

1. Merge changes that carry the same exchange timestamp into one move. Otherwise a slide is recorded as an open and a close, which halves its squared size in `sigma_M` (ours).
2. Check that spreads of three ticks or more are negligible, about 1% of the time or less (ours). Otherwise the model does not fit.
3. Remove quotes that flicker on a fixed schedule, and long runs of one quote blinking back and forth. They look like reversion but cannot be traded.
4. Cut the history at recording breaks and at single moves of three ticks or more (news). No step, change or sum may span a cut.

If only the mid is available, a mid on a half tick means a one-tick spread and a mid on a whole tick means two ticks.

## Steps

### 1. Activity clock

```
n[j] = average number of mid moves in hour of day j, j = 0..23
m[j] = (n[j-1] + n[j] + n[j+1]) / 3        hours wrap around midnight
A[j] = m[j] / mean(m)
tau(t) = integral of A from 0 to t
```

Use `tau` as time in every later step. For a game, use hours to the start instead of hour of day.

### 2. Spread counts

```
q = time at S = 2d / total time
flips = opens / (T * q * (1 - q))
worse = share of two-tick spells after which the touch is worse, see "Checks"
```

### 3. Volatility of the mid

```
sigma_M^2 = sum over all mid moves of (change in M)^2 / T
```

All moves count, half ticks from opens and closes included.

### 4. Average speed and gain

Sample `M` every `h` units of `tau`. The changes follow an ARMA(1,1) (ours):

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
- The spread is not an input. The fitted `alpha` is the average defined above.

### 5. Test for a gap

```
LR = (n / 2) * ln(sum of r[i]^2 / SSE)        n = number of steps
continue only if LR > 3.6 and K < 1
```

If it fails, do not trade. Passing is not enough to make money: with `K` around 0.75, almost no method earned anything in simulation (see "Evidence").

### 6. Filter

```
sigma_X = K * sigma_M
s = (1 - K) * sigma_M / sqrt(2 * alpha)
```

`M_bar` is an exponential moving average of the mid. At each mid move, at either spread, in this order:

```
u = time in tau since the previous move
M_bar = M_old + (M_bar - M_old) * exp(-alpha * K * u)        M_old is the mid before the move
G_hat = (1 - K) * (M_new - M_bar)
X_hat = M_new - G_hat
```

Between moves, apply the same decay. `G_hat` then only shrinks, so a new signal can appear only at a move. Start with `M_bar = M` and wait `3 / (alpha * K)` before trading. Restart the same way after a feed outage.

Keep running the filter while the spread is two ticks. Only trading stops.

### 7. Cost and band

Every fill happens at a one-tick spread, so the half-spread is always `d / 2`:

```
phi = d / 2 + f * P * (1 - P)
theta = (phi + sqrt(phi^2 + 4 * s^2)) / 2
```

Read `f` from the market itself ([Polymarket fees](https://docs.polymarket.com/trading/fees)). Recompute when `P` changes. Do not average the half-spread over the two spreads.

Expected profit per share per hour, order of magnitude only (ours). The upper limit applies when the spread flips fast, the lower when it flips slowly:

```
R = alpha * s * sqrt(2 / pi) * exp(-theta^2 / (2 * s^2))
(1 - q) * R <= profit <= R
```

### 8. Trading rule

The position is +1 lot or -1 lot after the first trade. A short position in Yes is a long position in No.

```
on every quote update (bid, ask) at time tau:
    M_new = (bid + ask) / 2
    if M_new != M: update M_bar, M and G_hat as in step 6
    if S != d: stop here, keep the position
    if theta <= G_hat <= G_max: target = -1
    else if -G_max <= G_hat <= -theta: target = +1
    else: target = position
    trade (target - position), selling at the bid or buying at the ask
```

Evaluate at the update that closes the spread back to one tick. In simulation 8% to 75% of the fills happened at that moment.

If `theta > G_max`, the market is too expensive to trade. What to do with an open position beyond `G_max` is undecided.

### 9. Ranges and refitting (ours)

1. Split the history into 20 equal blocks of `tau`.
2. Draw 20 blocks with replacement. The weight of a block is how often it was drawn.
3. Refit with each block's squared `e` and squared mid moves multiplied by its weight. Run the recursion for `e` through the full history in its original order.
4. Repeat 200 times. The 10th to 90th percentile is the range.

Refit daily on the latest 1,000 moves or more. If an estimate leaves its last range, drop older data. This refit rule is untested.

## Why waiting for one tick is free

In the model a two-tick book can only close. With the mid at `M`, the bid is `M - d`. After the close it is

```
up:    (M + d/2) - d/2 = M            one tick better for a seller
down:  (M - d/2) - d/2 = M - d        the same
```

A seller who waits never gets a worse price. Buyers are the mirror image. This holds for every filter and any speeds, and does not use (2.8). So for every rule that trades at two ticks there is one at least as good that does not (ours). The paper's separate wider band at two ticks (its Figure 5) is therefore not needed.

It fails if the whole book shifts while the spread is two ticks, which the paper leaves out.

## Checks

1. Waiting. For each two-tick spell, compare the first two-tick quote with the first one-tick quote after it. `worse` is the share of cases, counting the bid for sellers and the ask for buyers, where the price got worse. In simulation a second band at two ticks added nothing up to about 7%, and between 0% and 6% of profit at 8% to 12%.
2. Variance curve. The left side, from data, should match the fitted right side at every horizon `u`:

```
E[(M(tau+u) - M(tau))^2] = sigma_X^2 * u + (sigma_M^2 - sigma_X^2) * (1 - exp(-alpha * u)) / alpha
```

   This does not reveal unequal speeds. One fitted speed usually matches the curve within a few percent.
3. Step length. Refit step 4 with `5 * h`. If `alpha` leaves its range, one speed is wrong for this market.
4. New data. On data not used in the fit, regress `M(tau+u) - M(tau)` on `G_hat(tau)`. The slope should be about `-(1 - exp(-alpha * u))`, or -0.95 at `u = 3 / alpha`.

## Upgrade: three weights

The filter above counts a move by its size. Slides, opens and closes say different amounts about the gap, so give each its own weight (ours). Four numbers to estimate instead of three. The two separate speeds are not needed.

```
types: slide (full tick, spread stays one tick), open (one to two ticks), close (two to one tick)

at each mid move of type m, u after the previous move:
    Y[j] = Y[j] * exp(-k * u) for all three types j
    Y[m] = Y[m] + 1 if up, - 1 if down

G_hat = w[slide] * Y[slide] + w[open] * Y[open] + w[close] * Y[close]
```

Estimation, using `alpha` from step 4:

```
H = 1 / alpha
for each k in alpha * [0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.3, 1.6, 2]:
    over all mid moves i whose window of length H crosses no cut:
        y[i] = M(tau_i + H) - M(tau_i)
        x[i] = (Y[slide], Y[open], Y[close]) just after move i
    regress y on x without intercept, coefficients c
keep the k with the highest R^2
w = -c / (1 - exp(-alpha * H))        puts G_hat in price units
```

Band, with the time average of the squared estimate in place of `s^2`:

```
s_w^2 = (1 / T) * sum over moves of G_hat^2 * (1 - exp(-2 * k * u_next)) / (2 * k)        u_next = time to the next move
theta = (phi + sqrt(phi^2 + 4 * s_w^2)) / 2
```

Then use step 8 unchanged, still only at a one-tick spread, with `G_max = 4 * s_w` (untested for this filter).

- Fit it on part of the history and compare with the simple filter on the rest. Keep it only if it wins there.
- With 4,000 moves it beat the simple filter in all six scenarios. With 1,000 it lost 10% in scenario A and did as well or better in the other five.
- In the scenarios, closes got 0.4 to 0.7 of the weight of opens, except 1.7 in one of the two where two ticks reverts slower. Slides got 1.6 to 3.3 times the weight of opens.
- A recorded move that is not one of the three types, such as a full-tick shift at two ticks, can be split into half-tick moves in the same direction (untested).

Why the weights differ. For one average speed and the best linear filter,

```
c_m = 2 a_m / d,  r_m = 2 mu_m + c_m * E|G|,  q_m = share of time at the spread where m is possible
w_m = size_m - P * c_m / r_m,  P = sigma_X / sqrt(sum of q_m c_m^2 / r_m),  k = sigma_X * sqrt(sum of q_m c_m^2 / r_m)
```

A move that responds strongly to the gap and rarely happens by chance shifts the efficient price more, so it leaves less gap.

## Evidence

Everything here is simulated from the paper's model, with immediate fills at the quotes and no fee.

Simulator: units are `d = 1` and time `1 / alpha_1`. Between moves `G` diffuses with volatility `sigma_X`. Moves are drawn by thinning with a bound at `|G| = 12`. Each path lasts 20,000 units. Parameters and bands were fitted on seeds 1 and 2 and scored on seeds 11 to 15.

| Scenario | `mu_s, mu_o, mu_c` | `a_s, a_o, a_c` | `sigma_X` | `q` | `K` |
|---|---|---|---|---|---|
| A fast, equal | 0.5, 4.6, 4.0 | 0.25, 0.5, 1 | 0.7 | 0.51 | 0.38 |
| B fast, two ticks 3x faster | 0.5, 6.0, 4.0 | 0.25, 0.5, 3 | 0.7 | 0.50 | 0.35 |
| C slow, equal | 0.5, 0.6, 0.5 | 0.25, 0.5, 1 | 0.5 | 0.46 | 0.45 |
| D slow, two ticks 3x faster | 0.5, 1.6, 0.5 | 0.25, 0.5, 3 | 0.5 | 0.49 | 0.39 |
| E slow, two ticks 3x slower | 0.1, 0.282, 0.628 | 0.25, 0.5, 0.333 | 0.35 | 0.40 | 0.45 |
| F very slow, two ticks 3x slower | 0.1, 0.121, 0.131 | 0.4, 0.2, 0.333 | 0.35 | 0.42 | 0.51 |

E and F imitate the spread of the real market described below, but assume a lower gain than its rough estimate.

Profit in ticks per unit of time. Standard errors are 0.004 or less, and 0.003 or less in E and F. The first column trades at both spreads. All others trade only at one tick. Bands are tuned on the two fitting seeds.

| Scenario | Simple filter, both spreads | **Simple filter, one tick only** | Three weights | Two speeds | One speed, two gains | Exact filter | Gap known |
|---|---|---|---|---|---|---|---|
| A | 0.182 | **0.231** | 0.253 | 0.243 | 0.243 | 0.283 | 0.547 |
| B | 0.215 | **0.292** | 0.357 | 0.366 | 0.333 | 0.390 | 0.647 |
| C | 0.074 | **0.089** | 0.124 | 0.121 | 0.122 | 0.129 | 0.234 |
| D | 0.090 | **0.105** | 0.155 | 0.160 | 0.152 | 0.165 | 0.251 |
| E | 0.023 | **0.037** | 0.039 | 0.034 | 0.028 | 0.043 | 0.116 |
| F | 0.012 | **0.016** | 0.017 | 0.018 | 0.017 | 0.019 | 0.080 |
| Numbers to estimate | 3 | 3 | 4 | 6 | 5 | 7 | |

Steps 3, 4 and 6 to 8 and the weights, run as written with the formula band and no activity clock, gave:

| Scenario | Simple, long fit | Simple, 1,000 moves | Simple, 4,000 moves | Weights, long fit | Weights, 1,000 moves | Weights, 4,000 moves |
|---|---|---|---|---|---|---|
| A | 0.232 | 0.222 | 0.229 | 0.251 | 0.199 | 0.235 |
| B | 0.283 | 0.280 | 0.285 | 0.348 | 0.313 | 0.339 |
| C | 0.089 | 0.088 | 0.090 | 0.125 | 0.118 | 0.125 |
| D | 0.107 | 0.110 | 0.111 | 0.152 | 0.154 | 0.157 |
| E | 0.036 | 0.037 | 0.037 | 0.038 | 0.038 | 0.040 |
| F | 0.016 | 0.014 | 0.016 | 0.019 | 0.017 | 0.018 |

Short fits are averages of 20 samples, each scored on test seeds 11 and 12. The cutoff `G_max` and the starting wait cost nothing measurable. Gaps beyond the cutoff followed 0.7% of moves or fewer.

**High gain.** With E and F at `sigma_X = 0.6`, `K` is 0.75 and 0.84. The exact filter then earns 0.014 and 0.005, the simple filter 0.002 and 0.001, and three weights 0.011 and 0.003. A market like that is not worth trading.

## Alternatives tested and not used

**Two bands, one per spread.** `theta_S` from `phi = S / 2`. When tuned, the two-tick band becomes so wide that it is almost never used. Same profit as one tick only.

**Average cost.** One band at both spreads from the time-averaged half-spread. As bad as ignoring the spread.

**Two speeds.** The Kalman filter with both speeds and both variance rates:

```
v_S = sum of (change in M)^2 at spread S / time at S
P = sigma_X / sqrt((1 - q) * alpha_1^2 / v_1 + q * alpha_2^2 / v_2)
K_S = alpha_S * P / v_S
at a move:      G_hat = G_hat + (1 - K_S) * change in M        S is the spread before the move
between moves:  G_hat decays at rate alpha_S * K_S

sigma_X^2 = (V(30/alpha) - V(10/alpha)) / (20/alpha)           V(u) = mean of (M(tau+u) - M(tau))^2
alpha_S = - sum over moves at S of (G_hat before the move * change in M) / integral at S of G_hat^2
repeat from the filter until alpha_S is stable, replacing it by the geometric mean of old and new, 10 to 25 passes
```

Close to three weights in every scenario, with six numbers instead of four. Its fit can fail: 2 of 40 samples of 1,000 moves in A gave a negative speed, and so did one of the high-gain cases.

**One speed, two gains.** The same with `alpha_1 = alpha_2`, so `K_S = sigma_X / (v_S * sqrt((1 - q) / v_1 + q / v_2))`. Good when two ticks reverts as fast or faster, but it loses to the simple filter when two ticks reverts slower: 0.028 against 0.037 in E. That is the direction real data hints at.

**Which speed ratio matters.** Known parameters, `q = 0.5`, opens and closes together 1.5 to 30 per unit of time, few slides, trading only at one tick. Profit as a share of the two-speed filter's:

| `alpha_2 / alpha_1` | Simple, `K = 0.25` | Simple, `K = 0.5` | Two gains, `K = 0.25` | Two gains, `K = 0.5` |
|---|---|---|---|---|
| 1/4 to 1/2 | 95% to 100% | 84% to 123% | 84% to 96% | 41% to 89% |
| 1 | 93% to 99% | 70% to 102% | 100% | 100% |
| 2 to 4 | 86% to 94% | 36% to 78% | 93% to 99% | 72% to 93% |

The largest values and the 70% come from the slowest flips, where profits are small and noisy.

The reason is in the formula for `K_S`. The simple filter uses one gain, which is right when `alpha_1 / v_1 = alpha_2 / v_2`, so when each spread reverts in proportion to its variance rate. Two things break this, and both make a close say more than its size:

- two ticks reverts faster than one tick (B and D)
- slides are common, which raises `v_1` (C, where the simple filter earns 74% of the two-speed filter even with equal speeds)

In those markets the three weights are worth their fourth number. With few slides and a two-tick speed equal or slower, the simple filter is enough.

**Exact filter.** Bayes' rule on a grid of gaps with all seven parameters. Between moves the belief diffuses with `sigma_X` and is reweighted by `exp(-total rate * time)`. At a move it is multiplied by that move's rate and shifted by its size. It is the ceiling in the table, not a proposal.

**The paper's exact band** (its Appendix B), `theta - phi = sqrt(2) * s * Dawson(theta / (sqrt(2) * s))`. Recovers up to 4% of profit at `K = 0.2`, about 1% at 0.4 and nothing at 0.6. Left out for simplicity.

## Real market: US x Iran effective ceasefire

One-minute mids of the four open dates, 2026-12-22 to 2026-12-29, spread read from the mid. Tick 1 cent, no taker fee.

| Date | Time at two ticks | Mean two-tick spell | Mean one-tick spell | `worse` | Best `alpha_2 / alpha_1` | Rough `K` |
|---|---|---|---|---|---|---|
| Dec 31 | 34% | 12 min | 28 min | 11% | 0.5 | 0.79 |
| Jan 8 | 5% | 3 min | 58 min | 2% | too little data | 0.87 |
| Jan 15 | 42% | 27 min | 45 min | 3% | 0.2 | 0.74 |
| Jan 31 | 46% | 24 min | 32 min | 4% | 0.33 | 0.77 |

- Three ticks or more was implied by 0.4% of 1,221 checked trades, so the two-spread model fits.
- The spread flips slowly, so the averaging argument for `alpha` does not apply here. E and F show that the simple filter still keeps 84% to 86% of the exact filter's profit in such a market.
- Two ticks appears to revert slower than one tick. This is a lead, not a finding. A direct check could not confirm it.
- `K` comes from step 4 on one-minute data with 376 to 578 moves and blinking quotes left in, so it is only indicative. If it is right, the gap is too small to trade.
- One-minute data hides everything faster than a minute. Recorded quotes are needed to settle all of this.

## Common mistakes

- Averaging the half-spread, or widening the band, instead of not trading at two ticks.
- Stopping the filter at two ticks. It must see every move.
- Checking for trades only on slides, and missing the moment the spread closes.
- Counting only full-tick moves in `sigma_M`.
- Judging the balance by how small `q` is. What matters is how fast the spread flips.
- Using clock time instead of `tau`.
- Using long steps `h`, which makes `K` too high.

## Not settled

- Whether any real market has a gain low enough to trade.
- The latency between signal and fill. All tests fill immediately.
- What to do with an open position beyond `G_max`, and near settlement.
- Books that shift while at two ticks. Curato and Lillo ([arXiv 1310.4539](https://arxiv.org/abs/1310.4539)) model these for a stock that is one or two ticks wide almost always. In our model such moves would add `2 a_s'` to `alpha_2` and make waiting costly.
