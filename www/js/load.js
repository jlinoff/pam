// Load file.
import { xmk, xget, xgetn, enableFunctionChaining } from './lib.js'
import { status, statusBlip } from './status.js'
import { icon, clog, mkPopupModalDlg, mkPopupModalDlgButton, setDarkLightTheme, unknownKeysJSON, escapeHtml } from './utils.js'
import { clearRecords, deleteRecord, findRecord, insertRecord, mkRecord, RECORD_KEYS, setRecordUnknownKeys } from './record.js'
import { mkRecordField, enableBreachCheckButtons, FIELD_KEYS, setFieldUnknownKeys } from './field.js'
import { menuPrefsDlg, resetPrefs, addDefaultRecordFields } from './prefs.js'
import { decrypt } from './crypt.js'
import { verifyIntegrity, INTEGRITY_FAILED, INTEGRITY_ABSENT } from './integrity.js'
import { mkLoadSavePassword, setFilePass } from './password.js'
import { enablePrinting } from './print.js'
import { enableSaveFile } from './save.js'
import { enableRawJSONEdit } from './raw.js'
import { setAboutFileInfo } from './about.js'
import { searchRecords } from './search.js'
import { updateHtmlRenderingIndicator, updateFilePassCacheIndicator, updatePasswordSearchIndicator, updateBreachCheckIndicator } from './main.js'
import { scheduleVaultStatsRefresh } from './vault-ui.js'
import { stripInactiveMarker } from './vault.js'
import { VALID_FIELD_TYPES } from './prefs-model.js'

// load a file
export function menuLoadDlg() {
    let body = xmk('span')
        .xAppendChild(
            xmk('p')
                .xInnerHTML('Normally you simply click the "Load" button to load from a file but there are four special cases that allow you to load from other sources:'),
            xmk('ol').xAppend(
                xmk('li').xAppend(
                    xmk('button')
                        .xClass('btn', 'btn-sm', 'btn-secondary', 'p-1', 'ms-2')
                        .xAttrs({'type': 'button'})
                        .xStyle({'margin-bottom': '3px'})
                        .xAddEventListener('click', (event) => {setTimeout(() => loadExampleRecords(event), 500)})
                        .xInnerHTML('Load Example Records'),
                ),
                xmk('li').xAppend(
                    xmk('button')
                        .xClass('btn', 'btn-sm', 'btn-secondary', 'p-1', 'ms-2')
                        .xStyle({'margin-bottom': '3px'})
                        .xAttrs({'type': 'button'})
                        .xAddEventListener('click', (event) => loadExampleRecipe(event))
                        .xInnerHTML('Load Example Recipes'),
                ),
                xmk('li').xAppend(
                    xmk('button')
                        .xClass('btn', 'btn-sm', 'btn-secondary', 'p-1', 'ms-2')
                        .xStyle({'margin-bottom': '3px'})
                        .xAttrs({'type': 'button'})
                        .xAddEventListener('click', (event) => loadUrl(event))
                        .xInnerHTML('Load Records from URL'),
                ),
                xmk('li').xAppend(
                    xmk('button')
                        .xClass('btn', 'btn-sm', 'btn-secondary', 'p-1', 'ms-2')
                        .xStyle({'margin-bottom': '3px'})
                        .xAttrs({'type': 'button'})
                        .xAddEventListener('click', (event) => loadClipboardContent(event))
                        .xInnerHTML('Paste Records from Clipboard'),
                ),
            ),
            xmk('p')
                .xInnerHTML('Enter a password if the PAM records file was encrypted.'),
            xmk('form').xClass('container').xAppend(
                xmk('div').xClass('row').xId('load-password-row').xAppend(
                    xmk('div').xClass('col-12', 'overflow-auto').xAppend(
                        xmk('label').xClass('col-form-label').xInnerHTML('Password')
                    ),
                    xmk('div').xClass('col-12', 'overflow-auto').xAppend(
                        mkLoadSavePassword('x-load-password')
                    ),
                )
            )
        )
    let b1 = mkPopupModalDlgButton('Close',
                                   'btn-secondary',
                                   'close the dialogue with no changes',
                                   (el) => {
                                       return true
                                   })
    let b2 = xmk('span').xAppendChild(
        mkPopupModalDlgButton('Load',
                              'btn-primary',
                              'load using the password',
                              (el) => {
                                  let password = el.xGet('#x-load-password').value.trim()
                                  let input = document.body.xGet('#x-load-file-select-input')
                                  setFilePass(password)
                                  input.focus()
                                  input.click()
                                  return true
                              }),

        xmk('input') // system file selection dialogue
            .xId('x-load-file-select-input')
            .xAttr('type', 'file')
            .xAttr('value', '')
            .xAttr('accept', '.js,.pam,.txt')
            .xStyle({display: 'none'})
            .xAddEventListener('change', (event1)=> {
                let password = document.body.xGet('#x-load-password').value.trim()
                setFilePass(password)
                const fileList = event1.target.files
                if (fileList.length === 1) {
                    var file = fileList[0]
                    const reader = new FileReader()
                    reader.addEventListener('load', (event2) => {
                        const text = event2.target.result
                        let type = file.type ? file.type : '???'
                        statusBlip(`loaded ${text.length} bytes from: "${file.name}" (${type}).`)
                    })
                    reader.readAsText(file)
                    reader.onload = (event3) => {
                        let content = event3.target.result
                        const filename = file.name
                        let password = document.body.xGet('#x-load-password').value.trim()
                        loadFileContent(filename, password, content)
                    }
                }
            }),
    )
    let e = mkPopupModalDlg('menuLoadDlg', 'Load Records From File', body, b1, b2)
    return e
}

function closeDlg() {
    let dlg = document.getElementById('menuLoadDlg')
    let buttons = dlg.getElementsByTagName('button')
    let closeButton = null
    for (let button of buttons) {
        if (button.innerHTML.trim() === 'Close') {
            closeButton = button
            break
        }
    }
    if (closeButton) {
        closeButton.click()
    }
    enablePrinting()
}

function loadClipboardContent() {
    navigator.clipboard.readText()
        .then( (content) => {
            if (content.length > 0) {
                let size = content.length
                if (content[0] === '{') {
                    // This file is plain json, it is not encrypted
                    statusBlip(`content not encrypted (${size}B)`)
                    loadCallback(content)
                }  else {
                    statusBlip(`content encrypted (${size}B)`)
                    let password = document.body.xGet('#x-load-password').value.trim()
                    decrypt(password, content, loadCallback, invalidPasswordCallback)
                }
                closeDlg()
            } else {
                const msg = `clipboard is empty`
                statusBlip(msg)
                alert(msg)
            }
        })
        .catch ( (error) => {
            const msg = `internal error:\nnavigator.clipboard.readText() exception:\n${error}`
            statusBlip(msg)
            alert(msg)
        })
}

function loadUrlContent(url) {
    clog(`loadingUrlContent: ${url}`)
    fetch(url, {cache: 'reload'})
        .then((response) => {
            return response.text()
        })
        .then((content) => {
            let size = content.length
            if (content[0] === '{') {
                // This file is plain json, it is not encrypted
                statusBlip(`not encrypted ${url} (${size}B)`)
                loadCallback(content)
            }  else {
                statusBlip(`encrypted ${url} (${size}B)`)
                let password = document.body.xGet('#x-load-password').value.trim()
                decrypt(password, content, loadCallback, invalidPasswordCallback)
            }
            closeDlg()
        })
        .catch((error) => {
            alert(`failed to load ${url}: ${error.message}`)
            clog(`ERROR: ${error.message}`)
        })
}

// Validate that a URL uses an acceptable protocol for loading.
// Only http:// and https:// are permitted — javascript: and data: URIs
// are explicitly rejected to prevent XSS via the URL load path (SEC-007).
/**
 * Validate that a URL is safe to load from.
 *
 * Only https:// and http:// protocols are accepted. javascript:, data:, ftp:,
 * and all other URI schemes are rejected to prevent XSS via the URL load path (SEC-007).
 *
 * @param {string} url - The URL to validate.
 * @returns {boolean} True if the URL is safe to load, false otherwise.
 */
export function isValidLoadUrl(url) {
    if (!url || url.length === 0) {
        return false
    }
    return url.startsWith('https://') || url.startsWith('http://')
}

function loadUrl() {
    let url = prompt('URL:').trim()
    if (isValidLoadUrl(url)) {
        loadUrlContent(url)
    } else {
        alert(`WARNING: invalid url specified: "${url}"\nOnly https:// and http:// URLs are permitted.`)
    }
}

// The type to use for a field whose stored type is missing or damaged.
//
// Records created long ago, imported, or edited by hand can have fields
// with no type. Earlier versions never checked: they put the missing type
// into the page as the text "undefined" (or "null"), and the next save
// wrote that string into the file. Such fields behaved as plain text, so
// nobody noticed. v2.5.4 mistook them for field types from a newer
// version and made them read-only.
//
// Returns the stored type unchanged when it is usable. Otherwise returns
// 'textarea' if the value has line breaks (so editing cannot lose them)
// and 'text' if not, which is how earlier versions displayed and edited
// these fields. The repaired type is written back on the next save.
export function repairLegacyFieldType(type, value) {
    if (typeof type === 'string' && type !== '' && type !== 'undefined' && type !== 'null') {
        return type
    }
    return String(value ?? '').includes('\n') ? 'textarea' : 'text'
}

// The URL of a file in www/examples/, resolved against the page's own
// address. new URL() drops the page's query string and #fragment; the old
// code took everything up to the last '/' in window.location.href, so a
// link with a '/' in its query or fragment loaded from the wrong place and
// put text from the link into the status line (CodeQL js/xss, alert 16).
export function exampleUrl(name) {
    return new URL(`examples/${name}`, document.baseURI).href
}

function loadExampleRecords(event) {
    let url = exampleUrl('example.txt')
    if (confirm(`Do you really want to load the example from\n${url}?`) !== true) {
        return
    }
    loadUrlContent(url)
}

function loadExampleRecipe(event) {
    let url = exampleUrl('recipes.txt')
    if (confirm(`Do you really want to load the example from\n${url}?`) !== true) {
        return
    }
    loadUrlContent(url)
}

// Load the file content
function loadFileContent(filename, password, content) {
    window.prefs.fileName = filename
    document.body.xGet('#x-save-filename').value = filename
    document.body.xGet('#x-save-password').value = password
    let size = content.length
    if (content[0] === '{') {
        // This file is plain json, it is not encrypted
        statusBlip(`not encrypted ${filename} (${size}B)`)
        loadCallback(content)
    } else {
        statusBlip(`encrypted ${filename} (${size}B)`)
        decrypt(password, content, loadCallback, invalidPasswordCallback)
    }
}

// Load the data.
export function loadCallback(text) {
    if (!text || text.length === 0 ) {
        return
    }
    // at this point text will be a javascript string.
    let json = null
    try {
        json = JSON.parse(text)
    } catch(exc) {
        // A wrong password lands here, not on the decryption error path.
        //
        // AES-CBC has no authentication tag, so a wrong key produces random
        // bytes. PKCS#7 padding rejects them about 255 times in 256; the once
        // it does not, TextDecoder passes the garbage through and JSON.parse
        // fails here. The old message blamed the file. Say both, since from
        // this point the two are genuinely indistinguishable.
        alert('Could not read this file.\n\n' +
              'The password may be wrong, or the file may be damaged.\n\n' +
              `${exc}`)
        return
    }

    // Content integrity (item 9a). Verified before any of it is applied:
    // prefs are applied a few lines below, and applying preferences from a
    // file that has been tampered with is the one thing worth avoiding here.
    // Note the two-argument .then(): the rejection handler covers
    // verifyIntegrity() ONLY.
    //
    // The obvious shape — .then(result => { ...; applyLoadedContent(json) })
    // .catch(...) — puts applyLoadedContent inside the same catch, so any
    // error raised while LOADING is reported as an integrity failure. That
    // shipped briefly and reported a date-parsing RangeError as "this file has
    // been modified since it was saved", which is both wrong and alarming.
    // Applying the content is a separate step and gets its own link.
    verifyIntegrity(json).then(
        (result) => {
            if (result.status === INTEGRITY_FAILED) {
                clog(`integrity: expected ${result.expected}, computed ${result.actual}`)
                alert('WARNING: this file has been modified since it was saved.\n\n' +
                      'Its contents do not match the integrity digest recorded ' +
                      'inside it. The file may have been tampered with, or ' +
                      'damaged in storage or transfer.\n\n' +
                      'It was NOT loaded.')
                return false
            }
            if (result.status === INTEGRITY_ABSENT) {
                // Files written before v2.5.0 carry no digest. That is normal
                // and must stay silent in the UI, or every older vault nags.
                clog('integrity: no digest in this file (written before v2.5.0)')
            }
            return true
        },
        (exc) => {
            // A failure to CHECK is not a failure of the check. Say so rather
            // than implying the file is bad, and do not load: an unverified
            // vault should not be applied silently.
            clog(`integrity check failed to run: ${exc}`)
            alert(`Could not verify this file's integrity.\n\n${exc}\n\n` +
                  'It was NOT loaded.')
            return false
        }
    ).then((verified) => {
        if (verified) {
            applyLoadedContent(json)
        }
    })
}

/**
 * Apply a vault that has passed its integrity check.
 *
 * Split out of loadCallback() so the check can gate it. Everything below this
 * point is the original body, unchanged.
 *
 * @param {Object} json - the parsed, verified vault
 */
function applyLoadedContent(json) {
    if (window.prefs.clearBeforeLoad) {
        clearRecords()
        resetPrefs()
    }
    if ( 'prefs' in json) {
        resetPrefs()  // make sure newer prefs are present
        for (const [key, value] of Object.entries(json.prefs)) {
            window.prefs[key] = value
        }
        let oldMenuPrefsDlg = document.body.xGet('#menuPrefsDlg')
        let newMenuPrefsDlg = menuPrefsDlg() // make the new menuPrefsDlg
        oldMenuPrefsDlg.replaceWith(newMenuPrefsDlg)
        addDefaultRecordFields()

        // BUG-002: Re-store the password under the strategy now specified by the
        // loaded file.  setFilePass() was called earlier (before loadCallback ran)
        // using whatever strategy was active at that moment — typically 'session'
        // (the compiled-in default) — which may differ from the filePassCache pref
        // embedded in the file.  Now that window.prefs.filePassCache reflects the
        // file's intent, call setFilePass() again so the password lands in the
        // correct storage bucket.
        //
        // Also persist the file's strategy as the per-device preference so that
        // subsequent launches (especially PWA relaunches on iOS Safari, where
        // sessionStorage is wiped) use the same bucket.  This mirrors what the
        // prefs UI does when the user changes the strategy manually.
        if ('filePassCache' in json.prefs) {
            const loadPasswordEl = document.body.xGet('#x-load-password')
            const currentPassword = loadPasswordEl ? loadPasswordEl.value.trim() : ''
            if (currentPassword) {
                setFilePass(currentPassword)  // re-store in the correct bucket
            }
            localStorage.setItem('pamCacheStrategy', window.prefs.filePassCache)
        }
    }

    let warned = 0
    let unknownTypes = new Set()  // field types from a newer version of PAM
    let repairedTypes = 0         // fields with a missing or damaged type
    let numActive = 0
    let numInactive = 0
    for (let i=0; i<json.records.length; i++) {
        let row = json.records[i]
        // Files saved before v2.5.4 stored the on-screen *INACTIVE* marker
        // in the titles of records deactivated in that session. The
        // record's active flag already carries that information.
        let title = stripInactiveMarker(row.title)
        if (findRecord(title)) {
            switch (window.prefs.loadDupStrategy) {
            case 'ignore':
                // ignore the duplicate.
                continue
                break
            case 'replace':
                // replace the duplicate record with one just loaded.
                deleteRecord(title)
                break
            case 'allow':
                // allow duplicates to co-exist
                // generate a unique suffix for to the title.
                let provisional = title + ' Clone'
                let idx = 0
                while (findRecord(provisional)) {
                    idx++
                    provisional = `${title} Clone${idx}`
                }
                title = provisional
                break
            default:
                // clearBeforeLoad makes this unnecesary but it is optional.
                if (!warned) {
                    // only warn once
                    alert('WARNING: internal state error ' +
                          `invalid loadDupStrategy "${window.prefs.loadDupStrategy}"\n` +
                          'Duplicates will be ignored')
                }
                warned++
                continue
            }
        }

        // Create the record.
        // It is a very simple record that is basically an array of
        // fields with a few properties.
        let recordFields = []

        // Add data fields to the record.
        // Each field is converted to DOM objects so there is only
        // a single source of truth for the data.
        for (let j=0; j<row.fields.length; j++ ) {
            let field = row.fields[j]
            let type = repairLegacyFieldType(field.type, field.value)
            if (type !== field.type) {
                repairedTypes++
            } else if (!VALID_FIELD_TYPES.hasOwnProperty(type)) {
                unknownTypes.add(type)
            }
            // Keys this version does not manage (written by a newer version,
            // or by hand) are kept and written back unchanged on save.
            recordFields.push( setFieldUnknownKeys(
                mkRecordField(field.name, type, field.value),
                unknownKeysJSON(field, FIELD_KEYS)) )
        }

        // Create the record in the DOM.
        // All of the necessary information is embedded in the DOM.
        if ( !row.hasOwnProperty('active') ) {
            row.active = true
        }
        if (row.active) {
            numActive += 1
        } else {
            numInactive += 1
        }

        if ( !row.hasOwnProperty('created') ) {
            // Use a bogus date so that folks will know it is a placeholder
            row.created = new Date('1999-01-01T00:00:00Z').toISOString()
        }

        let newRecord = setRecordUnknownKeys(
            mkRecord(title, row.active, row.created, ...recordFields),
            unknownKeysJSON(row, RECORD_KEYS))
        insertRecord(newRecord, title);
    }
    enablePrinting()
    enableSaveFile()
    enableRawJSONEdit()
    let now = new Date()
    // date-saved is not guaranteed. It is absent from hand-written files and
    // from fixtures, and `new Date(undefined)` yields an Invalid Date whose
    // getTime() is NaN — which then propagates into date formatting and throws
    // RangeError: Invalid time value. That threw before this guard existed;
    // it went unnoticed because it happens after the records are inserted, so
    // the load appears to have worked and the exception is swallowed by the
    // event handler.
    let thenDateString = json.meta ? json.meta['date-saved'] : null
    let thenDate = thenDateString ? new Date(thenDateString) : null
    let haveThen = thenDate !== null && !isNaN(thenDate.getTime())
    let elapsed = haveThen ? now.getTime() - thenDate.getTime() : null
    let fet = haveThen ? formatTimeElapsed(elapsed) : 'unknown'
    window.prefs.lastUpdated = now.toISOString()  // for use in reporting
    setDarkLightTheme(window.prefs.themeName)
    updateHtmlRenderingIndicator()   // SEC-001: reflect loaded prefs in toolbar
    updateFilePassCacheIndicator()   // SEC-002: reflect loaded prefs in toolbar
    updatePasswordSearchIndicator()  // reflect loaded prefs in toolbar
    updateBreachCheckIndicator()     // a loaded file carries this preference too
    enableBreachCheckButtons()       // and the per-field buttons on existing rows
    scheduleVaultStatsRefresh()      // recompute reuse and fingerprint for the new vault
    // toISOString() on an Invalid Date throws RangeError, which is what the
    // missing date-saved above actually tripped. Only report the line when
    // there is a date to report.
    let lastUpdatedLine = ''
    if (haveThen) {
        lastUpdatedLine = `<br>Records were last updated on ` +
                          `${thenDate.toISOString()} (${fet}).`
    }
    // Fields of a type this version does not know are kept exactly as
    // loaded and saved back unchanged, but cannot be edited here (see
    // mkRecordEditField). Say so once, and leave the message up.
    // Fields whose type was missing or damaged were repaired above. The
    // repair reaches the file only when it is saved, so say so.
    let repairedLine = ''
    if (repairedTypes > 0) {
        let fields = repairedTypes === 1 ? '1 field' : `${repairedTypes} fields`
        repairedLine = `<br>Repaired ${fields} with a missing field type ` +
                       '(now text or textarea). Save the file to keep the repair.'
        status(`repaired ${fields} with a missing type; save to keep`)
    }
    let unknownTypesLine = ''
    if (unknownTypes.size > 0) {
        let names = Array.from(unknownTypes, (t) => `"${String(t)}"`).join(', ')
        // The About text is HTML, so escape there; status() shows text.
        unknownTypesLine = `<br>This vault has ${escapeHtml(names)} fields from a ` +
                           'newer version of PAM. They are kept unchanged but ' +
                           'cannot be edited in this version.'
        // Short enough to stay on one line in the footer; the About
        // dialogue has the full sentence.
        status(`newer field types kept read-only: ${names}`)
    }
    setAboutFileInfo(
        `Loaded ${numActive} active and ${numInactive} inactive records ` +
        `on ${now.toISOString()}.${lastUpdatedLine}${repairedLine}${unknownTypesLine}`)
    searchRecords('.')
}

function invalidPasswordCallback(error) {
    clog('function: invalidPasswordCallback')
    alert(error)
    clog(error)

    // Popup the Load dialogue to allow a retry
    let menuButton = document.body.xGet('#menu')
    menuButton.click()
    let menuItems = menuButton.parentElement.xGetN('li')
    for (let i in menuItems) {
        //menuItems.forEach( (e) => {
        let e = menuItems[i]
        let button = e.xGet('button')
        if (button) { // dividers have no buttons
            let target = button.getAttribute('data-bs-target')
            if (target === '#menuLoadDlg') {
                button.click()
                break
            }
        }
    }
}

// Format time elapsed.
// More human readable than simply reporting seconds or milli-seconds or days.
// The output looks something like:
// 1 day, 10 seconds
// 3 days, 1 hour, 5 minutes
// It pluralizes values for day, hour, minute, and second that are greater than one.
// It ignores zero values for day, hour, minute, second.
/**
 * Format a duration in milliseconds as a human-readable string.
 *
 * Returns a comma-separated list of the largest non-zero time units.
 * Returns '0 seconds' for zero or sub-second input.
 *
 * @param {number} ms - Duration in milliseconds.
 * @returns {string} Human-readable duration, e.g. '1 day, 2 hours, 3 minutes, 4 seconds'.
 *
 * @example
 * formatTimeElapsed(0)        // '0 seconds'
 * formatTimeElapsed(61000)    // '1 minute, 1 second'
 * formatTimeElapsed(86400000) // '1 day'
 */
export function formatTimeElapsed(ms) {
    let es = Math.floor(ms / 1000)
    let em = Math.floor(es / 60)
    let eh = Math.floor(em / 60)
    let ed = Math.floor(eh / 24)
    let teh = eh % 24
    let tem = em % 60
    let tes = es % 60
    let result = ''
    if (ed > 0) {
        result += `${ed} day`
        if (ed !== 1) { result += 's' }
    }
    if (teh > 0) {
        if (result.length) { result += ', ' }
        result += `${teh} hour`
        if (teh !== 1) { result += 's' }
    }
    if (tem > 0) {
        if (result.length) { result += ', ' }
        result += `${tem} minute`
        if (tem !== 1) { result += 's' }
    }
    if (tes > 0) {
        if (result.length) { result += ', ' }
        result += `${tes} second`
        if (tes !== 1) { result += 's' }
    }
    if (result.length === 0) {
        result = '0 seconds'
    }
    return result
}
