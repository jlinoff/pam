# BEWARE!!
# This makefile is setup to run PAM builds and tests on MacOS with
# the setup described here: https://github.com/jlinoff/my-mac-setup.
#
# To see the available targets: make help
#
# Typical usage:
#    make
#    make test
#
# Make the local bootstrap environment in the local www directory.
#
SHELL := bash
DST  ?= www
PORT ?= 8081
FAVICON_SVG ?= bootstrap-icons/icons/box.svg
# from https://getbootstrap.com/docs/versions/
BS_VER ?= 5.3.8
BS_DIST ?= bootstrap-$(BS_VER)-dist
export PIPENV_VENV_IN_PROJECT := True
PYTHON3_PATH ?= python3

# Macros
define hdr
	@printf '\033[35;1m\n'
	@printf '=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=\n'
	@printf '=-=-= Target: %s\n' "$1"
	@printf '=-=-= Date: %s\n' "$(shell date)"
	@printf '=-=-= Directory: %s\n' "$$(pwd)"
	@printf '=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-=-='
	@printf '\033[0m\n'
endef

# Rules
.PHONY: default
default: init

# Make a release.
.PHONY: all
all: clean default test web  ## Make a release: make clean && make && make test && make web
	$(call hdr,"$@")
	@ls -lh pam-www.tar

.PHONY: clean
clean:	 ## clean up back to basic git managed source files
	$(call hdr,"$@")
	-[ -d .git ] && git clean -xdf -e keep . || true

# spell check README
.PHONY: spell-check
spell-check:  ## Spell check the README.md file using aspell.
	$(call hdr,"$@")
	aspell check README.md

.PHONY: init
init: .init bs app-version app-help  ## very basic setup for python3 and jshint

.init:
	-rm -rf .venv
	pipenv install --python $(PYTHON3_PATH)
	pipenv run python3 -m pip install -U pip
	pipenv run python3 -m pip install pylint
	pipenv run python3 -m pip install mypy
	pipenv run python3 -m pip install pytest
	pipenv run python3 -m pip install pytest-reportportal
	pipenv run python3 -m pip install webdriver_manager
	pipenv run python3 -m pip install selenium types-selenium
	pipenv run python3 -m pip install setuptools
	# Pillow: tests/screenshots.py compares captures pixel-wise to tell a real
	# change from subpixel text-rendering noise. Without it the comparison falls
	# back to exact byte matching, which is stricter but leaves one capture
	# churning on every run.
	pipenv run python3 -m pip install Pillow
	npm install -g jshint
	@touch $@

# to copy to icloud:
# $ make backup
# $ cp backup-project.tar "$HOME/Library/Mobile Documents/com~apple~CloudDocs/"
#
# to copy from icloud
# $ mkdir project
# $ cd project
# $ cp "$HOME/Library/Mobile Documents/com~apple~CloudDocs/backup-project.tar" .
# $ tar xf backup-project.tar
.PHONY: backup
backup:	 ## create source backup
	$(call hdr,"$@")
	@\
	NAME="backup-$$(basename $$(pwd) ).tar" ; \
	rm -f $NAME ; \
	tar Jcf $$NAME .git $$(git ls-files) ; \
	ls -lh $$NAME

# The rg test looks for embedded tabs which cause debug format problems and trailing white space.
.PHONY: lint
lint: app-help  ## lint the source code
	$(call hdr,"$@")
	@if rg '\t' www/js/*js ; then printf '\033[31;1mERROR: embedded tabs found\033[0m\n'; exit 1 ; fi
	@if rg '\s$$' www/js/*js ; then printf '\033[31;1mERROR: trailing whitespace found\033[0m\n'; exit 1 ; fi
	jshint www
	diff <(ls -1 www/icons/black/) <(ls -1 www/icons/blue)
	pipenv run pylint tests/test_chrome.py tests/screenshots.py tests/check_images.py tests/check_toc.py tests/check_links.py tests/diag_churn.py tests/check_help_links.py
	# Documentation is part of the build. A broken anchor or a stale image
	# reference is invisible in a Markdown preview and in the rendered help
	# page — the link simply does nothing — so nothing else would ever notice.
	# Pure text comparison: no browser, no server, about a second.
	pipenv run python3 tests/check_images.py
	# Same reasoning applies to the table of contents, and the structural
	# question is one check_images.py cannot ask: a link to the WRONG section
	# resolves perfectly.
	pipenv run python3 tests/check_toc.py
	# The help pages are the README rebuilt to run from www/help/, so a link
	# that is right on GitHub can 404 in the app. check_images.py reads the
	# Markdown and cannot see that; this reads the generated HTML.
	pipenv run python3 tests/check_help_links.py
	@printf '\033[35;1m$@: PASSED\033[0m\n'

# Make sure that the icons in www/icons/black and icons/blue/blue are the same.
# The blue icons are used in the README and other help.
.PHONY: update-blue-icons
update-blue-icons:  ## Idempotent update of www/icons/blue from www/icons/black.
	$(call hdr,"$@")
	@rm -f www/icons/blue/*svg
	@for IFN in $$(find www/icons/black -type f -name '*.svg') ; do \
		OFN=$$(echo "$$IFN" | sed -e 's@/black/@/blue/@') ; \
		printf '\033[35;1m%s\033[0m\n' "$$IFN --> $$OFN" ; \
		rg 'fill="[^"]*"' "$$IFN" ; \
		sed -e 's/fill="[^"]*"/fill="'"blue"'"/g' "$$IFN" > "$$OFN" ; \
		rg 'fill="[^"]*"' "$$OFN" ; \
	done

.PHONY: bs ## install bootstrap locally
bs:	$(DST)/js/bootstrap.bundle.js \
	$(DST)/js/bootstrap.bundle.js.map \
	$(DST)/css/bootstrap.min.css \
	$(DST)/css/bootstrap.min.css.map \
	$(DST)/font/bootstrap-icons.css \
	$(DST)/favicon.ico

$(DST)/js/bootstrap.bundle.js: $(BS_DIST)/js/bootstrap.bundle.js
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	cp $< $@

$(DST)/js/bootstrap.bundle.js.map: $(BS_DIST)/js/bootstrap.bundle.js.map
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	cp $< $@

$(DST)/css/bootstrap.min.css: $(BS_DIST)/css/bootstrap.min.css
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	cp $< $@

$(DST)/css/bootstrap.min.css.map: $(BS_DIST)/css/bootstrap.min.css.map
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	cp $< $@

$(DST)/font/bootstrap-icons.css: bootstrap-icons/font/bootstrap-icons.css
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	cp -r bootstrap-icons/font $(DST)/

$(DST)/favicon.ico:
	$(call hdr,"$@")
	@-mkdir -p $(dir $@)
	convert -density 256x256 -background transparent $(FAVICON_SVG) -define icon:auto-resize -colors 256 $@

$(BS_DIST)/js/bootstrap.bundle.js \
$(BS_DIST)/js/bootstrap.bundle.js.map \
$(BS_DIST)/css/bootstrap.min.css \
$(BS_DIST)/css/bootstrap.min.css.map: bootstrap-dist.zip

bootstrap-dist.zip:
	curl -L https://github.com/twbs/bootstrap/releases/download/v$(BS_VER)/$(BS_DIST).zip -o bootstrap-dist.zip
	unzip bootstrap-dist.zip

bootstrap-icons/font/bootstrap-icons.css:
	git clone https://github.com/twbs/icons.git bootstrap-icons

.PHONY: run
run: init  ## Run the server on port PORT
	$(call hdr,'$@ - http://localhost:$(PORT)')
	cd www && pwd && pipenv run python -m http.server $(PORT)

# Run the local tests - verified on MacOS and Ubuntu-20.04
# kill any servers already running on PORT
# start a server in the background, give it a few seconds to get started
# run the tests
# kill the background server so it doesn't run forever in the background
# example usage: make test PORT=8088
#
# PORT is threaded through to the tests themselves, not just the server. It was
# not until v2.4.0: the Makefile started a server on $(PORT) while the tests
# talked to a hardcoded 8081, so a non-default port silently tested nothing.
#
# Two targets can therefore run at once on different ports, e.g.
#     make test &
#     make screenshots PORT=8082
# The only other shared state is www/js/version.js, which is written
# atomically for that reason.
# It assumes that google-chrome and chromedriver are in sync.
KILL_SERVER := lsof -i :$(PORT) && kill -9 $$(lsof -F pcuftDsin -i :$(PORT) | grep ^p | sed -e 's/^p//')

.PHONY: test
test: unit-test e2e-test ## Run all tests (unit + e2e)

.PHONY: unit-test
unit-test: init lint ## Run vanilla JS unit tests in tests/tests.html via ChromeDriver
	$(call hdr,"$@")
	-$(KILL_SERVER)
	( cd www && pipenv run python -m http.server $(PORT) > /dev/null 2>&1 ) &
	sleep 2
	lsof -i :$(PORT)
	PORT=$(PORT) pipenv run python3 -m pytest -v -s tests/test_unit.py
	$(KILL_SERVER)

.PHONY: e2e-test
e2e-test: init lint ## Run Selenium E2E tests in tests/test_chrome.py
	$(call hdr,"$@")
	pipenv run python3 --version
	lsof -v
	-$(KILL_SERVER)
	( cd www && pipenv run python -m http.server $(PORT) > /dev/null 2>&1 ) &
	sleep 2
	lsof -i :$(PORT)
	PORT=$(PORT) pipenv run python3 -m pytest -v tests/test_chrome.py
	$(KILL_SERVER)

# Run a single test by name, with the server handled for you.
#
# The obvious version of this — just `pytest -k NAME` — fails with sixty lines
# of chromedriver stack because nothing is listening on $(PORT). This starts
# the server, runs the test, and stops the server, exactly as e2e-test does.
#
#   make test-one TEST_NAME=test_print_empty_fields_skipped
#
# TEST_NAME is passed to pytest's -k, so it matches substrings and expressions:
#
#   make test-one TEST_NAME=print              # every test with 'print' in it
#   make test-one TEST_NAME='load or save'     # pytest -k expression syntax
#
# Both test files are searched, so a unit-test name works too. -x stops at the
# first failure and -s lets print() and JS console output through, which is the
# point of running one test at a time.
TEST_NAME ?= test_basic_setup
.PHONY: test-one
test-one: init  ## Run a single test: make test-one TEST_NAME=<name or -k expression>
	$(call hdr,"$@ - $(TEST_NAME)")
	-$(KILL_SERVER)
	( cd www && pipenv run python -m http.server $(PORT) > /dev/null 2>&1 ) &
	sleep 2
	lsof -i :$(PORT)
	PORT=$(PORT) pipenv run python3 -m pytest -v -s -x -k "$(TEST_NAME)" \
		tests/test_chrome.py tests/test_unit.py
	$(KILL_SERVER)

# Check the external links in the documentation.
#
# NOT part of lint, deliberately. It needs network access, and third-party
# sites go down for reasons that have nothing to do with this repository. A
# build that fails because someone else's blog is having a bad afternoon
# teaches people to ignore build failures.
#
# The useful output is MOVED rather than BROKEN: a redirect still works, so
# nothing reports it, and the link quietly rots until the redirect is retired
# years later. Run it when adding links, and occasionally otherwise.
.PHONY: check-links
check-links:  ## Check external links in README, SECURITY and PROPOSAL. Needs network.
	$(call hdr,"$@")
	pipenv run python3 tests/check_links.py

# Verifies the README's table of contents against its actual headings.
#
# Distinct from check-images, which verifies that every link RESOLVES. A link
# to the wrong section resolves perfectly, which is how the preferences block
# came to list nine Administration preferences under Miscellaneous, omit nine
# more entirely, and file Hide Inactive Records under Search. This asks the
# structural question instead: does the contents page match the document?
.PHONY: check-toc
check-toc: init  ## Verify the README table of contents against its headings.
	$(call hdr,"$@")
	pipenv run python3 tests/check_toc.py

# Verifies the README against the harness: every screenshot is either captured
# by tests/screenshots.py or on its HAND_MADE list, no image is orphaned or
# duplicated, and every in-page link points at a real heading.
#
# Pure text comparison — no browser, no server, no rendering — so unlike
# `make screenshots-check` it gives the same answer on any machine and is safe
# to gate a build on. It IS a prerequisite of lint, which makes it a
# prerequisite of unit-test and e2e-test too: documentation is part of the
# build, not a thing checked afterwards.
#
# This target runs it alone, which is useful while editing the README.
.PHONY: check-help-links
check-help-links: app-help  ## Verify relative links in the generated help pages resolve.
	$(call hdr,"$@")
	pipenv run python3 tests/check_help_links.py

.PHONY: check-images
check-images: ## Verify README screenshots and internal links. No browser needed.
	$(call hdr,"$@")
	pipenv run python3 tests/check_images.py

# Capture the README screenshots.
#
#   make screenshots                 all of them (~28 shots, a few minutes)
#   make screenshots SHOT=google     only filenames containing "google"
#   make screenshots SHOT=prefs      only the preference tabs
#   make screenshots SHOT=pam-menu   one specific image
#
# SHOT is a plain substring match on the filename and is for iterating: the
# full pass reloads the page and the example records between every capture,
# which is what makes it slow. Run WITHOUT a filter before committing, or you
# will commit a set where only some images reflect the current UI.
#
# Determinism is checked by running it twice: the second run should report
# every image as "same". A single run cannot tell a correct capture from one
# that differs every time. Past churn sources were generated passwords, a
# blinking text caret, and a leftover viewport size.
#
# Only meaningful on ONE machine. Font hinting, DPI and the Chrome version all
# affect the bytes, so regenerating elsewhere rewrites every file with no
# content change. Use `make check-images` for a check that works anywhere.
.PHONY: screenshots
screenshots: init ## Capture README screenshots. SHOT=<substr> limits the set.
	$(call hdr,"$@")
	@echo "NOTE: rendering is not reproducible across machines, nor across Chrome"
	@echo "      versions on one machine. After a browser update expect a few"
	@echo "      captures to change with no content change; the tell is the"
	@echo "      tolerated-noise list growing and its pixel counts rising."
	-$(KILL_SERVER)
	( cd www && pipenv run python -m http.server $(PORT) > /dev/null 2>&1 ) &
	sleep 2
	# -u keeps output unbuffered. Without it, piping to tee or a file makes
	# Python block-buffer stdout and the per-shot lines do not appear until
	# the run ends, which looks exactly like a hang.
	# CHECK=0 explicitly: the script reads CHECK from the environment, so an
	# exported CHECK=1 left over from a screenshots-check run would make this
	# target silently stop writing files. Stating the intent here means the
	# target decides, not whatever the shell happens to be carrying.
	PORT=$(PORT) CHECK=0 SHOT="$(SHOT)" pipenv run python3 -u tests/screenshots.py
	$(KILL_SERVER)

# NOTE: only meaningful on the machine that regenerates the images. Font
# hinting, DPI and the Chrome version all affect the bytes, so anywhere else
# every image reads as stale. Use check-images for a machine-independent check.
.PHONY: screenshots-check
screenshots-check: init ## Report stale screenshots. Reference machine only; writes nothing.
	$(call hdr,"$@")
	-$(KILL_SERVER)
	( cd www && pipenv run python -m http.server $(PORT) > /dev/null 2>&1 ) &
	sleep 2
	PORT=$(PORT) CHECK=1 SHOT="$(SHOT)" pipenv run python3 -u tests/screenshots.py
	$(KILL_SERVER)

# This is an example to build off of for debugging
browser-versions:
	$(call hdr,"$@")
	-google-chrome --version && chromedriver --version && chromium-browser --version

run-single-test: init lint | tests/test_pam.py
	$(call hdr,"$@")
	-google-chrome --version && chromedriver --version && chromium-browser --version
	pipenv run python3 --version
	PORT=$(PORT) pipenv run python3 -m pytest -k test_pam_setup tests/test_chrome.py

.PHONY: app-help
app-help: www/help/index.html www/help/quickstart.html www/help/security.html www/help/architecture.html www/help/history.html www/help/migration.html  ## generate the pam help

# requires sed 4.8 or later
www/help/index.html: Makefile README.md www/help/index.css \
		$(shell ls -1 www/help/*png) \
		$(shell ls -1 www/help/*jpg) \
		$(shell ls -1 www/icons/*/*svg)
	$(call hdr,"app-help")
	sed --version
	cp README.md tmp.md
	sed -i 's@<img src="www/help/@<img src="./@' tmp.md
	sed -i 's@<img src="www/icons/blue/@<img src="../icons/black/@' tmp.md
	sed -i "s/__VERSION__/$$(cat VERSION | tr -d ' \n')/g" tmp.md
	sed -i "s/__BOOTSTRAP_VERSION__/$(BS_VER)/g" tmp.md
	sed -i "s|__BUILD__|$$(git show -s --format=%ci $$(git rev-parse --short HEAD | tr -d ' \n'))|g" tmp.md
	sed -i "s/__GIT_COMMIT_ID__/$$(git rev-parse --short HEAD | tr -d ' \n')/g" tmp.md
	sed -i "s|__GIT_BRANCH__|$$(git rev-parse --abbrev-ref HEAD | tr -d ' \n')|g" tmp.md
	sed -i "s/<!-- PP: //g" tmp.md
	sed -i "s/ PP: -->//g" tmp.md
	sed -i 's|./docs/QUICKSTART.md|./quickstart.html|g' tmp.md
	sed -i 's|./docs/HISTORY.md|./history.html|g' tmp.md
	sed -i 's|./docs/MIGRATION.md|./migration.html|g' tmp.md
	# Markdown links into www/ resolve from the repo root on GitHub but from
	# www/help/ in the app, so www/js/lib.js must become ../js/lib.js.
	sed -i 's@](www/@](../@g' tmp.md
	cat tmp.md | grep -v '\[!\[Release\](' | grep -v '!\[Workflow\](' > tmp1.md
	mv tmp1.md tmp.md
	echo '' >> tmp.md
	echo '---' >> tmp.md
	echo '[&lt;- Back to PAM](../index.html)' >> tmp.md
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' | cat - tmp.md > tmp2.md && mv tmp2.md tmp.md
	pandoc -s --css index.css -s --metadata title='PAM - help' --html-q-tags -o $@ tmp.md
	rm -f tmp*.md

www/help/quickstart.html: Makefile docs/QUICKSTART.md www/help/index.css
	$(call hdr,"quickstart")
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' > tmp_doc.md
	cat docs/QUICKSTART.md >> tmp_doc.md
	pandoc -s --css index.css -s --metadata title='PAM - Quick Start' --html-q-tags -o $@ tmp_doc.md
	rm -f tmp_doc.md

www/help/security.html: Makefile SECURITY.md www/help/index.css
	$(call hdr,"security")
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' > tmp_doc.md
	cat SECURITY.md >> tmp_doc.md
	# SECURITY.md sits at the repo root, so its links are written for GitHub.
	sed -i 's|./docs/MIGRATION.md|./migration.html|g' tmp_doc.md
	pandoc -s --css index.css -s --metadata title='PAM - Security' --html-q-tags -o $@ tmp_doc.md
	rm -f tmp_doc.md

www/help/architecture.html: Makefile docs/ARCHITECTURE.md www/help/index.css
	$(call hdr,"architecture")
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' > tmp_doc.md
	cat docs/ARCHITECTURE.md >> tmp_doc.md
	pandoc -s --css index.css -s --metadata title='PAM - Architecture' --html-q-tags -o $@ tmp_doc.md
	rm -f tmp_doc.md

www/help/history.html: Makefile docs/HISTORY.md www/help/index.css
	$(call hdr,"history")
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' > tmp_doc.md
	cat docs/HISTORY.md >> tmp_doc.md
	pandoc -s --css index.css -s --metadata title='PAM - History' --html-q-tags -o $@ tmp_doc.md
	rm -f tmp_doc.md

www/help/migration.html: Makefile docs/MIGRATION.md www/help/index.css
	$(call hdr,"migration")
	printf '[&lt;- Back to PAM](../index.html)\n\n---\n\n' > tmp_doc.md
	cat docs/MIGRATION.md >> tmp_doc.md
	pandoc -s --css index.css -s --metadata title='PAM - Migration' --html-q-tags -o $@ tmp_doc.md
	rm -f tmp_doc.md

SRC_FILES := VERSION README.md \
		www/index.html www/help/index.css \
		$(shell find www/js -type f -name '*.js' | grep -v version.js) \
		$(shell find www/help -type f)

.PHONY: app-version
app-version: www/js/version.js	## update the version in the source code

# Written to a temporary file and moved into place, so the module is never
# visible half-written.
#
# The recipe truncates with '>' and then appends six times. A browser fetching
# /js/version.js during that window gets a partial module and every import of
# it fails — which matters now that `make test` and `make screenshots` can run
# concurrently on different ports, since both may trigger this rule. mv within
# a directory is atomic on POSIX: a reader sees either the old file or the new
# one, never a partial.
www/js/version.js: Makefile $(SRC_FILES)
	$(call hdr,"$@")
	echo '// DO NOT DELETE!' > $@.tmp
	echo '// This file is automatically generated by make.' >> $@.tmp
	echo "export const VERSION = '$$(cat VERSION | tr -d ' \n')'" >> $@.tmp
	echo "export const BOOTSTRAP_VERSION = '$(BS_VER)'" >> $@.tmp
	echo $$(git rev-parse --short HEAD | \
		tr -d '\n' | \
		xargs -I{} echo "export const COMMIT_ID = '{}'" ) >> $@.tmp
	echo $$(git show -s --format=%ci $$(git rev-parse --short HEAD | tr -d ' \n')) | \
		xargs -I{} echo "export const COMMIT_DATE = '{}'" >>$@.tmp
	echo $$(git rev-parse --abbrev-ref HEAD) | \
		xargs -I{} echo "export const COMMIT_BRANCH = '{}'" >>$@.tmp
	mv $@.tmp $@
	@cat -n $@

.PHONY: web
# ---------------------------------------------------------------------------
# Releases
#
# A release is the pam-www.tar that `make web` builds and that is deployed
# by hand to https://jlinoff.github.io/pam/www. The deploy is manual on
# purpose: only full releases go live, and no stored credential (token or
# deploy key) exists that could write to the site serving the app.
#
# web-guard runs first and refuses to build unless:
#   1. the working tree is clean (git status --porcelain is empty), so the
#      tarball is exactly one commit, not local edits on top of it;
#   2. HEAD carries the tag v$(VERSION), so the version stamped into the
#      app and help matches the tag, and a forgotten bump or tag is caught.
# Generated files are gitignored, so building does not dirty the tree.
#
# FORCE=1 skips the checks, for a build that will NOT be deployed: a local
# test build, or CI, which runs `make web FORCE=1` on untagged commits.
#
# web also depends on bs: without it a fresh clone produced a tarball with
# no Bootstrap, and index.html loads it.
#
# Release procedure:
#   1. on a branch: bump VERSION, add docs/release-notes/vX.Y.Z.md; merge
#   2. git switch main && git pull
#   3. git tag vX.Y.Z && git push origin vX.Y.Z
#   4. make all             # clean, build, test, web
#   5. deploy, replacing rather than extracting over the old copy, so files
#      removed from the build show up in git status as deletions:
#        cd <your jlinoff.github.io checkout>
#        rm -rf pam/www && tar xf <your pam checkout>/pam-www.tar
#        git add -A pam && git status    # review, then commit and push
# ---------------------------------------------------------------------------
.PHONY: web-guard
web-guard:
ifeq ($(FORCE),1)
	@printf '\033[33;1mWARNING: FORCE=1: release checks skipped; do not deploy this build\033[0m\n'
else
	@if [ -n "$$(git status --porcelain)" ]; then \
		printf '\033[31;1mERROR: working tree is not clean; commit or stash first (FORCE=1 for a test build)\033[0m\n'; \
		git status --short; exit 1; fi
	@tag="v$$(tr -d ' \n' < VERSION)"; \
	if ! git tag --points-at HEAD | grep -qx "$$tag"; then \
		printf '\033[31;1mERROR: HEAD is not tagged %s (from VERSION); tag the release first (FORCE=1 for a test build)\033[0m\n' "$$tag"; \
		printf '  tags on HEAD: %s\n' "$$(git tag --points-at HEAD | tr '\n' ' ')"; exit 1; fi
	@printf '\033[32;1mrelease checks passed: clean tree, HEAD is v%s\033[0m\n' "$$(tr -d ' \n' < VERSION)"
endif

web: web-guard bs app-help app-version  ## create a web release in pam-www.tar (FORCE=1 skips release checks)
	$(call hdr,"$@")
	@-rm -rf web pam-www.tar pam
	mkdir -p web/pam
	cp -r www web/pam/www
	rm -rf web/pam/www/.venv
	find web -type f -name '*~' -delete
	find web -type d -exec chmod 755 {} +
	find web -type f -exec chmod 644 {} +
	@cd web && COPYFILE_DISABLE=1 tar Jcf ../pam-www.tar pam
	@ls -l pam-www.tar

.PHONY: web-min
web-min: app-help app-version  ## (EXPERIMENTAL) create a minimized web release in pam-www-min.tar
	$(call hdr,"$@")
	@-rm -rf web-min pam-www-min.tar pam
	mkdir -p web-min/pam
	cp -r www web-min/pam/www
	node --version
	minify --version
	for js in $$(ls -1 web-min/pam/www/js/*.js) ; do \
		mjs=$$(echo "$$js" | sed -e 's/\.js/.min.js/') ; \
		printf "\033[35;1mminify $$js\033[0m\n" ; \
		minify "$$js" > "$$mjs" ; \
		rm "$$js" ; \
		mv "$$mjs" "$$js" ; \
	done
	rm -rf web-min/pam/www/.venv
	@find web-min -type f -name '*~' -delete
	@cd web-min && tar Jcf ../pam-www-min.tar pam
	@ls -l pam-www-min.tar

.PHONY: zip
zip:  project.zip  ## Make the project.zip file from git repo contents.

GIT_SRC_FILES := $(shell git ls-files)
project.zip: $(GIT_SRC_FILES)
	zip "$@" $(GIT_SRC_FILES)

.PHONY: webtest
webtest:  ## Serve the pam-vault-diff.html web tool on localhost.
	./scripts/webtest.sh www/index.html

# could replace
#   awk -F'##' '{printf("%-16s %s\n",$1,$2)}'
# with
#   column -t -s '##'
# the commands below if a recent version column was easily available
# on all interesting platforms.
# unfortunately ubuntu only provides the ancient BSD version.
# ref: https://bugs.launchpad.net/ubuntu/+source/util-linux/+bug/1705437
.PHONY: help
help:  ## this help message
	$(call hdr,"$@")
	@printf "\n\033[35;1m%s\n" "Targets"
	@grep -E '^[^.[:space:]][^[:space:]]*:.*[[:space:]]##' $(MAKEFILE_LIST) 2>/dev/null | \
		grep -E -v '^ *#' | \
		grep -E -v "egrep|sort|sed|MAKEFILE" | \
		sed -e 's/:[[:space:]].*##/##/' -e 's/^[^:#]*://' | \
		awk -F'##' '{printf("%-18s %s\n",$$1,$$2)}' | \
		sort -f | \
		sed -e 's@^@   @'
	@printf "\n\033[35;1m%s\n" "Variables"
	@printf '   BOOTSTRAP : %s\n' $(BS_DIST)
	@printf '   DST       : %s\n' $(DST)
	@printf '   PORT      : %s\n' $(PORT)
	@printf "\033[0m\n"
