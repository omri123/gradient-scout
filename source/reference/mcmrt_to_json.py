"""Turns the MCMRT supplementary workbook into data/mcmrt.json for the validation test."""
import json
from pathlib import Path

import openpyxl

data = Path(__file__).resolve().parent.parent / "data"
book = openpyxl.load_workbook(data / "mcmrt.xlsx", data_only=True)
rows = list(book["S2"].iter_rows(values_only=True))


def find(text):
    return next(i for i, r in enumerate(rows) if r[0] and text in str(r[0]))


head, dead, column = rows[find("#Number")], rows[find("Dead time")], rows[find("Analytical column")]
temperature, start = rows[find("Column temperature")], find("Gradient elution") + 1
methods = {}
for c, name in enumerate(head):
    if c and name:
        steps = [r[c : c + 3] for r in rows[start : start + 8] if r[c] is not None and r[c + 1] is not None]
        methods[name] = dict(t0=dead[c], column=column[c], temperature=temperature[c],
                             steps=[dict(t=t, flow=f, b=b) for t, f, b in steps])
table = list(book["S4"].iter_rows(values_only=True))
top = next(i for i, r in enumerate(table) if r[0] == "Number")
names = [str(v).split("\n")[0].strip() if v else None for v in table[top]]
compounds = []
for r in table[top + 1 :]:
    if r[0] is None:
        continue
    times = {n: v for n, v in zip(names, r) if n and n.startswith("CM") and isinstance(v, (int, float))}
    compounds.append(dict(id=r[0], name=str(r[1]).strip(), tR=times))
(data / "mcmrt.json").write_text(json.dumps(dict(methods=methods, compounds=compounds)))
print(len(methods), "methods,", len(compounds), "compounds")
