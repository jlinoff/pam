// Password generation utilities.
import { xmk } from './lib.js'
import { statusBlip } from './status.js'
import { words } from './en_words.js'
import { icon, clog, setDarkLightTheme, copyTextToClipboard, mkPopupModalDlg, mkPopupModalDlgButton } from './utils.js'
import { checkPassword, structuralWeaknesses, REJECT, UNDETERMINED } from './breach.js'

export const ALPHA_LOWER = "abcdefghijklmnopqrstuvwxyz"
export const ALPHA_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
export const DEC_DIGITS = "0123456789"
export const HEX_DIGITS = "0123456789abcdef"
export const SPECIAL = "_-+!./#$%^"
export const ALPHABET = ALPHA_LOWER + ALPHA_UPPER + DEC_DIGITS + SPECIAL

/**
 * A uniformly distributed integer in [0, bound), from the CSPRNG.
 *
 * Two properties matter here, and neither is optional for generating
 * passwords.
 *
 * **Cryptographic source.** Math.random() is not one. V8 implements it with
 * xorshift128+, whose internal state is recoverable from a small number of
 * observed outputs — past and future values can then be derived. The password
 * generator displays several suggestions drawn from the same stream, so this
 * is not a theoretical concern.
 *
 * **No modulo bias.** Taking `random % bound` skews towards the low values
 * whenever bound does not divide the generator's range evenly. Values are
 * rejected and redrawn above the largest exact multiple instead. With a
 * 9,858-word list against a 32-bit range the bias would be tiny, but the
 * entropy figures in the README are stated on the assumption of a uniform
 * draw, and a rejection loop costs nothing.
 *
 * @param {number} bound - exclusive upper bound, must be positive
 * @returns {number} an integer in [0, bound)
 */
export function randomInt(bound) {
    if (!Number.isInteger(bound) || bound <= 0) {
        throw new RangeError(`randomInt bound must be a positive integer: ${bound}`)
    }
    const range = 0x100000000            // 2^32, the range of a Uint32
    const limit = Math.floor(range / bound) * bound
    const buffer = new Uint32Array(1)
    let value = limit
    while (value >= limit) {
        crypto.getRandomValues(buffer)
        value = buffer[0]
    }
    return value % bound
}

// Character classes, as breach.js's entropy estimate sees them.
const CHARACTER_CLASSES = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/]

// Draws per password before settling for the best candidate seen. With the
// default alphabet a draw is rejected about 2.2% of the time at length 30 and
// about 18% at length 16, so 100 consecutive rejections only happen when no
// candidate CAN pass: a length too short to clear the entropy floor, or an
// alphabet like hex at a length where its sequences are unavoidable. The
// limit keeps those cases from looping forever.
const MAX_GENERATION_ATTEMPTS = 100

function hasEveryClass(text, classes) {
    return classes.every(re => re.test(text))
}

function drawCharacters(length, alphabet, rand) {
    // rand() per character rather than one Uint8Array masked with
    // `% alphabet.length`: 256 is not a multiple of the 72-character
    // alphabet, so that mapping favoured the first 40 characters slightly.
    let result = ''
    for (let i = 0; i < length; i++) {
        result += alphabet.charAt(rand(alphabet.length))
    }
    return result
}

/**
 * Generate a cryptic password.
 *
 * Draws uniformly from the alphabet and rejects candidates that fail either
 * of two rules, drawing again until one passes:
 *
 * 1. PAM's own checker must accept it. The checker skips its pattern checks
 *    only above 180 estimated bits, and a 30-character password that happens
 *    to contain no symbol is estimated at 179 (30 x log2(62)), so about 26
 *    in a million default passwords were flagged by PAM as weak the moment
 *    it made them. At user-chosen shorter lengths the estimate is always
 *    under 180 and the rate was 0.1-0.2%. Found by the unit test below on
 *    `tCI9cQwvUtr1TImXzUrDlyKdQrrV1a`, rejected for the sequence "wvut".
 *
 * 2. It must contain every character class the alphabet offers, when the
 *    length allows. That removes the symbol-free case above at the default
 *    length, and means generated passwords meet the "must contain a digit
 *    and a symbol" rules many sites impose.
 *
 * Rejection sampling keeps the result uniform over the passwords that pass.
 * The cost is small: rule 2 removes 2.2% of 30-character strings, 0.03 bits
 * of 185; rule 1 removes a few thousandths of a bit more.
 *
 * If no candidate passes within MAX_GENERATION_ATTEMPTS, the last one that
 * satisfied rule 2 is returned (or the last one drawn), so a length too short
 * for the entropy floor still gets a password rather than a hang.
 *
 * @param {number} length - characters in the result
 * @param {string} alphabet - characters to draw from
 * @param {function(number): number} [rand=randomInt] - returns an integer in
 *     [0, bound); injectable so tests can feed known candidates
 * @returns {string}
 */
export function getCrypticPassword(length, alphabet, rand = randomInt) {
    if (length <= 0) {
        return ''
    }
    const required = CHARACTER_CLASSES.filter(re => re.test(alphabet))
    const enforceClasses = length >= required.length
    let candidate = ''
    let fallback = ''
    for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
        candidate = drawCharacters(length, alphabet, rand)
        if (enforceClasses && !hasEveryClass(candidate, required)) {
            continue
        }
        if (structuralWeaknesses(candidate).length === 0) {
            return candidate
        }
        fallback = candidate
    }
    return fallback || candidate
}

export function getRandomWord(minlen, maxlen) {
    // randomInt(), not Math.random(). The entropy claimed for a memorable
    // password — about 13.3 bits per word — assumes each word is an
    // independent uniform draw. Math.random() provides neither guarantee.
    var i = randomInt(words.length)
    var tries = 0
    let maxtries = 1000
    var word = words[i]
    while (tries < maxtries && (word.length < minlen || word.length > maxlen)) {
        i = randomInt(words.length)
        word = words[i]
        tries += 1
    }
    if (tries >= maxtries) {
        let msg = `ERROR: tries exceeded threshold of ${maxtries} in maxtries(${minlen},${maxlen})`
        clog(msg)
        statusBlip(msg)
        word = '?'
    }
    return word
}

export function getMemorablePassword(length) {
    let tries = 0
    let sep = window.prefs.memorablePasswordWordSeparator
    let minlen = window.prefs.memorablePasswordMinWordLength
    let maxlen = length
    let numwords = 0
    let maxwords = window.prefs.memorablePasswordMaxWords
    let minwords = window.prefs.memorablePasswordMinWords
    let maxtries = window.prefs.memorablePasswordMaxTries
    let result = ''
    while (result.length !== length && tries < maxtries) {
        result = window.prefs.memorablePasswordPrefix
        numwords = 0
        while (result.length < (length - window.prefs.memorablePasswordSuffix.length)) {
            numwords += 1
            let word = getRandomWord(minlen, maxlen)
            if (numwords > 1) {
                result += sep
            }
            result += word
            if (numwords > maxwords) {
                break
            }
        }
        result += window.prefs.memorablePasswordSuffix
        tries += 1
        if (numwords > maxwords || numwords < minwords) {
            result = '' // failed
        }
    }
    if (tries >= maxtries) {
        clog(`ERROR: tries exceeded threshold: ${maxtries}`)
        result = '???' + getCrypticPassword(length, HEX_DIGITS)
    }
    if (result.length !== length) {
        clog(`ERROR: length exceeded threshold: ${result.length}`)
        result = '???' + getCrypticPassword(length, HEX_DIGITS)
    }
    return result
}

function saveGeneratedPassword(event) {
    event.preventDefault() // very important
    let row = event.target.xGetParentWithClass('row')
    let e2 = row.xGet('.x-fld-value') // field value input
    let e1 = row.parentElement.xGet('.x-fld-value-length') // span
    e2.value = event.target.innerHTML
    if (!!e1) {
        // does not exist in the save dialogue
        e1.innerHTML = event.target.innerHTML.length
    }
}

// make the generate password dialogue for record fields and
// reuse it if it already exists
export function mkGeneratePasswordDlg(event) {
    let button = event.target.parentElement
    let row = button.xGetParentWithClass('row')
    // has it already been created?
    let genSection = row.xGet('.x-fld-pw-gen')
    if (!genSection) {
        // Create the generation section and add it.
        let topdiv = row.xGet('.x-fld-value-div')
        // The preference, not a hardcoded 20.
        //
        // This generator ignored passwordRangeLengthDefault entirely, so the
        // record editor produced 20-character passwords while the standalone
        // generator produced 30. With memorablePasswordMinWords at 5 that also
        // forced five words into twenty characters — hence suggestions like
        // dk/pvc/am/you/nearby — and it is the configuration measured as
        // failing about 3% of the time, returning "???" plus random hex when
        // the generator gives up.
        let len = window.prefs.passwordRangeLengthDefault || 20
        let cp0 = getCrypticPassword(len, ALPHABET)
        let num = 5 // number of memorable passwords
        let mbs = []
        // Create the memorable password buttons.
        for (let i=0; i<num; i++) {
            const pwd = getMemorablePassword(len)
            const rowElement = row
            let button = xmk('button')
                .xClass('btn', 'btn-secondary', 'border-dark', 'x-fld-pw-mp', 'm-2', 'font-monospace')
                .xAttrs({'title': 'click to save this memorable password'})
                .xInnerHTML(pwd)
                .xAddEventListener('click', (event) => { /* jshint ignore:line */
                    saveGeneratedPassword(event)
                })
            mbs.push(button)
        }
        topdiv.xAppend(
            // Close button.
            xmk('div').xClass('col-12', 'x-fld-pw-gen', 'mt-1').xAppend(
                xmk('hr'),
                xmk('button')
                    // btn-secondary and btn-sm, not btn-small.
                    //
                    // btn-small is Bootstrap 2; it does nothing in Bootstrap 5,
                    // and with no variant class this rendered as unstyled text
                    // on a dark background — a control that reads as a caption
                    // is a control users cannot find.
                    .xClass('btn', 'btn-secondary', 'btn-sm', 'border-dark', 'w-100')
                    .xAppend(
                        icon('bi-x-circle', 'close the section'),
                        xmk('span').xInnerHTML('&nbsp;Close Password Generator'))
                    .xAddEventListener('click', (event) => {
                        event.preventDefault() // very important
                        let row = button.xGetParentWithClass('row')
                        row.xGetN('.x-fld-pw-gen').forEach( (col) => {
                            col.classList.add('d-none')
                        })
                    }),
            ),
            // Cryptic and memorable password buttons.
            xmk('div').xClass('col-auto', 'x-fld-pw-gen').xAppend(
                xmk('p').xClass('m-1', 'fs-3').xInnerHTML('Password Generator'),
                xmk('p').xClass('m-1', 'fs-6').xInnerHTML('Click on the generated password to select it. ' +
                                                          'Click the Generate button or use the length slider ' +
                                                          'to generate new passwords. ' +
                                                          'Characteristics of the memorable passwords can be changed in the Preferences.'),
                xmk('p').xClass('m-1', 'fs-5').xInnerHTML('Cryptic Password'),
                xmk('button')
                    .xClass('btn', 'btn-secondary', 'border-dark', 'x-fld-pw-cp0', 'm-2', 'font-monospace')
                    .xAttrs({'title': 'click to save cryptic password'})
                    .xInnerHTML(cp0)
                    .xAddEventListener('click', (event) => {
                        saveGeneratedPassword(event)
                    }),
                xmk('p').xClass('fs-5').xInnerHTML('Memorable Passwords'),
                ...mbs,
            ),
            // Password length using range value.
            xmk('div').xClass('col-auto', 'x-fld-pw-gen').xAppend(
                xmk('span').xClass('fs-5').xInnerHTML('Length&nbsp;'),
                xmk('input')
                    .xClass('form-range', 'w-50')
                    .xAttrs({'type': 'range',
                             'value': len,
                             'title': 'password length',
                             'min': window.prefs.passwordRangeMinLength,
                             'max': window.prefs.passwordRangeMaxLength,
                            })
                    .xAddEventListener('focus', (event) => {
                        // Allow text to be selected in a draggable parent.
                        // Disable dragging.
                        let row = event.target.xGetParentWithClass('x-new-rec-fld')
                        if (!!row) {
                            row.setAttribute('draggable', false)
                        }
                    })
                    .xAddEventListener('blur', (event) => {
                        // Allow text to be selected in a draggable parent.
                        // Re-enable dragging.
                        let row = event.target.xGetParentWithClass('x-new-rec-fld')
                        if (!!row) {
                            row.setAttribute('draggable', true)
                        }
                    })
                    .xAddEventListener('input', (event) => {
                        let rlen = event.target.parentElement.xGet('.x-fld-pw-range-len')
                        let len = parseInt(event.target.value)
                        let row = button.xGetParentWithClass('row')
                        rlen.xInnerHTML(len)
                        row.xGet('.x-fld-pw-cp0').innerHTML = getCrypticPassword(len, ALPHABET)
                        row.xGetN('.x-fld-pw-mp').forEach( (e) => {
                            let pwd = getMemorablePassword(len)
                            e.innerHTML = pwd
                        })
                    }),
                xmk('span').xClass('fs-5').xInnerHTML('&nbsp;'),
                xmk('span').xClass('x-fld-pw-range-len', 'fs-5')
                    .xInnerHTML(window.prefs.passwordRangeLengthDefault)
            ),
            //xmk('hr'),
        )
    } else {
        // password dialogue already exists
        let row = button.xGetParentWithClass('row')
        let cols = row.xGetN('.x-fld-pw-gen')

        // The gear toggles. It used to only open.
        //
        // The old code was commented "toggle visibility" but read
        //     if (hidden) { show }
        // with no else, so a second click on the gear did nothing. That left
        // the Close button as the only way out, and the Close button did not
        // look like a button (see its classes below), so the section appeared
        // impossible to dismiss.
        //
        // Closing returns early: regenerating passwords for a section about to
        // be hidden is wasted work, and it would also throw away a suggestion
        // the user might have been reading.
        if (!cols[0].classList.contains('d-none')) {
            cols.forEach((col) => {
                col.classList.add('d-none')
            })
            return
        }

        let range = row.xGet('.x-fld-pw-range-len')
        let len = parseInt(range.innerHTML)
        let cp0Value = getCrypticPassword(len, ALPHABET)
        let cp0Button = row.xGet('.x-fld-pw-cp0')
        cp0Button.innerHTML = cp0Value
        row.xGetN('.x-fld-pw-mp').forEach( (e) => {
            e.innerHTML = getMemorablePassword(len)
        })
        cols.forEach((col) => {
            col.classList.remove('d-none')
        })
    }
    setDarkLightTheme(window.prefs.themeName) // fix the new DOM elements
}

// Make load/save password input for fields with clear and show/hide.
export function mkLoadSavePassword(xid) {
    return xmk('div').xClass('input-group').xAppend(
        xmk('input')
            .xId(xid)
            .xClass('form-control', 'x-fld-value', 'ps-1')
            .xAttrs({
                'type': 'password',
                'autocomplete': 'new-password',
                'value': getFilePass(),
            }),
        xmk('span').xClass('input-group-append').xAppend(
            xmk('button')
                .xClass('btn', 'btn-lg', 'px-0', 'ms-2')
                .xAttr('type', 'button')
                .xAddEventListener('click', (event) => {
                    let row = event.target.xGetParentWithClass('row')
                    row.xGet('input').value = ''
                })
                .xAppend(
                    icon('bi-x-circle', 'delete password')
                ),
            xmk('button')
                .xClass('btn', 'btn-lg', 'px-0', 'ms-2')
                .xAttr('type', 'button')
                .xAddEventListener('click', (event) => {
                    let button = event.target.parentElement
                    let row = event.target.xGetParentWithClass('row')
                    let input = row.xGet('input')
                    let icon = button.xGet('i')
                    let show = icon.classList.contains('bi-eye')
                    if (show) {
                        icon.classList.remove('bi-eye')
                        icon.classList.add('bi-eye-slash')
                        input.xAttr('type', 'text')
                    } else {
                        icon.classList.remove('bi-eye-slash')
                        icon.classList.add('bi-eye')
                        input.xAttr('type', 'password')
                    }
                })
                .xAppend(
                    icon('bi-eye', 'show/hide password name')
                ),
        ),
    )
}

// Put the password into local or session storage
export function setFilePass(password) {
    if ( password == null ) { /* jshint ignore:line */
        // Could potentially use: password = password ?? ''
        password = ''
    }
    switch (window.prefs.filePassCache) {
    case 'none':
        window.prefs.filePass = ''
        break
    case 'global':
        window.prefs.filePass = password
        break
    case 'local':
        localStorage.setItem('filePass', password)
        break
    case 'session':
        sessionStorage.setItem('filePass', password)
        break
    default:
        clog(`ERROR: internal error, invalid value "${window.prefs.filePassCache}"`)
        break
    }
}

// Get the password from local or session storage
export function getFilePass() {
    let password = ''
    switch (window.prefs.filePassCache) {
    case 'none':
        break
    case 'global':
        password = window.prefs.filePass
        break
    case 'local':
        password = localStorage.getItem('filePass')
        break
    case 'session':
        password = sessionStorage.getItem('filePass')
        break
    default:
        clog('ERROR: internal error, invalid value')
        break
    }
    if ( password == null ) { /* jshint ignore:line */
        password = ''
    }
    return password
}

// Clear the password from whichever storage the current strategy uses.
// Call this before switching strategies to avoid leaving stale passwords.
export function clearFilePass() {
    switch (window.prefs.filePassCache) {
    case 'local':
        localStorage.removeItem('filePass')
        break
    case 'session':
        sessionStorage.removeItem('filePass')
        break
    case 'global':
        window.prefs.filePass = ''
        break
    case 'none':
        break
    default:
        clog(`ERROR: internal error, invalid value "${window.prefs.filePassCache}"`)
        break
    }
}

// Show the main password generator modal.
export function showMainPasswordGeneratorDlg() {
    const dlg = document.getElementById('mainPasswordGeneratorDlg')
    const modal = bootstrap.Modal.getOrCreateInstance(dlg)
    refreshMainPasswordGeneratorDlg(dlg)
    modal.show()
}

// Regenerate the password options in the modal body.
function refreshMainPasswordGeneratorDlg(dlg, len) {
    const body = dlg.querySelector('.modal-body')
    body.innerHTML = ''
    if (!len) {
        len = window.prefs.passwordRangeLengthDefault || 20
    }
    const num = 5
    const cp0 = getCrypticPassword(len, ALPHABET)

    // Clipboard copy helper — copies text and shows a status blip
    function mkCopyButton(pwd) {
        return xmk('button')
            .xClass('btn', 'btn-secondary', 'border-dark', 'm-2', 'font-monospace')
            .xAttrs({'title': 'click to copy to clipboard'})
            .xAppend(
                icon('bi-clipboard', 'copy'),
                xmk('span').xClass('ms-2').xInnerHTML(pwd)
            )
            .xAddEventListener('click', (event) => {
                const pwd = event.currentTarget.querySelector('span').textContent
                copyTextToClipboard(pwd)
                statusBlip('Password copied to clipboard')
            })
    }

    // Breach check for one generated password.
    //
    // Worth having here for the MEMORABLE passwords specifically. A cryptic
    // 20-character password carries about 131 bits, so a corpus hit is
    // essentially impossible. Three words from a 9,858-word list carries about
    // 40 — and the local entropy estimate cannot see that, because it
    // multiplies length by alphabet size and has no notion of dictionary
    // words: it scores `std/creature/history` at 118 bits rather than 40.
    //
    // So for word-based passwords the corpus is the only check that can
    // object at all. On demand, one request per press: pressing Regenerate
    // sends nothing.
    function mkCheckButton(pwd) {
        const hidden = window.prefs.enablePasswordBreachCheck ? [] : ['d-none']
        return xmk('button')
            .xClass('btn', 'btn-lg', 'p-0', 'ms-1', 'x-gen-breach-check', ...hidden)
            .xAttrs({'type': 'button',
                     'title': 'check this password against known breaches'})
            .xAppend(icon('bi-shield-check', 'check for breaches'))
            .xAddEventListener('click', async (event) => {
                const button = event.currentTarget
                const wrapper = button.parentElement
                let out = wrapper.querySelector('.x-gen-breach-result')
                if (!out) {
                    out = xmk('div').xClass('x-gen-breach-result', 'small', 'ms-2')
                    wrapper.appendChild(out)
                }
                out.textContent = 'checking\u2026'
                button.disabled = true
                try {
                    const v = await checkPassword(pwd, window.fetch.bind(window))
                    if (v.verdict === REJECT) {
                        out.className = 'x-gen-breach-result small ms-2 text-danger'
                        const label = v.inCorpus ? '\u26A0 BREACHED' : '\u26A0 WEAK'
                        out.textContent = `${label}: ${v.reasons.join('; ')}`
                    } else if (v.verdict === UNDETERMINED) {
                        out.className = 'x-gen-breach-result small ms-2 text-warning'
                        out.textContent = `could not check \u2014 ${v.reasons.join('; ')}. ` +
                            'Nothing was learned about this password.'
                    } else {
                        out.className = 'x-gen-breach-result small ms-2 text-success'
                        out.textContent = 'not in the breach corpus'
                    }
                } catch (error) {
                    out.className = 'x-gen-breach-result small ms-2 text-warning'
                    out.textContent = `could not check \u2014 ${error}`
                } finally {
                    button.disabled = false
                }
            })
    }

    // A password and its check button travel together, so the result lands
    // beside the password it describes.
    function mkPasswordRow(pwd) {
        return xmk('span').xClass('d-inline-block').xAppend(
            mkCopyButton(pwd), mkCheckButton(pwd))
    }

    const mpBtns = []
    for (let i = 0; i < num; i++) {
        mpBtns.push(mkPasswordRow(getMemorablePassword(len)))
    }

    // Length slider — regenerates passwords live as the user drags
    const lenLabel = xmk('span').xClass('fs-5', 'ms-2').xInnerHTML(len)
    const slider = xmk('input')
        .xClass('form-range', 'w-50')
        .xAttrs({
            'type': 'range',
            'value': len,
            'title': 'password length',
            'min': window.prefs.passwordRangeMinLength || 12,
            'max': window.prefs.passwordRangeMaxLength || 32,
        })
        .xAddEventListener('input', (event) => {
            const newLen = parseInt(event.target.value)
            lenLabel.innerHTML = newLen
            refreshMainPasswordGeneratorDlg(dlg, newLen)
        })

    body.appendChild(
        xmk('div').xClass('p-2').xAppend(
            xmk('p').xClass('fs-6').xInnerHTML(
                'Click a password to copy it to the clipboard. ' +
                'Click <b>Regenerate</b> to generate a new set.'),
            xmk('div').xClass('mb-3').xAppend(
                xmk('span').xClass('fs-5').xInnerHTML('Length&nbsp;'),
                slider,
                lenLabel,
            ),
            xmk('p').xClass('fs-5', 'mb-1').xInnerHTML('Cryptic Password'),
            mkPasswordRow(cp0),
            xmk('p').xClass('fs-5', 'mb-1', 'mt-3').xInnerHTML('Memorable Passwords'),
            ...mpBtns,
        )
    )
    setDarkLightTheme(window.prefs.themeName)
}

// Build the modal DOM element — called once during initialization.
export function mkMainPasswordGeneratorDlg() {
    const body = xmk('div')  // populated on each open by refreshMainPasswordGeneratorDlg
    const closeBtn = mkPopupModalDlgButton('Close', 'btn-secondary', 'Close the password generator', () => true)
    const regenBtn = xmk('button')
        .xClass('btn', 'btn-primary', 'btn-lg')
        .xAttrs({'type': 'button', 'title': 'Generate a new set of passwords'})
        .xInnerHTML('Regenerate')
        .xAddEventListener('click', () => {
            const dlg = document.getElementById('mainPasswordGeneratorDlg')
            refreshMainPasswordGeneratorDlg(dlg)
        })
    return mkPopupModalDlg(
        'mainPasswordGeneratorDlg',
        '&#10024; Password Generator',
        body,
        regenBtn,
        closeBtn,
    )
}
