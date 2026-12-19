import { xmk, xget } from './lib.js'
import { statusBlip } from './status.js'
import { getRecordTitle } from './record.js'

let CACHED_SEARCH_VALUE = ''

// define search input element
export function mkSearchInputElement() {
    let e = xmk('input')
        .xId('search')
        .xClass('m-1', 'w-100')
        .xAttrs({
            'type': 'search',
            'title': 'search as you type',
            'placeholder': 'Search',
            'aria-label': 'Search'
        })
        .xAddEventListener('click', (event) => { searchRecords(event.target.value) })
        .xAddEventListener('input', (event) => { searchRecords(event.target.value) })
        .xAddEventListener('change', (event) => { searchRecords(event.target.value) })
        .xAddEventListener('paste', (event) => { searchRecords(event.target.value) })
    return e
}

function showRecord(accordionItem) {
    if (accordionItem.classList.contains('d-none')) {
        accordionItem.classList.remove('d-none')
    }
}

function hideRecord(accordionItem) {
    if (!accordionItem.classList.contains('d-none')) {
        accordionItem.classList.add('d-none')
    }
}

export function searchRecords(value) {
    if (!value) {
        // Allow the caller to use the last (cached) search value.
        value = CACHED_SEARCH_VALUE
    }
    if (value === '') {
        value = '.'
    }
    if (value === '.') {
        // This means means clear the old typed in search terms.
        clearSearch()
    }
    let regex = null
    try {
        regex = window.prefs.searchCaseInsensitive ? new RegExp(value, 'i') : new RegExp(value)
    } catch (exc) {
        // This can occur when a partial expression is being typed in.
        //alert(`ERROR: invalid search expression: "${value}"\nregexp:${exc}`)
        value = '.'
        regex = window.prefs.searchCaseInsensitive ? new RegExp(value, 'i') : new RegExp(value)
    }
    let recordsContainer = document.body.xGet('#records-accordion') // middle part of the document.
    let accordionItems = recordsContainer.xGetN('.accordion-item')
    let num = 0
    for (let i=0; i<accordionItems.length; i++) {
        let accordionItem = accordionItems[i]
        let button = accordionItem.xGet('.accordion-button')
        let title = getRecordTitle(button)
        let active = button.getAttribute('x-active') === 'true'
        let matched = false

        // ignore inactive records if the hide inactive records pref is set.
        if (active === false && window.prefs.hideInactiveRecords) {
            hideRecord(accordionItem)
            continue
        }

        // This record is a candidate for matching.
        // First try to match the title.
        if (title.match(regex) && window.prefs.searchRecordTitles) {
            matched = true
        } else {
            // title didn't match: search by field names
            if (!matched && window.prefs.searchRecordFieldNames) {
                let names = accordionItem.xGetN('.x-fld-name')
                for (let element of names) {
                    let name = element.textContent
                    if (name.match(regex)) {
                        matched = true
                        break
                    }
                }
            }

            // title and field name did not match: search by field values
            if (!matched && window.prefs.searchRecordFieldValues) {
                let values = accordionItem.xGetN('.x-fld-value')
                for (let element of values) {
                    let type = element.getAttribute('data-fld-type')
                    // Password values are excluded unless explicitly enabled.
                    //
                    // data-fld-raw-value holds the plaintext, so matching
                    // against it turns the search box into an oracle. The
                    // value never appears on screen, but the filter results
                    // and the record count answer a yes/no question about it
                    // on every keystroke, with nothing written to the screen,
                    // the clipboard, or a log.
                    //
                    // Because this search compiles the input as a regular
                    // expression, the oracle is a binary search rather than a
                    // linear walk: ^[a-m] halves the space in one query,
                    // ^..x probes a position, .{12} yields the length. Brief
                    // access to an unlocked vault is enough.
                    if (type === 'password' && !window.prefs.searchPasswordFieldValues) {
                        continue
                    }
                    let value = element.getAttribute('data-fld-raw-value')
                    if (value.match(regex)) {
                        matched = true
                        break
                    }
                }
            }
        }

        // Cleanup. If the record matched, display it otherwise hide it.
        if (matched) {
            num += 1
            showRecord(accordionItem)
        } else {
            hideRecord(accordionItem)
        }
    }
    xget('#x-num-records').xInnerHTML(num)
    CACHED_SEARCH_VALUE = value
}

export function clearSearch() {
    document.body.xGet('#search').value = ''
    CACHED_SEARCH_VALUE = ''
}

/**
 * Escape a string so it matches literally inside a regular expression.
 *
 * Record titles are arbitrary user text and are not unique. A title containing
 * `(`, `|`, `.` or `?` would otherwise change the meaning of a pattern built
 * from it — quietly matching the wrong records, which is the worst outcome for
 * a feature whose whole purpose is to help you find the right ones.
 *
 * @param {string} text
 * @returns {string} the text with every regex metacharacter escaped
 */
export function escapeRegExp(text) {
    return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Shown by the reports when selection is unavailable, so the explanation is
// written once beside the rule that causes it.
export const SELECTION_DISABLED_NOTE =
    'Selecting records from this report needs the ' +
    '<b>Search Record Titles</b> preference, which is currently off. ' +
    'Turn it on in Preferences \u2192 Search to make these entries clickable.'

/**
 * Whether records can be selected from a report at all.
 *
 * searchRecords() only compares against titles when this is set, so with it
 * off any pattern built from titles matches nothing.
 *
 * @returns {boolean}
 */
export function canSelectRecords() {
    return Boolean(window.prefs.searchRecordTitles)
}

/**
 * Filter the main window down to a named set of records.
 *
 * Used by the Reused Passwords and Breached Passwords reports so a finding can
 * be acted on rather than merely read. In a vault of a few hundred entries,
 * locating the records a report names is most of the work.
 *
 * The search box is POPULATED with the pattern rather than filtered behind the
 * user's back. An unexplained filtered list is worse than an odd-looking
 * search term: the state has a visible cause, it can be edited, and the
 * existing clear button undoes it.
 *
 * Titles are matched whole and case-sensitively, anchored, so selecting
 * `Google` does not also bring in `Google Cloud`.
 *
 * @param {Array<string>} titles - record titles to select
 * @returns {string} the search pattern that was applied
 */
export function selectRecordsByTitle(titles) {
    const unique = Array.from(new Set(titles.filter(Boolean)))
    if (unique.length === 0) {
        return ''
    }
    const pattern = '^(' + unique.map(escapeRegExp).join('|') + ')$'

    // searchRecords() only compares against titles when this is set. With it
    // off, the pattern below matches nothing and the records simply vanish —
    // a silent empty list with no explanation. Say so instead.
    if (!window.prefs.searchRecordTitles) {
        statusBlip('cannot select records: Search Record Titles is turned off')
        return ''
    }

    const box = document.body.xGet('#search')
    if (box) {
        box.value = pattern
    }
    searchRecords(pattern)
    return pattern
}
