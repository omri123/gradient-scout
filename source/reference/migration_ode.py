"""Independent reference for the retention engine.

Follows a band through the column by integrating dz/dt = 1 / (t0 (1 + k)), where k depends on the
composition at the band's own position, phi_in(t - z t0). The app solves an integral equation
instead, so agreement checks both the derivation and the code. Never shipped.

Usage: python reference/migration_ode.py > tests/fixtures/migration-ode.json   (needs numpy, scipy)
"""
import json
import sys

import numpy as np
from scipy.integrate import solve_ivp

PROGRAMS = {
    "linear": [(0, 0.05), (20, 0.95)],
    "initial hold": [(0, 0.1), (3, 0.1), (18, 0.8)],
    "three segments": [(0, 0.05), (8, 0.35), (12, 0.4), (20, 0.9)],
    "step": [(0, 0.2), (5, 0.3), (5, 0.6), (15, 0.7)],
    "falling": [(0, 0.5), (4, 0.3), (12, 0.8)],
    "short, tail": [(0, 0.05), (4, 0.35)],
}
SOLUTES = [(0.4, 2.5), (1.5, 3.5), (2.8, 4.5), (4.2, 6.0), (6.0, 14.0)]
CONDITIONS = [(1.2, 0.0), (1.2, 1.1), (0.35, 2.5)]


def retention_time(points, log_kw, s, t0, td):
    t, phi = np.array(points, float).T
    t = t + td
    # A repeated time is a step; nudge it so that np.interp sees a steep ramp.
    t = t + np.arange(len(t)) * 1e-9

    def rhs(now, z):
        k = 10 ** (log_kw - s * np.interp(now - z[0] * t0, t, phi))
        return [1 / (t0 * (1 + k))]

    done = lambda now, z: z[0] - 1
    done.terminal = True
    sol = solve_ivp(rhs, (0, 1e7), [0.0], events=done, method="LSODA", rtol=1e-9, atol=1e-11, max_step=0.05 if log_kw - s * phi[-1] < 2 else np.inf, first_step=1e-4)
    return float(sol.t_events[0][0])


cases = []
for name, points in PROGRAMS.items():
    for log_kw, s in SOLUTES:
        for t0, td in CONDITIONS:
            cases.append(dict(name=name, program=points, logKw=log_kw, S=s, t0=t0, tD=td,
                              tR=round(retention_time(points, log_kw, s, t0, td), 7)))
json.dump(cases, sys.stdout, indent=None, separators=(",", ":"))
