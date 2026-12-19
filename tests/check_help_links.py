#!/usr/bin/env python3
'''
Check that every relative link in the generated help pages resolves.

The help pages in www/help/*.html are built from Markdown that is written
for GitHub, where a link resolves from the repository root. The same link in
www/help/index.html resolves from www/help/, so `./docs/MIGRATION.md` or
`www/js/lib.js` is fine on GitHub and a 404 in the app. The Makefile rewrites
the links it knows about; this check finds the ones it does not.

check_images.py cannot see this class of bug: it reads README.md, where every
one of these links is correct. Only the generated HTML is wrong, so that is
what this reads.

For each href and src in each page:

  - links with a scheme (https:, mailto:, data:, ...) are skipped; external
    links are check_links.py's job, and it needs the network
  - the path, resolved from www/help/, must exist on disk
  - a #fragment on a link to a help page must match an id in that page,
    including same-page links (pandoc's heading ids are not GitHub's, so a
    README anchor that works on GitHub can still miss here)

WHAT IT CATCHES
---------------
Both of these were live when this was written:

  - the README's two links to ./docs/MIGRATION.md, which no help page renders
  - the README's link to www/js/lib.js, which resolved to
    www/help/www/js/lib.js

It needs the help pages built first (make app-help). It needs no browser, no
server and no network, so its result does not depend on which machine runs
it.

Exit status is 0 when everything resolves, 1 otherwise, 2 if no pages exist.
'''

import os
import re
import sys
from html.parser import HTMLParser

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
HELP = os.path.join(ROOT, 'www', 'help')

SCHEME = re.compile(r'^([a-z][a-z0-9+.-]*:|//)', re.IGNORECASE)


class PageScan(HTMLParser):
    '''Collects the links and the anchor targets of one HTML page.'''

    def __init__(self):
        super().__init__()
        self.links = []     # (line, attribute, value)
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if values.get('id'):
            self.ids.add(values['id'])
        if tag == 'a' and values.get('name'):
            self.ids.add(values['name'])
        for attr in ('href', 'src'):
            if values.get(attr):
                self.links.append((self.getpos()[0], attr, values[attr]))


def scan_pages(help_dir):
    '''Parse every *.html in help_dir. Returns {filename: PageScan}.'''
    pages = {}
    for name in sorted(os.listdir(help_dir)):
        if not name.endswith('.html'):
            continue
        scan = PageScan()
        with open(os.path.join(help_dir, name), encoding='utf-8') as handle:
            scan.feed(handle.read())
        pages[name] = scan
    return pages


def check_link(page, value, pages, help_dir):
    '''Return a description of what is wrong with one link, or None.'''
    if SCHEME.match(value):
        return None
    path, _, fragment = value.partition('#')
    path = path.split('?', 1)[0]
    target = os.path.normpath(os.path.join(help_dir, path)) if path \
        else os.path.join(help_dir, page)
    if not os.path.exists(target):
        shown = os.path.relpath(target, ROOT)
        return f'no such file: {shown}'
    if fragment and os.path.dirname(target) == os.path.normpath(help_dir):
        other = pages.get(os.path.basename(target))
        if other is not None and fragment not in other.ids:
            return f'no id="{fragment}" in {os.path.basename(target)}'
    return None


def main():
    '''Check every page and report. Returns the process exit status.'''
    pages = scan_pages(HELP)
    if 'index.html' not in pages:
        print('www/help/index.html not found: run make app-help first')
        return 2

    problems = []
    total = 0
    for page, scan in pages.items():
        for line, attr, value in scan.links:
            total += 1
            why = check_link(page, value, pages, HELP)
            if why:
                problems.append((page, line, attr, value, why))

    if problems:
        print('BROKEN LINKS IN THE GENERATED HELP')
        print('  Correct on GitHub, broken in the app: the help resolves links '
              'from\n  www/help/, not from the repository root. Fix the '
              'rewrite in the Makefile\n  (app-help) or the link in the '
              'Markdown source.')
        for page, line, attr, value, why in problems:
            print(f'    {page}:{line}  {attr}="{value}"')
            print(f'        {why}')
        print(f'\n{len(problems)} problem(s)')
        return 1

    print(f'{len(pages)} help pages, {total} links: all relative links resolve')
    return 0


if __name__ == '__main__':
    sys.exit(main())
