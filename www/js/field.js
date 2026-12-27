// record fields
import { xmk } from './lib.js'
import { icon, isURL, mkDraggableRow, sortDictByKey, copyTextToClipboard, escapeHtml, sanitizeHtml } from './utils.js'
import { findRecord } from './record.js'
import { mkGeneratePasswordDlg } from './password.js'
import { checkPassword, REJECT, UNDETERMINED } from './breach.js'
import { VALID_FIELD_TYPES } from './prefs-model.js'
import { renderMarkdown } from './markdown.js'

// The field keys PAM manages. Any other key on a field is kept as it was
// loaded and written back on save (see unknownKeysJSON in utils.js).
export const FIELD_KEYS = ['name', 'type', 'value']

// Attach a field's unknown keys (JSON from unknownKeysJSON) to the element
// that carries its data: the value div of a record field, or the row of an
// edit dialogue field. Returns the element for chaining.
export function setFieldUnknownKeys(elem, json) {
    if (json) {
        let target = elem.classList.contains('x-new-rec-fld') ? elem : elem.xGet('.x-fld-value')
        target.setAttribute('data-fld-unknown-keys', json)
    }
    return elem
}

// Make record field with the name, type and value.
//
// fieldValue is the HTML shown on screen. rawValue is the stored value, kept
// verbatim in data-fld-raw-value for every type; saving, editing, printing
// and searching read it from there. User text is escaped before it goes into
// fieldValue: it is data, never markup (the html type with
// allowHtmlFieldRendering on is the one deliberate exception).
export function mkRecordField(name, type, value) {
    let rawValue = value
    let fieldValue = escapeHtml(rawValue) // is modified for display by password, textarea and url

    // copy to clipboard button for all fields.
    let fldButtons = []
    let copyToClipboardButton = mkRecordFieldCopyToClipboardButton(rawValue)

    switch (type) {
    case 'url':
        if (isURL(rawValue)) {
            fieldValue = `<a href="${escapeHtml(rawValue)}" target="_blank">${escapeHtml(rawValue)}</a>`
        }
        break
    case 'password':
        // show/hide button for password fields
        fieldValue = '*'.repeat(value.length)  // emulate the **** for password fields
        fldButtons.push( mkRecordFieldPasswordShowHideButton(escapeHtml(rawValue), fieldValue) )
        // Always built, shown only when the preference is set.
        //
        // The first version created the button conditionally, which read
        // correctly and behaved wrongly: rows are built when records are
        // rendered, so enabling the preference afterwards left every existing
        // field without a button until the page was reloaded. The same
        // build-time-versus-runtime trap as the preference checkboxes.
        //
        // enableBreachCheckButtons() toggles them, exactly as enablePrinting()
        // does for the Print menu entry.
        fldButtons.push( mkRecordFieldBreachCheckButton(rawValue) )
        break
    case 'textarea':
        fieldValue = textareaPlainHTML(rawValue)
        fldButtons.push( mkRecordFieldMarkdownToggleButton(rawValue) )
        break
    case 'html':
        if (window.prefs.allowHtmlFieldRendering) {
            // Render as live HTML (SEC-001: only when explicitly enabled),
            // sanitized by DOMPurify first.
            fieldValue = sanitizeHtml(rawValue)
        } else {
            // Default: render as escaped plain text with </> badge (SEC-001)
            let escaped = escapeHtml(rawValue)
            fieldValue = '<span class="badge bg-secondary me-1 x-html-disabled-badge" title="HTML rendering disabled (SEC-001)">&lt;/&gt;</span>' + escaped
        }
        break
    default:
        // Every other known type (text, email, number, ...) is plain text
        // with a clipboard button, already escaped above. Edit mode uses the
        // matching <input type="..."> via mkRecordEditField.
        if (!VALID_FIELD_TYPES.hasOwnProperty(type)) {
            // A type this version of PAM does not know, most likely written
            // by a newer version. Show it exactly as stored, line breaks
            // included, rather than guessing at a format.
            fieldValue = `<pre>${escapeHtml(rawValue)}</pre>`
        }
        break
    }
    fldButtons.push(copyToClipboardButton) // copy to clipboard is the rightmost button

    // For each field in the entry add a an entry to the accordion body
    // with the field name and type. Also add a clipboard button.
    // For fields that contain URLs create a link.
    return mkRecordFldElement(name, type, fieldValue, rawValue, ...fldButtons)
}

// Make the DOM elements for a single record field.
function mkRecordFldElement(name, type, fieldValue, rawValue, ...buttons) {
    return xmk('div').xClass('row', 'p-0')
        .xAppend(
            xmk('div')
                //.xClass('col-12', 'col-sm-3', 'text-start')
                .xClass('col-12', 'text-start')
                .xAppend(
                    xmk('div')
                    //.xClass('border', 'fst-italic', 'x-fld-name')
                        .xClass('x-fld-name', 'overflow-auto', 'text-secondary')
                        .xTextContent(name),
                ),
            xmk('div')
                //.xClass('col-12', 'col-sm-7', 'text-start').xAppend(
                .xClass('col-12', 'text-start').xAppend(
                    xmk('div')
                        .xClass('x-fld-value', 'border', 'font-monospace', 'overflow-auto')
                        .xAttrs({
                            'title': `type: ${type}`,
                            'data-fld-type': type,
                            'data-fld-raw-value': rawValue,
                        })
                        .xInnerHTML(fieldValue)
            ),
        xmk('div')
            //.xClass('col-12', 'col-sm-2', 'text-end').xAppend(...buttons)
            .xClass('col-12', 'text-end').xAppend(...buttons)
    )
}

// Make a button whose action is to copy to the clipboard.
// Delegates to copyTextToClipboard() in utils.js (SIMP-002).
export function mkRecordFieldCopyToClipboardButton(raw_value) {
    const value = raw_value
    return xmk('button')
        .xClass('btn', 'btn-lg', 'p-0', 'ms-2')
        .xAttrs({'type': 'button'})
        .xAppend(icon('bi-clipboard', 'copy to clipboard')) // also bi-files
        .xAddEventListener('click', (event) => {
            copyTextToClipboard(value)
        })
}

// How a textarea value is shown by default: exactly as stored.
function textareaPlainHTML(rawValue) {
    return `<pre>${escapeHtml(rawValue)}</pre>` // <pre> keeps the line breaks
}

// Make a button that switches a textarea field between its plain text and
// a markdown rendering of it (see markdown.js), like the eye button on
// password fields. The switch is display only: it changes nothing in the
// record, is never saved, and every record opens showing plain text.
// Copying the field always copies the stored text.
export function mkRecordFieldMarkdownToggleButton(rawValue) {
    const value = rawValue
    return xmk('button')
        .xClass('btn', 'btn-lg', 'p-0', 'ms-2', 'x-fld-markdown-toggle')
        .xAttrs({'type': 'button', 'title': 'show as markdown'})
        .xAppend(icon('bi-markdown', 'show as markdown'))
        .xAddEventListener('click', (event) => {
            let row = event.target.xGetParentWithClass('row')
            let button = event.target.xGetParentWithClass('btn')
            let valueElement = row.xGet('.x-fld-value')
            let iconElement = button.xGet('i')
            if (valueElement.classList.contains('x-md-rendered')) {
                valueElement.innerHTML = textareaPlainHTML(value)
                valueElement.classList.remove('x-md-rendered')
                iconElement.classList.replace('bi-markdown-fill', 'bi-markdown')
                button.setAttribute('title', 'show as markdown')
            } else {
                valueElement.innerHTML = `<div class="x-md">${renderMarkdown(value)}</div>`
                valueElement.classList.add('x-md-rendered')
                iconElement.classList.replace('bi-markdown', 'bi-markdown-fill')
                button.setAttribute('title', 'show as plain text')
                valueElement.xGetN('.x-md-copy').forEach((cellButton) => {
                    cellButton.addEventListener('click', () => {
                        copyTextToClipboard(cellButton.getAttribute('data-md-copy'))
                    })
                })
            }
        })
}

// Make a button whose action is to show or hide a password value
function mkRecordFieldPasswordShowHideButton(showValueIn, hideValueIn) {
    const showValue = showValueIn
    const hideValue = hideValueIn
    return xmk('button')
        .xClass('btn', 'btn-lg', 'p-0', 'ms-2')
        .xAppend(icon('bi-eye', 'show password'))
        .xAddEventListener('click', (event) => {
            let row = event.target.xGetParentWithClass('row')
            let button = event.target.xGetParentWithClass('btn')
            let valueElement = row.xGet('.x-fld-value')
            let icon = button.xGet('.bi-eye')
            if (icon) {
                icon.classList.remove('bi-eye')
                icon.classList.add('bi-eye-slash')
                valueElement.innerHTML = showValue
            } else {
                icon = button.xGet('.bi-eye-slash')
                icon.classList.remove('bi-eye-slash')
                icon.classList.add('bi-eye')
                valueElement.innerHTML = hideValue
            }
        })
}

// Make a button that checks one password against the breach corpus.
//
// A convenience for someone who has already opted in, not a route to
// discovering the feature: it appears only when enablePasswordBreachCheck is
// set. The result is written into the row rather than a dialogue, so the
// answer arrives where the question was asked.
export function mkRecordFieldBreachCheckButton(rawValue) {
    const value = rawValue
    const hidden = window.prefs.enablePasswordBreachCheck ? [] : ['d-none']
    return xmk('button')
        .xClass('btn', 'btn-lg', 'p-0', 'ms-2', 'x-fld-breach-check', ...hidden)
        .xAttrs({'title': 'check this password against known breaches'})
        .xAppend(icon('bi-shield-check', 'check for breaches'))
        .xAddEventListener('click', (event) => {
            const button = event.target.xGetParentWithClass('btn')
            const row = event.target.xGetParentWithClass('row')
            checkOneFieldPassword(value, button, row)
        })
}

// Show or hide every per-field breach button to match the preference.
//
// Called wherever the preference can change: after a preferences save and
// after a file load. Bootstrap's d-none rather than inline display, for the
// same reason enablePrinting() uses it.
export function enableBreachCheckButtons() {
    // Both the per-field buttons and the ones in the standalone password
    // generator, which is a separate dialogue built independently.
    const buttons = document.body.xGetN(
        '.x-fld-breach-check, .x-gen-breach-check')
    buttons.forEach( (el) => {
        if ( window.prefs.enablePasswordBreachCheck ) {
            el.classList.remove('d-none')
        } else {
            el.classList.add('d-none')
        }
    })
}

// Run a single-password check and report it beside the field.
//
// Every outcome is reported, including the ones that are not answers. A button
// that silently does nothing when the network is down would be worse than no
// button, and "could not check" must never look like "fine".
async function checkOneFieldPassword(value, button, row) {
    let result = row.xGet('.x-fld-breach-result')
    if (!result) {
        result = xmk('div').xClass('x-fld-breach-result', 'small', 'ms-2')
        row.appendChild(result)
    }
    result.textContent = 'checking\u2026'
    button.disabled = true
    try {
        const verdict = await checkPassword(value, window.fetch.bind(window))
        if (verdict.verdict === REJECT) {
            const label = verdict.inCorpus ? '\u26A0 BREACHED' : '\u26A0 WEAK'
            result.className = 'x-fld-breach-result small ms-2 text-danger'
            result.textContent = `${label}: ${verdict.reasons.join('; ')}`
        } else if (verdict.verdict === UNDETERMINED) {
            result.className = 'x-fld-breach-result small ms-2 text-warning'
            result.textContent =
                `could not check \u2014 ${verdict.reasons.join('; ')}. ` +
                'Nothing was learned about this password.'
        } else {
            result.className = 'x-fld-breach-result small ms-2 text-success'
            result.textContent =
                'not in the breach corpus, and no structural weakness found'
        }
    } catch (error) {
        result.className = 'x-fld-breach-result small ms-2 text-warning'
        result.textContent = `could not check \u2014 ${error}`
    } finally {
        button.disabled = false
    }
}

// define dropdown-toggle list item.
function mkRecordFieldNameListEntry(name, type) {
    return xmk('a')
        .xClass('dropdown-item')
        .xAttrs({'href': '#',
                 'value': name,
                 'data-lia-name': name,
                 'data-lia-type': type,
                })
        .xInnerHTML(name)
        .xAddEventListener('click', (event) => {
            let pp = event.target.xGetParentWithClass('dropdown-menu')
            let ppa = pp.xGet('.active')
            if (!!ppa) {
                ppa.classList.remove('active')
            }
            event.target.classList.add('active')
            let row = event.target.xGetParentWithClass('row')

            // Create the draggable field.
            let container = event.target.xGetParentWithClass('container')
            container.xAppend(mkRecordEditField(name, type, container))
        })
}

// make the toggle list items for the drop down menu
function mkRecordFieldNameListItems(nameTypeMap) {
    // Create the type select list entries from window.prefs.predefinedRecordFields.
    let sorted = sortDictByKey(nameTypeMap)
    let entries = []
    Object.entries(sorted).forEach(([key, value]) => {
        let e =  xmk('li').xAppend(mkRecordFieldNameListEntry(key, value))
        if (key === window.prefs.predefinedRecordFieldsDefault) {
            e.xClass('active')
        }
        entries.push(e)
    })
    return entries
}

// Make a record field based on the type that can be moved up or down.
// keepName - true when copying an existing record's fields into the Edit or
//            Clone dialogue: the stored name is used as is. Otherwise (a
//            new field) the name is made unique within the dialogue.
export function mkRecordEditField(name, type, container, value, keepName) {
    let drag = '<i class="bi bi-grip-vertical"></i>'

    // A new field whose name is already in use gets a number appended:
    // password, password1, password2, ... Only an exact match counts.
    // Before v2.5.4 this used a substring match and also ran when copying
    // an existing record into the Edit dialogue, so saving an unchanged
    // record renamed "note" to "note1" when it also had "notes", and a
    // second "url" field to "url1".
    if (!keepName) {
        let used = new Set(Array.from(container.xGetN('.x-fld-name'), (n) => n.value))
        if (used.has(name)) {
            let base = name.replace(/\d+$/, '')
            let num = 1
            while (used.has(base + num)) {
                num++
            }
            name = base + num
        }
    }

    // define the the value input element
    if (!value) {
        value = ''
    }
    let passwordLength = null
    let passwordShowHide = null
    let passwordGenerate = null
    let passwordBreachCheck = null
    let inputs = [] // There can be multiple input elements (see password)
    if ( type === 'textarea' || type === 'html' ) {
        let e = xmk('textarea')
        if (window.prefs.textareaMinHeight.length > 0) {
            e.xStyle({'min-height': window.prefs.textareaMinHeight})
        }
        if (value) {
            e.value = value
        }
        inputs.push(e)
    } else if ( type === 'password' ) {
        let e0 = xmk('input').xAttrs({'type': type, 'value': value})
            .xAddEventListener('change', (event1) => {
                let row = event1.target.xGetParentWithClass('row')
                let e1 = row.parentElement.xGet('.x-fld-value-length')
                e1.innerHTML = event1.target.value.length
            })
            .xAddEventListener('input', (event1) => {
                let row = event1.target.xGetParentWithClass('row')
                let e1 = row.parentElement.xGet('.x-fld-value-length')
                e1.innerHTML = event1.target.value.length
            })
        inputs.push(e0)
        // password length element
        let len = value ? value.length : 0
        passwordLength = xmk('span').xClass('x-fld-value-length', 'ms-3').xInnerHTML(len)
    } else if ( !VALID_FIELD_TYPES.hasOwnProperty(type) ) {
        // A type this version does not know, most likely written by a newer
        // version of PAM. There is no editor for it here, and guessing one
        // could damage it (an unknown <input type> becomes a one-line text
        // box, which drops line breaks). It is shown read-only and saved
        // exactly as loaded, from data-fld-raw-value, never from the
        // textarea (which would normalise line endings).
        let e = xmk('textarea')
            .xAttrs({
                'readonly': 'readonly',
                'data-fld-read-only': 'true',
                'data-fld-raw-value': value,
                'title': `"${type}" fields come from a newer version of PAM. ` +
                         'This version keeps the value unchanged but cannot edit it.',
            })
        e.value = value
        inputs.push(e)
    } else {
        let e = xmk('input').xAttrs({'type': type, 'value': value})
        inputs.push(e)
    }

    // These are the same for all inputs.
    inputs[0]
        .xClass('x-fld-value', 'form-control', 'font-monospace')
        .xAttr('data-fld-type', type)
        .xAddEventListener('input', (event) => {
            // A breach result describes the value it was computed from, so
            // once that value changes the result is about a password the user
            // no longer has. Cleared on the first keystroke rather than left
            // to mislead — the same stale-display trap as the orphaned
            // progress element in the vault-wide report.
            const row = event.target.xGetParentWithClass('row')
            if (row) {
                const stale = row.xGet('.x-fld-breach-result')
                if (stale) {
                    stale.remove()
                }
            }
        })
        .xAddEventListener('focus', (event) => {
            // Allow text to be selected in a draggable parent.
            // Disable dragging.
            let row = event.target.xGetParentWithClass('x-new-rec-fld')
            row.setAttribute('draggable', false)
        })
        .xAddEventListener('blur', (event) => {
            // Allow text to be selected in a draggable parent.
            // Re-enable dragging.
            let row = event.target.xGetParentWithClass('x-new-rec-fld')
            row.setAttribute('draggable', true)
        })

    // define delete button
    let recordDeleteButton = xmk('button')
        .xAttrs({'type': 'button', 'title': `delete field`})
        .xClass('btn', 'btn-lg', 'ms-0')
        .xAppend(icon('bi-trash3-fill', 'delete'),
                 xmk('span').xInnerHTML('&nbsp;Delete Field '))
        .xAddEventListener('click', (event) => {
            let row = event.target.xGetParentWithClass('x-new-rec-fld')
            row.remove()
        })

    // define password buttons
    if ( type === 'password' ) {
        // password show/hide button
        passwordShowHide = xmk('button')
            .xAttrs({'type': 'button',
                     'title': 'show or hide password'})
            .xClass('btn', 'btn-lg', 'px-0', 'ms-3')
            .xAppend(icon('bi-eye', 'show or hide password'))
            .xAddEventListener('click', (event) => {
                let button = event.target.parentElement
                let row = button.xGetParentWithClass('row')
                let passwordInput = row.xGet('.x-fld-value')
                let icon = button.xGet('i')
                let show = icon.classList.contains('bi-eye')
                if (show) {
                    icon.classList.remove('bi-eye')
                    icon.classList.add('bi-eye-slash')
                    passwordInput.xAttr('type', 'text')
                } else {
                    icon.classList.remove('bi-eye-slash')
                    icon.classList.add('bi-eye')
                    passwordInput.xAttr('type', 'password')
                }
            })

        // password generate button
        passwordGenerate = xmk('button')
            .xAttrs({'type': 'button'})
            .xClass('btn', 'btn-lg', 'px-0', 'ms-3')
            // The tooltip says "show or hide" because the button toggles.
            // "generate a password" described only half of what it does and
            // gave no hint that pressing it again closes the section.
            .xAppend(icon('bi-gear', 'show or hide the password generator'))
            .xAddEventListener('click', (event) => {
                mkGeneratePasswordDlg(event)
            })

        // Breach check for the value being edited.
        //
        // This is the last moment before a password is adopted, whether typed,
        // pasted or taken from the generator, so it is the most useful place
        // to object. Most of that value is local: a generated password sails
        // through every check, while a hand-typed Summer2026 fails on
        // structure without any network at all.
        //
        // The value is read from the input at click time rather than captured
        // when the row was built, because in an edit row it is still changing.
        passwordBreachCheck = xmk('button')
            .xAttrs({'type': 'button',
                     'title': 'check this password against known breaches'})
            .xClass('btn', 'btn-lg', 'px-0', 'ms-3', 'x-fld-breach-check',
                    ...(window.prefs.enablePasswordBreachCheck ? [] : ['d-none']))
            .xAppend(icon('bi-shield-check', 'check for breaches'))
            .xAddEventListener('click', (event) => {
                const button = event.target.xGetParentWithClass('btn')
                const row = event.target.xGetParentWithClass('row')
                const input = row.xGet('.x-fld-value')
                checkOneFieldPassword(input.value, button, row)
            })
    }

    let display = 'none'
    if (window.prefs.editableFieldName === true ) {
        display = 'block'
    }
    let editableFieldName = xmk('div').xStyle({'display': display}).xClass('row').xAppend(
        xmk('div').xClass('col-12').xAppend(
            xmk('label')
                .xClass('col-form-label')
                .xInnerHTML('Name')
        ),
        xmk('div').xClass('col-12').xAppend(
            xmk('div').xClass('input-group').xAppend(
                xmk('input')
                    .xAttrs({'value': name})
                    .xClass('x-fld-name', 'form-control')
                    .xAddEventListener('input', (event) => {
                        let fieldset = event.target.xGetParentOfType('fieldset')
                        let legend = fieldset.xGet('legend')
                        legend.innerHTML = event.target.value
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
                            icon('bi-x-circle', 'clear field name')
                        ),
                ),
            ),
        ),
    )

    let editableFieldValue = xmk('div').xClass('row').xAppend(
        xmk('div').xClass('col-12').xAppend(
            xmk('label').xStyle({'display': display})
                .xClass('col-form-label')
                .xInnerHTML('Value')
        ),
        xmk('div').xClass('col-12', 'overflow-auto').xAppend(
            xmk('div').xClass('input-group').xAppend(
                ...inputs,
                xmk('span').xClass('input-group-append').xAppend(
                    xmk('button')
                        .xClass('btn', 'btn-lg', 'px-0', 'ms-2')
                        .xAttr('type', 'button')
                        .xAddEventListener('click', (event) => {
                            let row = event.target.xGetParentWithClass('row')
                            let field = row.xGet('.x-fld-value')
                            let ftype = field.getAttribute('data-fld-type')
                            if (ftype === 'textarea') {
                                field.value = ''
                            } else if (ftype === 'password') {
                                let e1 = row.xGet('.x-fld-value-length')
                                e1.innerHTML = '0' // length
                                field.value = ''
                            } else {
                                field.value = ''
                            }
                        })
                        .xAppend(
                            icon('bi-x-circle', `clear ${type} value`)
                        ),
                ),
            ),
        ),
        // Buttons
        xmk('div').xClass('col-12', 'x-fld-value-div')
            .xAppend(
                recordDeleteButton,
                passwordLength,
                passwordShowHide,
                passwordGenerate,
                passwordBreachCheck,
            ),
    )

    // Create the field name/value sub-dialogue on the fly.
    let draggableRow = mkDraggableRow(type)
    let borderTheme = window.prefs.themeName === 'dark' ? 'border-light' : 'border-dark'
    draggableRow.xAppend(
        xmk('form').xClass('x-fld-form').xAppend(
            xmk('fieldset').xClass('border', borderTheme, 'p-2').xAppend(
                xmk('legend')
                    .xClass('float-none', 'w-auto', 'fs-5', 'px-2')
                    .xStyle({cursor: 'grab'})
                    .xAttrs({'title': 'field name draggable'})
                    .xInnerHTML(`${drag} ${escapeHtml(name)}`),
                editableFieldName,
                editableFieldValue,
            ),
        ),
    )
    return draggableRow
}

// Define the DOM elements used to edit the record.
export function mkRecordEditDlg(title) {
    return xmk('div').xClass('container').xAppend(
        xmk('div').xClass('row').xAppend(
            // Title input
            xmk('div').xClass('col-12').xAppend(
                xmk('input')
                    .xClass('w-100', 'fs-5', 'm-2', 'x-record-title')
                    .xAttrs({
                        'value': title,
                        'placeholder': 'Record Title',
                    })
            ),
        ),
        xmk('div').xClass('row').xAppend(
            xmk('div').xClass('col').xAppend(
                xmk('div').xClass('dropdown')
                    .xAddEventListener('show.bs.dropdown', (event) => {
                        // Make sure that any new field types are included.
                        let ul = event.relatedTarget.parentElement.xGet('.dropdown-menu')
                        ul.replaceChildren(...mkRecordFieldNameListItems(window.prefs.predefinedRecordFields))
                    })
                    .xAppend(
                    // This is the field types button that displays the field name pulldown.
                    xmk('button')
                        .xId('x-new-field-type')
                        .xClass('btn', 'btn-secondary', 'dropdown-toggle')
                        .xAttrs({
                            'aria-expanded': 'false',
                            'data-bs-toggle': 'dropdown',
                            'title': 'create new field of the selected type',
                            'type': 'button',
                        })
                        .xInnerHTML('New Field'),
                    // This is the field name list pulldown.
                    xmk('ul')
                        .xAttrs({'aria-labelledby': 'x-new-field-type'})
                        .xClass('dropdown-menu')
                        .xAppend(...mkRecordFieldNameListItems(window.prefs.predefinedRecordFields)
                    ),
                ),
            ),
        ),
    )
}

// Copy the fields from the source record to the edit dlg.
// title is the identifies the source record.
export function copyRecordFieldsToEditDlg(title, body, clone) {
    let srcRecord = findRecord(title)
    let rows = srcRecord.xGetN('.row')
    for (let i=0; i<rows.length; i++) {
        let row = rows[i]
        let nameDiv = row.xGet('.x-fld-name')
        if (!nameDiv) {
            continue // button row
        }
        let name = nameDiv.textContent
        let valueDiv = row.xGet('.x-fld-value')
        let value = valueDiv.getAttribute('data-fld-raw-value')  // set for every type
        let type = valueDiv.getAttribute('data-fld-type')
        if (clone && !window.prefs.cloneFieldValues) {
            value = ''
        }
        let fld = mkRecordEditField(name, type, body, value, true)
        // Keys this version does not manage travel with the row, so they
        // survive the edit whatever happens to the row's position.
        setFieldUnknownKeys(fld, valueDiv.getAttribute('data-fld-unknown-keys'))
        body.xAppend(fld)
    }
}
