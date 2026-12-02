import html
import json
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from html.parser import HTMLParser

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


def fetch_text(url: str, retries: int = 3, timeout: int = 25) -> str:
    last_err = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers=HEADERS)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                return raw.decode("utf-8", errors="replace")
        except Exception as e:
            last_err = e
            time.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_json(url: str, retries: int = 3, timeout: int = 25):
    return json.loads(fetch_text(url, retries=retries, timeout=timeout))


def fetch_many(urls, max_workers: int = 10):
    results = {}
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        future_map = {pool.submit(fetch_text, u): u for u in urls}
        for fut in as_completed(future_map):
            u = future_map[fut]
            try:
                results[u] = fut.result()
            except Exception as e:
                results[u] = None
                print(f"[WARN] fetch failed for {u}: {e}")
    return results


class Node:
    __slots__ = ("tag", "attrs", "children", "text_parts", "parent")

    def __init__(self, tag: str, attrs: dict, parent=None):
        self.tag = tag
        self.attrs = attrs
        self.children = []
        self.text_parts = []
        self.parent = parent

    def attr(self, key: str, default=None):
        return self.attrs.get(key, default)

    def classes(self):
        return (self.attrs.get("class") or "").split()

    def text(self, sep: str = " ") -> str:
        parts = []
        self._collect_text(parts)
        raw = sep.join(parts)
        return re.sub(r"\s+", " ", html.unescape(raw)).strip()

    def _collect_text(self, out):
        for item in self.children:
            if isinstance(item, str):
                s = item.strip()
                if s:
                    out.append(s)
            else:
                if item.tag in ("script", "style", "noscript"):
                    continue
                item._collect_text(out)

    def find_all(self, tag=None, **attr_filters):
        res = []
        self._walk(res, tag, attr_filters)
        return res

    def find(self, tag=None, **attr_filters):
        res = self.find_all(tag, **attr_filters)
        return res[0] if res else None

    def _walk(self, out, tag, attr_filters):
        for child in self.children:
            if isinstance(child, Node):
                if self._matches(child, tag, attr_filters):
                    out.append(child)
                child._walk(out, tag, attr_filters)

    @staticmethod
    def _matches(node, tag, attr_filters):
        if tag is not None:
            if isinstance(tag, (list, tuple, set)):
                if node.tag not in tag:
                    return False
            elif node.tag != tag:
                return False
        for k, v in attr_filters.items():
            if k == "class_":
                cls = node.classes()
                if isinstance(v, (list, tuple, set)):
                    if not any(x in cls for x in v):
                        return False
                elif v not in cls:
                    return False
            else:
                av = node.attrs.get(k)
                if callable(v):
                    if not v(av):
                        return False
                elif av != v:
                    return False
        return True


VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class _DOMBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.root = Node("document", {})
        self.curr = self.root

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        attr_dict = {k.lower(): (v if v is not None else "") for k, v in attrs}
        node = Node(t, attr_dict, self.curr)
        self.curr.children.append(node)
        if t not in VOID_TAGS:
            self.curr = node

    def handle_startendtag(self, tag, attrs):
        t = tag.lower()
        attr_dict = {k.lower(): (v if v is not None else "") for k, v in attrs}
        node = Node(t, attr_dict, self.curr)
        self.curr.children.append(node)

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in VOID_TAGS:
            return
        p = self.curr
        while p is not None and p.tag != "document":
            if p.tag == t:
                self.curr = p.parent
                return
            p = p.parent

    def handle_data(self, data):
        if data:
            self.curr.children.append(data)

    def handle_entityref(self, name):
        self.curr.children.append(f"&{name};")

    def handle_charref(self, name):
        self.curr.children.append(f"&#{name};")


def parse_html(markup: str) -> Node:
    builder = _DOMBuilder()
    builder.feed(markup)
    builder.close()
    return builder.root


def best_img_src(img_node: Node):
    for key in ("data-src", "data-lazy-src", "data-original", "src"):
        val = img_node.attr(key)
        if val and not val.startswith("data:"):
            return val
    return None


def clean_text(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(s or "")).strip()


def slugify(name: str) -> str:
    s = html.unescape(name or "").lower().strip()
    s = re.sub(r"['’`]", "", s)
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-")
