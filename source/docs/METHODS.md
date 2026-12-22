# Methods

How the tool turns your scouting runs into predictions, and where each formula comes from. Numbers in brackets refer to the list at the end.

## Retention model
Each compound is described by the linear solvent strength (LSS) model [1, 2]:

> log₁₀ k = log₁₀ kw − S·φ

k is the retention factor, φ the organic fraction (%B / 100), kw the retention factor extrapolated to φ = 0, and S how strongly retention responds to organic solvent. If your A or B solvent is premixed, %B is still what you enter: the fitted S then refers to %B, and predictions are unaffected.

## Gradient elution
The retention time follows from the gradient migration integral [1]: a band leaves the column when

> ∫ dt / k(φ(t)) = t0, integrated from 0 to tR − t0

φ(t) is the composition at the column inlet, which lags the pump program by the dwell time tD = VD / F. Programs are made of straight segments. For an LSS compound the integral over a straight segment has an exact solution, so the tool adds up segments exactly instead of stepping through time. This covers holds, several segments, compounds that move before the gradient arrives, and compounds that elute after it ends.

For one linear gradient and a strongly retained compound this reduces to the familiar closed form [1]: tR = (t0/b)·log₁₀(2.3·k0·b + 1) + t0 + tD, with b = t0·Δφ·S/tG.

## Column dead time
If you know t0, enter it: measuring it is always better. Otherwise the tool uses t0 = Vm/F with Vm ≈ 0.5·L·dc² [2].

## Fitting
log kw and S are found by least squares (Levenberg–Marquardt) on the relative error of retention time, from several starting values. Two runs determine the two parameters exactly, so there is no error estimate. A third run gives one. Use gradient times that differ about threefold [1, 2].

A fit is flagged when:
- the compound is barely retained (tR within 5% of t0) or starts with k below 10, because it then moves before the gradient acts on it;
- fewer than two runs eluted it inside the gradient;
- the fit error is above 1% of retention time;
- S is below 1.5 or above 20, which is unusual for small molecules;
- two different parameter pairs explain the data equally well.

## Temperature (optional)
With four or more runs at two or more temperatures, log kw and S each get a linear dependence on temperature, following the four-run design (two gradient times at two temperatures) of Snyder, Dolan and co-workers [3, 4].

## Peak width and resolution
Baseline width (4σ): W = 4·t0·(1 + ke)/√N, where ke is the retention factor as the band leaves the column [1]. In a gradient the tail of a band travels in stronger solvent than its front, which narrows the peak by a factor G ≤ 1 [5, 6]. The tool leaves G out. By the published formula [5], G is about 0.91 at b = 0.1, 0.85 at b = 0.2 and 0.75 at b = 0.5. So when N comes from the column estimate, predicted peaks can be 10–30% too wide and resolution correspondingly too low, which is the safer error.

N comes from your measured widths when you give them (the median over all peaks), and this also absorbs most of the G effect. Otherwise N = L/(3·dp), a reduced plate height of 3.

Resolution of neighbouring peaks: Rs = 2·(tR2 − tR1)/(W1 + W2). The critical resolution is the lowest value over all neighbouring pairs.

## Suggested gradient
The tool scans linear gradients (start, end, time, and temperature when modelled) and offers two:
- the fastest one whose critical resolution stays at your target or above;
- the one with the best critical resolution.

Both are judged by their worst case when the gradient time is off by 5%, a %B by 1 and the temperature by 1 °C, so a narrow peak on the map does not win. Where possible it keeps the first peak at twice the dead time or later, and the last peak inside the gradient. On request it also looks for a gradient with one change of slope.

## Extrapolation warning
The LSS line approximates a curve. A prediction is reliable when the compound leaves the column at a composition similar to the ones in your scouting runs. The tool flags a prediction when that composition lies outside the scouted range by more than a quarter of its span. On published data this rule separated good predictions from bad ones, though it was chosen on the same data. A temperature more than 5 °C outside the scouted ones is flagged too.

## Checking a prediction
You can enter a further run on the same column and instrument and compare it with its prediction. That run never takes part in the fit.
- **Matching.** Peaks with the same name as a compound are matched first. The rest go to the nearest predicted time, helped by peak area, and no further than 30% away. Matching by time favours the prediction, so the tool says how many peaks were matched that way. You can correct any match.
- **Retention time error.** (measured − predicted) / measured. The tool shows the median and the largest size.
- **Resolution.** Predicted and measured critical resolution are taken over the same compounds: those found in the run. The measured value needs a width for every one of them. Half-height widths are converted to baseline widths by assuming symmetric (Gaussian) peaks: W = 1.70 × the width at half height.

## How accurate is it?
Checked against published retention times of 343 small molecules in methanol gradients [7]. Two runs were fitted and a third was predicted:
- Linear gradient between the two scouting runs: typical error 0.1%, with 93% of compounds within 2%.
- Gradients well outside the scouted range: for the compounds the tool flags, one in ten was off by 18% or more.

These figures are for retention times. Predicted peak widths and resolution have been checked by calculation, not against measured peaks, and the temperature model only against simulated data.

## Limitations
- **Ionisable compounds.** pH is not part of the model. Near a compound's pKa, retention shifts as the organic fraction and temperature change, and predictions can be well off. Keep the buffer and pH identical in all runs.
- **Very early peaks.** Compounds that start with little retention carry little information about S.
- **Large molecules.** Proteins and other biomolecules have very large S and may change shape. The tool was not tested on them.
- **Curved retention.** Plots of log k against φ curve over wide ranges, more in acetonitrile than in methanol. Keep scouting gradients about threefold apart and stay between them.
- **Peak shape.** Peaks are drawn as symmetric. Tailing, overload and extra-column broadening lower the real resolution.
- **One column, one solvent pair, one flow rate.** Changing any of them needs new scouting runs.
- **Dwell volume and dead time.** Errors in either shift every prediction. Measure both.

This is a scouting aid. It is not validated software, and it is not for GMP or other regulated use. Confirm the final conditions with a run.

## References
1. L.R. Snyder, J.W. Dolan. *High-Performance Gradient Elution: The Practical Application of the Linear-Solvent-Strength Model.* Wiley, 2007. doi:10.1002/0470055529
2. L.R. Snyder, J.J. Kirkland, J.W. Dolan. *Introduction to Modern Liquid Chromatography*, 3rd ed. Wiley, 2010. doi:10.1002/9780470508183
3. P.L. Zhu, L.R. Snyder, J.W. Dolan et al. Combined use of temperature and solvent strength in reversed-phase gradient elution I. *J. Chromatogr. A* 756 (1996) 21–39. doi:10.1016/S0021-9673(96)00721-2
4. J.W. Dolan, L.R. Snyder et al. Simultaneous variation of temperature and gradient steepness for reversed-phase high-performance liquid chromatography method development. *J. Chromatogr. A* 803 (1998) 1–31. doi:10.1016/S0021-9673(97)01293-4
5. H. Poppe, J. Paanakker, M. Bronckhorst. Peak width in solvent-programmed chromatography. *J. Chromatogr.* 204 (1981) 77–84. doi:10.1016/S0021-9673(00)81641-6
6. F. Gritti, G. Guiochon. The ultimate band compression factor in gradient elution chromatography. *J. Chromatogr. A* 1178 (2008) 79–91. doi:10.1016/j.chroma.2007.11.044
7. Y. Zhang et al. Retention time dataset for heterogeneous molecules in reversed-phase liquid chromatography. *Sci. Data* 11 (2024) 946. doi:10.1038/s41597-024-03780-5
