"""Scrape all residential projects in Pune from Magicbricks (all list pages + all project detail pages).
Resumable, multi-threaded, polite.
"""
import gzip
import hashlib
import json
import pathlib
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = pathlib.Path(__file__).parent
CACHE = ROOT / "cache" / "mb"
OUT = ROOT / "out" / "pune"
CACHE.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(ROOT))
import mb_parse
import build_city

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
LIST_URL = "https://www.magicbricks.com/residential-projects-in-pune-nprid/page-{}"
DELAY = 0.25


def fetch(url):
    f = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".html.gz")
    if f.exists() and f.stat().st_size > 2000:
        return gzip.decompress(f.read_bytes()).decode("utf-8", "ignore")
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            html = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "ignore")
            f.write_bytes(gzip.compress(html.encode("utf-8"), 9))
            time.sleep(DELAY)
            return html
        except Exception as e:
            time.sleep(2 * (attempt + 1))
    return None


def crawl_all_list_pages():
    print("--- Step 1: Checking total list pages ---", flush=True)
    first = fetch(LIST_URL.format(1))
    total_projects = mb_parse.parse_total(first) or 34560
    total_pages = -(-total_projects // 20)
    print(f"Total reported projects: {total_projects}, Total list pages: {total_pages}", flush=True)

    def fetch_page(n):
        return n, fetch(LIST_URL.format(n))

    pages_to_fetch = []
    for n in range(1, total_pages + 1):
        url = LIST_URL.format(n)
        f = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".html.gz")
        if not (f.exists() and f.stat().st_size > 2000):
            pages_to_fetch.append(n)

    print(f"List pages already cached: {total_pages - len(pages_to_fetch)} / {total_pages}", flush=True)
    if pages_to_fetch:
        print(f"Fetching remaining {len(pages_to_fetch)} list pages...", flush=True)
        with ThreadPoolExecutor(max_workers=5) as ex:
            for count, (n, html) in enumerate(ex.map(fetch_page, pages_to_fetch), 1):
                if count % 50 == 0 or count == len(pages_to_fetch):
                    print(f"Fetched {count}/{len(pages_to_fetch)} remaining list pages (page {n})", flush=True)

    # Now parse all pages from cache
    print("Parsing all list pages into Pune project index...", flush=True)
    projects = {}
    for n in range(1, total_pages + 1):
        url = LIST_URL.format(n)
        f = CACHE / (hashlib.sha1(url.encode()).hexdigest() + ".html.gz")
        if f.exists() and f.stat().st_size > 2000:
            try:
                html = gzip.decompress(f.read_bytes()).decode("utf-8", "ignore")
                for c in mb_parse.parse_list_page(html):
                    projects[c["psmid"]] = mb_parse.card_to_project(c)
            except Exception:
                pass

    idx_file = OUT / "mb_index.json"
    idx_file.write_text(json.dumps(list(projects.values()), indent=0))
    print(f"Done Step 1: Total unique projects indexed: {len(projects)}", flush=True)
    return list(projects.values())


def crawl_all_project_details(index):
    print("--- Step 2: Crawling all project detail pages ---", flush=True)
    prj_file = OUT / "mb_projects.json"
    done = {}
    if prj_file.exists():
        try:
            for p in json.loads(prj_file.read_text()):
                if p.get("mb_id"):
                    done[p["mb_id"]] = p
        except Exception:
            pass

    print(f"Projects already crawled with details: {len(done)} / {len(index)}", flush=True)

    def one(p):
        if p["mb_id"] in done:
            return done[p["mb_id"]]
        html = fetch(p["url"])
        try:
            detail = mb_parse.parse_project_page(html) if html else {}
        except Exception as e:
            detail = {}
        return {**p, **{k: v for k, v in detail.items() if v not in (None, [], "")}}

    out = list(done.values())
    pending = [p for p in index if p["mb_id"] not in done]
    print(f"Pending to crawl: {len(pending)} projects", flush=True)

    if pending:
        with ThreadPoolExecutor(max_workers=8) as ex:
            for i, merged in enumerate(ex.map(one, pending), 1):
                out.append(merged)
                if i % 50 == 0 or i == len(pending):
                    print(f"Crawled details {i}/{len(pending)} (total done: {len(out)}/{len(index)})", flush=True)
                    prj_file.write_text(json.dumps(out, indent=0))

    prj_file.write_text(json.dumps(out, indent=0))
    print(f"Done Step 2: All {len(out)} project details saved to {prj_file}", flush=True)


def main():
    print("=== Starting Full Pune Data Scrape ===", flush=True)
    # If task-151 is currently running on the initial 7,139 projects, let's crawl the remaining list pages first
    index = crawl_all_list_pages()
    crawl_all_project_details(index)
    print("--- Step 3: Compiling city dataset with build_city.py ---", flush=True)
    build_city.main("pune")
    print("=== Full Pune Data Scrape Complete! ===", flush=True)


if __name__ == "__main__":
    main()
