"""Build the OpenAI plugin in Codex format with the existing DESCU icon."""
import argparse
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

parser = argparse.ArgumentParser()
parser.add_argument("destination", type=Path)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
with ZipFile(args.destination, "w", compression=ZIP_DEFLATED) as archive:
    for name in (".codex-plugin/plugin.json", ".mcp.json"):
        archive.write(root / "plugins" / "descu" / name, name)
    archive.write(root / "public" / "logo-512.png", "assets/logo.png")
