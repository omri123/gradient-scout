# Validation

What the calculations were checked against, and how well they did. Re-run with `npm test`.

## 2026-12-21: retention engine, first version

### 1. Engine against an independent solution (pass)
`reference/migration_ode.py` follows a band through the column by solving a differential equation with SciPy. The app solves an integral equation instead, so agreement checks the derivation as well as the code. 90 cases: six program shapes (linear, initial hold, three segments, step, falling, short with a tail), five compounds and three dead/dwell time pairs.

**Result:** all 90 agree within 0.001% (the pass limit). The engine also equals the Snyder–Dolan closed form to nine decimals where that form's assumptions hold.

### 2. Synthetic round trip (pass)
Ten made-up compounds with known log kw and S, simulated with 0.5% random error in retention time, fitted, then predicted at gradients that were not fitted. 100 repeats.

| Fitted gradients (min) | Predicted (min) | Median error | 95th percentile | Largest |
|---|---|---|---|---|
| 10, 30 | 15, 20, 25 | 0.26% | 0.74% | 1.30% |
| 10, 20, 30 | 15, 25 | 0.23% | 0.63% | 1.31% |

Pass limit: 95th percentile below 1%, largest below 2%.

### 3. Published worked example (pass)
The spreadsheet published with Guillarme, Bouvarel, Rouvière & Heinisch, *J. Sep. Sci.* 45 (2022) 3276, doi:10.1002/jssc.202200161 (CC BY): four compounds, three gradients (5–95 %B in 5, 10 and 15 min), and a prediction for 5–80 %B in 2 min.

| Compound | S, published | S, ours | log kw, published | log kw, ours | tR, published | tR, ours |
|---|---|---|---|---|---|---|
| 1 | 5.269 | 5.265 | 3.183 | 3.178 | 1.887 | 1.886 |
| 2 | 14.849 | 14.588 | 2.675 | 2.635 | 0.840 | 0.842 |
| 3 | 16.976 | 16.921 | 4.254 | 4.241 | 1.028 | 1.028 |
| 4 | 24.461 | 24.438 | 8.333 | 8.325 | 1.261 | 1.262 |

Retention times agree within 0.2%. Compound 2 differs most in S. The published method is an approximation that its authors recommend only when log k at the start is above 2.1, and compound 2 is at 1.93. Ours has no such limit.

### 4. Measured data: 343 small molecules (pass, with limits)
MCMRT: Zhang et al., *Sci. Data* 11, 946 (2024), doi:10.1038/s41597-024-03780-5. Measured retention times in methanol gradients. We fitted two runs and predicted a third that the fit never saw.

- The data's license (CC BY-NC-ND) does not let us include it. `scripts/fetch-data.mjs` downloads it and the test is skipped without it, so this check does not run in CI.
- The paper does not report the dwell volume. We estimated one value per column from the odd-numbered compounds (0.15 and 0.30 mL) and report accuracy only on the even-numbered ones. A real user should measure it. These are single estimates that also absorb other delays.
- Only compounds with a retention factor above 1 in the fitted runs are counted.
- "Flagged" means the tool warns about the fit or about extrapolation. We chose the extrapolation rule after looking at this dataset, both halves included, so its success here is not an independent test.

Error in predicted retention time, %:

| Fitted → predicted | Compounds | Median | 90th percentile | Within 2% | Not flagged: count | Median | 90th percentile | Within 2% |
|---|---|---|---|---|---|---|---|---|
| Acclaim C18, 8 + 36 min → 22 min | 161 | 0.12 | 1.61 | 93% | 142 | 0.10 | 0.74 | 98% |
| Acclaim C18, 8 + 22 min → 36 min | 162 | 0.22 | 2.33 | 87% | 0 | – | – | – |
| Acclaim C18, 8 + 36 min → 22 min at a lower flow rate | 161 | 0.21 | 1.11 | 94% | 142 | 0.17 | 0.92 | 98% |
| HSS T3, multi-segment, 10 + 60 min runs → 21 min run | 162 | 0.76 | 4.09 | 80% | 142 | 0.62 | 2.32 | 89% |
| HSS T3, multi-segment, 10 + 100 min runs → 60 min run | 162 | 0.53 | 4.56 | 80% | 142 | 0.45 | 2.93 | 83% |
| HSS T3, multi-segment, 21 + 60 min runs → 100 min run | 162 | 0.22 | 9.85 | 73% | 81 | 0.04 | 0.21 | 100% |

**What this says**
- For a linear gradient between two scouting runs, the typical error is about 0.1%, and 93% of compounds are within 2%.
- Going well outside the scouted range is risky. In the last row, the flagged half had a 90th-percentile error of 18%.
- With runs 6 to 10 times apart in length, the straight-line model is less accurate even between them. Threefold is the better design.
- Three compounds (pantothenic acid, salbutamol, nivalenol) could not be modelled in some combinations. They elute at almost the same time whatever the gradient.
- The larger errors include ionisable compounds such as cefalexin, norfloxacin and lincomycin.

## 2026-12-21: self-review
All tests were run again after the review; the numbers above did not change.

| Formula | Compared with | Outcome |
|---|---|---|
| Migration integral, dwell, holds, tail | Snyder & Dolan's closed form, and an independent ODE solution | Agrees (sections 1 and 3) |
| Dead volume 0.5·L·dc² | Formula in [2] of METHODS.md, and hand calculation (150 × 4.6 mm gives 1.59 mL) | Agrees |
| Peak width 4·t0·(1 + ke)/√N | Standard gradient expression with G = 1 | Agrees. The note on G was corrected: leaving it out can make peaks 10–30% too wide, not "slightly" |
| Resolution | Hand calculation | Agrees |
| Temperature terms | Synthetic recovery | Agrees |

The books were not at hand, so formulas were compared with versions quoted elsewhere and in open papers, not with the book pages. A reviewer with the books should confirm the width expression.

Problems found and fixed in the review:
- Scouting runs at constant %B crashed the suggestion search.
- A compound that never elutes gave an undefined resolution. It now counts as unresolved and is reported as "not eluted".
- A new test feeds 150 random sets of runs through every step and checks for crashes and undefined numbers.

### Comparison with a real run (2026-12-22)
The "Check a prediction" section was tested with known answers. No new measurements were involved.

| Check | Expected | Result |
|---|---|---|
| Measured times set 2% above the prediction (2% of measured), widths set to twice the prediction | Error 2%, width ratio 2, resolution scaled by 1/(0.98 × 2) | Exact to 8 decimals |
| Same widths read as half-height instead of baseline | Ratio 4 / 2.35482 | Exact to 4 decimals |
| Simulated 25 min run (0.2% random error in time, 3% in width), predicted from 15 and 45 min | Errors near the simulated noise | Median under 0.4%, largest under 1%, width ratio within 5% |
| The same run without peak names | Same matches as with names | Same |

### Not yet checked against measurements
- Peak widths and resolution: formulas are checked by hand calculation only. No open dataset with widths was found.
- The temperature model: checked on synthetic data only.
