# Gradient Scout (beta)

A free web page for early gradient scouting in reversed-phase HPLC.

**Open the tool: https://omri123.github.io/gradient-scout/**

Paste the peak tables from two or more scouting runs of your own sample. The tool fits a linear solvent strength model to each compound, draws a resolution map, and suggests a gradient. When you have run a gradient, "Check a prediction" compares it with what the tool predicted. Everything runs in your browser, and nothing you enter is uploaded. Visits are counted with [GoatCounter](https://www.goatcounter.com/help/privacy), which is told only that the page was opened and which site linked to it.

## How far to trust it
- **Retention times:** on published measurements of 343 small molecules, a gradient between two scouting runs was typically predicted within about 0.1%, and 93% of compounds were within 2%.
- **Outside the scouted range:** errors can pass 10%. The tool marks these predictions.
- **Resolution:** not yet checked against real peak widths. Treat it as a rough guide.
- **Known to struggle:** ionisable compounds near their pKa and peaks close to the dead time. Large molecules are untested.

This is a scouting aid. It is not validated software, and it is not for GMP or other regulated use. Confirm every prediction with a run.

## Feedback
The most useful feedback is a comparison with a real run. "Check a prediction" in the tool writes a summary without compound names that you can paste into either form.

[Tell us how a prediction compared with a real run](https://github.com/omri123/gradient-scout/issues/new?template=prediction.yml), or [report a problem](https://github.com/omri123/gradient-scout/issues/new?template=problem.yml). Issues are public, so leave out anything confidential. Without a GitHub account, use the [feedback form](https://tally.so/r/DqeeZZ). Its answers are not published.

## Source code
The readable source, with its tests, is in [`source/`](source/). To review the calculations, start with [`source/src/engine/`](source/src/engine/), the [methods and references](source/docs/METHODS.md) and the [validation results](source/docs/VALIDATION.md).

To build it, with Node 22 or newer:

```
cd source
npm ci
npm run build
```

The files at the top of this repository (`index.html` and `assets/`) are the result of that build. They are compressed so that the page loads fast, and are not meant to be read.

License: [MIT](LICENSE). Third-party software: [THIRD-PARTY.txt](THIRD-PARTY.txt).
