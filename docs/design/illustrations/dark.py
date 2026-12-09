"""Dark-appearance versions of the spot drawings (docs/design/dark-mode.md, "Illustrations").

Reads svg/*.svg and svg/hc/*.svg (made by make.py), swaps each palette colour for its dark partner, writes svg/dark/ and
svg/dark/hc/, then copies all four files into each iPhone imageset with the matching appearances. Run from this folder:
python3 -I dark.py

The line turns light, white paper and cups become a raised dark surface, the wash and blush deepen, and the accent teal
lifts the way NV.Color.teal does. Skin tones and the hair stay as drawn; the light line still outlines them.
"""
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "svg"
CATALOG = HERE.parents[2] / "native/ios-employee/App/Assets.xcassets/Illustrations"

DARK = {
    "#111517": "#DCE3E1",  # ink line
    "#FFFFFF": "#273131",  # paper, cups, aprons: a step above the card (#171D1D)
    "#E8F3F1": "#173735",  # teal wash
    "#F6DCD5": "#5C3D37",  # warm blush
    "#0B6E69": "#3FA89E",  # accent teal
    "#E9B44C": "#D5A143",  # amber
    "#F0D59A": "#C9AE7A",
    "#F2E2C6": "#BFAE92",
    "#D9A066": "#C08C58",
    "#6B4A36": "#7A5640",
    "#B97A52": "#B97A52",  # skin, unchanged
    "#2A1E1A": "#2A1E1A",  # hair, unchanged
}


def darken(svg: str) -> str:
    def swap(match: re.Match) -> str:
        colour = match.group(0).upper()
        if colour not in DARK:
            raise SystemExit(f"No dark partner for {colour}; add it to DARK.")
        return DARK[colour]
    out = re.sub(r"#[0-9A-Fa-f]{6}\b", swap, svg)
    return out.replace("illustration pilot:", "illustration (dark):").replace("illustration (Increased Contrast):", "illustration (dark, Increased Contrast):")


def main() -> None:
    (SRC / "dark" / "hc").mkdir(parents=True, exist_ok=True)
    for source in sorted(SRC.glob("*.svg")):
        name = source.stem
        dark = darken(source.read_text())
        dark_hc = darken((SRC / "hc" / source.name).read_text())
        (SRC / "dark" / source.name).write_text(dark)
        (SRC / "dark" / "hc" / source.name).write_text(dark_hc)
        imageset = CATALOG / f"{name}.imageset"
        if not imageset.is_dir():
            continue
        (imageset / f"{name}-dark.svg").write_text(dark)
        (imageset / f"{name}-dark-contrast.svg").write_text(dark_hc)
        contents = {
            "images": [
                {"filename": f"{name}.svg", "idiom": "universal"},
                {"appearances": [{"appearance": "contrast", "value": "high"}], "filename": f"{name}-contrast.svg", "idiom": "universal"},
                {"appearances": [{"appearance": "luminosity", "value": "dark"}], "filename": f"{name}-dark.svg", "idiom": "universal"},
                {"appearances": [{"appearance": "luminosity", "value": "dark"}, {"appearance": "contrast", "value": "high"}],
                 "filename": f"{name}-dark-contrast.svg", "idiom": "universal"},
            ],
            "info": {"author": "xcode", "version": 1},
            "properties": {"preserves-vector-representation": True},
        }
        (imageset / "Contents.json").write_text(json.dumps(contents, indent=2) + "\n")


if __name__ == "__main__":
    main()
