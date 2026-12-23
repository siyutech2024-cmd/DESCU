"""Check plugins/descu against OpenAI's published limits, rehearse its cases on the live endpoint and pack it.

    python3 scripts/package-descu-plugin.py descu-plugin.zip
    python3 scripts/package-descu-plugin.py --check          (all the checks, writes nothing)
    python3 scripts/package-descu-plugin.py --files          (only the files, no network)

A ZIP is written only when everything passes: whatever the plugin declares has to work today, wholesale
goods included. Limits: developers.openai.com/plugins/deploy/submission and /submission-errors, 2026-12-22.
"""
import argparse
import json
import re
import struct
import sys
import urllib.error
import urllib.request
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugins" / "descu"
CHALLENGE = ROOT / "public" / ".well-known" / "openai-apps-challenge"
ENDPOINT = "https://descu.ai/api/chatgpt/mcp"
SUPPORT = "siyutech2024@gmail.com"
TOOLS = {"search_listings", "get_listing", "search_wholesale", "compare_wholesale", "suggest_assortment", "price_wholesale_list"}
FILM = ROOT / "docs" / "chatgpt" / "film.json"
MIN_WHOLESALE = 10
CATEGORIES = {
    "Productivity", "Creativity", "Developer Tools", "Business & Operations", "Data & Analytics", "Communication",
    "Education & Research", "Security", "Finance", "Healthcare", "Travel", "Entertainment", "Other",
}
problems = []


def need(ok, message):
    if not ok:
        problems.append(message)


def text(value, where, most, one_line=False):
    need(isinstance(value, str) and value.strip(), f"{where}: missing")
    if isinstance(value, str):
        need(len(value) <= most, f"{where}: {len(value)} characters, at most {most}")
        need(not one_line or "\n" not in value, f"{where}: must be one line")


def link(value, where):
    text(value, where, 1024, True)
    need(str(value).startswith("https://"), f"{where}: must be https")


def luminance(color):
    parts = [int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    parts = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts]
    return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]


def contrast(a, b):
    high, low = sorted((luminance(a), luminance(b)), reverse=True)
    return (high + 0.05) / (low + 0.05)


def color(value, against, where):
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", str(value)):
        return need(False, f"{where}: not a #RRGGBB color")
    need(contrast(value, against) >= 2, f"{where}: contrast against {against} is below 2:1")


def icon(path, where):
    need(str(path).startswith("./"), f"{where}: path must start with ./")
    file = PLUGIN / str(path)
    if not file.is_file():
        return need(False, f"{where}: {path} not found")
    data = file.read_bytes()
    need(len(data) <= 5 * 1024 * 1024, f"{where}: larger than 5 MiB")
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return need(False, f"{where}: not a PNG")
    width, height = struct.unpack(">II", data[16:24])
    need(width == height and 48 <= width <= 4096, f"{where}: {width}x{height}, must be square, 48 to 4096")


def check_manifest(m, tools):
    need(re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", m.get("name", "")) and len(m["name"]) <= 64, "name: lower-case words with hyphens, at most 64")
    need(re.fullmatch(r"\d+\.\d+\.\d+", m.get("version", "")), "version: not x.y.z")
    text(m.get("description"), "description", 1024)
    text(m.get("author", {}).get("name"), "author.name", 120)
    need(m.get("author", {}).get("email") == SUPPORT, f"author.email: must be {SUPPORT}")
    need(len(m.get("keywords", [])) <= 25, "keywords: at most 25")
    need(m.get("skills") == "./skills/" and m.get("mcpServers") == "./.mcp.json", "skills / mcpServers: wrong path")
    for barred in ("apps", "hooks"):
        need(barred not in m, f"{barred}: not accepted")

    i = m.get("interface", {})
    text(i.get("displayName"), "displayName", 30, True)
    text(i.get("shortDescription"), "shortDescription", 30, True)
    text(i.get("longDescription"), "longDescription", 4000)
    text(i.get("developerName"), "developerName", 80, True)
    need(i.get("category") in CATEGORIES, f"category: {i.get('category')!r} is not on OpenAI's list")
    need(0 < len(i.get("capabilities", [])) <= 20, "capabilities: 1 to 20")
    for n, c in enumerate(i.get("capabilities", [])):
        text(c, f"capabilities[{n}]", 120, True)
    for key in ("websiteURL", "supportURL", "privacyPolicyURL", "termsOfServiceURL"):
        link(i.get(key), key)
    prompts = i.get("defaultPrompt", [])
    need(0 < len(prompts) <= 3 and len(set(prompts)) == len(prompts), "defaultPrompt: 1 to 3, all different")
    for n, p in enumerate(prompts):
        text(p, f"defaultPrompt[{n}]", 128, True)
        need("@" not in p, f"defaultPrompt[{n}]: no @mentions")
    color(i.get("brandColor"), "#FFFFFF", "brandColor")
    if "brandColorDark" in i:
        color(i["brandColorDark"], "#212121", "brandColorDark")
    icon(i.get("logo"), "logo")
    icon(i.get("composerIcon"), "composerIcon")
    need((PLUGIN / "assets/logo.png").read_bytes() == (ROOT / "public/logo-512.png").read_bytes(), "logo: differs from DESCU's own public/logo-512.png")

    o = m.get("extensions", {}).get("com.openai", {})
    review, publication = o.get("review", {}), o.get("publication", {})
    good, bad = review.get("test_cases", {}).get("positive", []), review.get("test_cases", {}).get("negative", [])
    need(len(good) == 5, f"positive test cases: {len(good)}, exactly 5 needed")
    need(len(bad) == 3, f"negative test cases: {len(bad)}, exactly 3 needed")
    used = set()
    for n, case in enumerate(good):
        for key in ("description", "prompt", "tools_triggered", "expected_behavior"):
            text(case.get(key), f"positive[{n}].{key}", 4000)
        used |= {t.strip() for t in case.get("tools_triggered", "").split(",")}
    need(used == tools, f"positive test cases use {sorted(used)}, the plugin has {sorted(tools)}")
    for n, case in enumerate(bad):
        text(case.get("description"), f"negative[{n}].description", 4000)
        text(case.get("prompt"), f"negative[{n}].prompt", 4000)
    link(review.get("demo_recording_url"), "demo_recording_url")
    need(isinstance(review.get("commerce"), bool), "commerce: true or false")
    text(review.get("commerce_description"), "commerce_description", 4000)
    text(publication.get("release_notes"), "release_notes", 4000)
    need(all(re.fullmatch(r"[A-Z]{2}", c) for c in publication.get("countries", [])), "countries: two capital letters each, or [] for everywhere")
    for locale, t in publication.get("translations", {}).items():
        need(re.fullmatch(r"[a-z]{2}-[A-Z]{2}", locale), f"translations: {locale} is not like es-MX")
        text(t.get("subtitle"), f"{locale}.subtitle", 30, True)
        text(t.get("description"), f"{locale}.description", 4000)


def check_skills(name):
    folders = [f for f in sorted((PLUGIN / "skills").glob("*")) if f.is_dir()]
    need(folders, "skills: at least one is needed in the ZIP")
    for folder in folders:
        file = folder / "SKILL.md"
        if not file.is_file():
            need(False, f"skills/{folder.name}: no SKILL.md")
            continue
        parts = re.fullmatch(r"---\n(.*?)\n---\n(.*)", file.read_text(encoding="utf-8"), re.S)
        if not parts:
            need(False, f"skills/{folder.name}: no front matter")
            continue
        head = dict(re.findall(r"^(\w+): (.+)$", parts[1], re.M))
        need(head.get("name") == folder.name, f"skills/{folder.name}: name differs from the folder")
        need(len(f"{name}:{folder.name}") <= 64, f"skills/{folder.name}: plugin:skill longer than 64")
        text(head.get("description"), f"skills/{folder.name}.description", 1024, True)
        need(parts[2].strip(), f"skills/{folder.name}: empty")


def check_words(files):
    for file in files:
        if file.suffix not in (".json", ".md"):
            continue
        body = file.read_text(encoding="utf-8")
        where = file.relative_to(PLUGIN)
        need(not re.search(r"sk-[A-Za-z0-9]{8}|whsec_|AIza[\w-]{20}|BEGIN [A-Z ]*PRIVATE KEY|service_role", body), f"{where}: looks like it holds a secret")
        need(not re.search(r"test_credentials|reviewer_instructions", body), f"{where}: credentials and reviewer notes belong in the portal")
        need(not re.search(r"wa\.me|\+?52[ -]?55[ -]?\d{4}|5545854886", body), f"{where}: no phone number or WhatsApp link; the list page has it")


def ask(endpoint, method, params=None):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}}).encode()
    request = urllib.request.Request(endpoint, body, {"content-type": "application/json", "accept": "application/json, text/event-stream"})
    with urllib.request.urlopen(request, timeout=30) as response:
        answer = json.loads(response.read())
    if "error" in answer:
        raise ValueError(answer["error"]["message"])
    return answer["result"]


def rehearse(endpoint):
    """What the five positive cases need, asked of the live endpoint."""
    def call(name, **arguments):
        result = ask(endpoint, "tools/call", {"name": name, "arguments": arguments})
        if result.get("isError"):
            need(False, f"{name} {arguments}: {result['content'][0]['text']}")
            return None
        return result["structuredContent"]

    live = {t["name"] for t in ask(endpoint, "tools/list")["tools"]}
    if live != TOOLS:
        missing = sorted(TOOLS - live)
        return need(False, f"live tools: {'missing ' + ', '.join(missing) if missing else 'also ' + ', '.join(sorted(live - TOOLS))}"
                    + (". Wholesale tools appear once descu.ai/admin/mayoreo has products" if missing else ""))

    stock = call("search_wholesale", limit=1)
    if stock:
        need(stock["total_matches"] >= MIN_WHOLESALE, f"wholesale: {stock['total_matches']} products in stock, at least {MIN_WHOLESALE} needed (descu.ai/admin/mayoreo)")
    bags = call("search_listings", q="mochila", also_called=["backpack"], max_price=200)
    if bags:
        need(len(bags["results"]) >= 3 and all(p["price"] <= 200 for p in bags["results"]), "case 1: fewer than three backpacks up to 200 MXN; choose another product in plugin.json")
    lamps = call("search_listings", q="lámpara solar")
    if lamps:
        need(len(lamps["results"]) >= 2, "case 2: fewer than two solar lamps on sale; choose another product in plugin.json")
        for p in lamps["results"][:2]:
            call("get_listing", id=p["id"])
    first = call("suggest_assortment", shop_type="papeleria", budget_mxn=5000)
    if first:
        need(first["matched_shop"] and len(first["lines"]) >= 3, "case 3: fewer than three wholesale products for a stationery shop within 5,000 MXN")
        need(first["total"] <= 5000, "case 3: the proposal is over budget")
        items = [{"code": x["code"], "quantity": x["quantity"] * (2 if n == 0 else 1)} for n, x in enumerate(first["lines"])]
        priced = items and call("price_wholesale_list", shop_type="papeleria", items=items)
        if priced:
            need(len(priced["lines"]) == len(items) and priced["total"] > first["total"] and priced["list_url"].startswith("https://descu.ai/mayoreo?"), "case 3: the changed list is not priced correctly")
    gifts = call("search_wholesale", q="bolsa de regalo", shop_type="regalos", max_unit_price=10)
    if gifts:
        need(gifts["exact"] and len(gifts["results"]) >= 2, "case 4: fewer than two wholesale gift bags for gift shops up to 10 MXN per piece")
        need(all(p["quote"]["unit_price"] <= 10 for p in gifts["results"]), "case 4: a price per piece above 10 MXN")
    small, large = (call("search_wholesale", q=f"bolsa de regalo {size}", limit=1) for size in ("chica", "grande"))
    if small and large:
        pair = [found["results"][0]["code"] for found in (small, large) if found["exact"] and found["results"]]
        need(len(set(pair)) == 2, "case 5: no small and large wholesale gift bag to compare")
        both = len(set(pair)) == 2 and call("compare_wholesale", codes=pair, quantity=100)
        need(not both or all(p["quote"]["quantity"] == 108 for p in both["products"]), "case 5: 100 pieces are not raised to 108; change the expected behavior in plugin.json")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("destination", type=Path, nargs="?")
    parser.add_argument("--check", action="store_true", help="all the checks, write nothing")
    parser.add_argument("--files", action="store_true", help="check only the files, without network; write nothing")
    parser.add_argument("--endpoint", default=ENDPOINT, help="rehearse on another server (only with --check)")
    args = parser.parse_args()
    write = not (args.check or args.files)
    if write and not args.destination:
        parser.error("name the ZIP to write, or use --check or --files")
    if write and args.endpoint != ENDPOINT:
        parser.error("a ZIP is only packed after a rehearsal on the live endpoint")

    files = [f for f in sorted(PLUGIN.rglob("*")) if f.is_file() and f.name != ".DS_Store"]
    manifest = json.loads((PLUGIN / ".codex-plugin/plugin.json").read_text(encoding="utf-8"))
    server = json.loads((PLUGIN / ".mcp.json").read_text(encoding="utf-8"))["mcpServers"]
    need(list(server) == ["descu"] and server["descu"].get("url") == ENDPOINT, f".mcp.json: one server at {ENDPOINT}")
    check_manifest(manifest, TOOLS)
    check_skills(manifest["name"])
    check_words(files)
    need(not (PLUGIN / ".app.json").exists() and not (PLUGIN / "hooks").exists(), "apps and hooks are not accepted")
    if not args.files:
        shown = json.loads(FILM.read_text(encoding="utf-8"))["shows"]
        need(shown == manifest["version"], f"film: public/plugin/walkthrough.mp4 shows version {shown}, not {manifest['version']} (docs/chatgpt/film.json)")
        try:
            rehearse(args.endpoint)
        except (urllib.error.URLError, OSError, ValueError) as error:
            need(False, f"{args.endpoint}: {error}")

    if problems:
        print("\n".join(f"✗ {p}" for p in problems))
        return 1
    print(f"✓ {manifest['name']} {manifest['version']}: {len(files)} files, {'file checks' if args.files else 'all checks'} passed")
    token = CHALLENGE.read_text(encoding="utf-8") if CHALLENGE.is_file() else ""
    print("• domain token: " + ("not set yet (public/.well-known/openai-apps-challenge)" if not token or token.startswith("PENDING") else "set" if token == token.strip() else "set, but remove the line break or spaces around it"))
    if write:
        with ZipFile(args.destination, "w", ZIP_DEFLATED) as archive:
            for file in files:
                entry = ZipInfo(str(file.relative_to(PLUGIN)), (2026, 1, 1, 0, 0, 0))
                entry.compress_type, entry.external_attr = ZIP_DEFLATED, 0o644 << 16
                archive.writestr(entry, file.read_bytes())
        print(f"✓ {args.destination} ({args.destination.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
