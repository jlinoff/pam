import { xmk, xgetn } from './lib.js'
import { icon, clog, isURL, mkid,  mkPopupModalDlg, mkPopupModalDlgButton } from './utils.js'
import { copyRecordFieldsToEditDlg, mkRecordEditDlg, mkRecordField, setFieldUnknownKeys } from './field.js'
import { searchRecords } from './search.js'
import { clearAbout } from './about.js'
import { scheduleVaultStatsRefresh } from './vault-ui.js'

// Records keep their title in the accordion button's data-title attribute.
// The button's visible contents are display only: the title as plain text,
// preceded by an *INACTIVE* marker element when the record is inactive.
// Code that needs the title must call getRecordTitle(), never read
// innerHTML: before v2.5.4 the title was read back as HTML, so saving
// changed "R&D" to "R&amp;D" and wrote the inactive marker into the
// saved title.
const INACTIVE_MARKER_CLASS = 'x-inactive-marker'

// The record keys PAM manages. Any other key on a record is kept as it was
// loaded and written back on save (see unknownKeysJSON in utils.js).
export const RECORD_KEYS = ['title', 'active', 'created', 'fields']

// Attach a record's unknown keys (JSON from unknownKeysJSON) to its
// accordion item. Returns the item for chaining.
export function setRecordUnknownKeys(item, json) {
    if (json) {
        item.xGet('.accordion-button').setAttribute('data-unknown-keys', json)
    }
    return item
}

// The unknown keys of a record, as JSON, or null.
export function getRecordUnknownKeys(item) {
    return item.xGet('.accordion-button').getAttribute('data-unknown-keys')
}

// The title of the record that owns this accordion button.
export function getRecordTitle(button) {
    if (button.hasAttribute('data-title')) {
        return button.getAttribute('data-title')
    }
    return button.textContent  // not expected: every record sets data-title
}

// Show the title as text, with the inactive marker when needed.
function renderRecordTitle(button, active) {
    let title = getRecordTitle(button)
    button.replaceChildren()
    if (!active) {
        button.xAppend(
            xmk('small').xClass(INACTIVE_MARKER_CLASS).xTextContent('*INACTIVE*'),
            document.createTextNode('\u00a0'))
    }
    button.append(document.createTextNode(title))
}

// find record by title.
// it does a case insensitive O(N) lookup so "Xyx" will be equal "xyz".
// This is an O(N) operation but that is okay because the number of records is small.
export function findRecord(title) {
    let recordsContainer = document.body.xGet('#records-accordion') // middle part of the document.
    let titleNormalized = title.trim().toLowerCase()
    let accordionItems = recordsContainer.xGetN('.accordion-item')
    for (let i=0; i<accordionItems.length; i++) {
        let accordionItem = accordionItems[i]
        let button = accordionItem.xGet('.accordion-button')
        let valueNormalized = getRecordTitle(button).trim().toLowerCase()
        if (valueNormalized === titleNormalized ) {
            return accordionItem
        }
    }
    return null
}

// get the number of records.
function getNumRecords() {
    let recordsContainer = document.body.xGet('#records-accordion')
    let accordionItems = recordsContainer.xGetN('.accordion-item')
    return accordionItems.length
}

// set the number of records
//
// Every path that adds, edits, clones or deletes a record ends up here, so
// this is the single hook for recomputing the vault statistics. The refresh
// is coalesced rather than immediate: loading a file calls insertRecord()
// once per record, and walking the whole accordion each time would be
// quadratic.
function setNumRecords() {
    let numrecs = getNumRecords()
    document.body.xGet('#x-num-records').xInnerHTML(numrecs)
    scheduleVaultStatsRefresh()
}

// find the record that would appear after this one
// for use in an insertBefore operation. If it would
// be the last record, return null.
// This is an O(N) operation but that is okay because the number of records is small.
export function findRecordAfter(title) {
    let recordsContainer = document.body.xGet('#records-accordion')
    let inserted = false
    let titleNormalized = title.trim().toLowerCase()
    let records = recordsContainer.xGetN('.accordion-item')
    for (let i=0; i<records.length; i++) {
        let record = records[i]
        let button = record.xGet('.accordion-button')
        let valueNormalized = getRecordTitle(button).trim().toLowerCase()
        if (valueNormalized > titleNormalized ) {
            return record // insertbefore
        }
    }
    return null // append
}

// delete record
export function deleteRecord(title) {
    let record = findRecord(title)
    if (record) {
        record.remove()
        setNumRecords()
    }
}

// insert record into the accordion display
export function insertRecord(newRecord, title) {
    // ordered insertion here.
    // this logic guarantees that the list always maintains order.
    // order is desirable because it makes it more human readable.
    // the complexity O(N) but the list is relatively small (human scale)
    // so it will be sufficiently fast.
    let afterRecord = findRecordAfter(title)
    if (afterRecord) {
        afterRecord.parentElement.insertBefore(newRecord, afterRecord)
    } else {
        let recordsContainer = document.body.xGet('#records-accordion')
        recordsContainer.appendChild(newRecord)
    }
    setNumRecords()
}

// clear all records
export function clearRecords() {
    let recordsContainer = document.body.xGet('#records-accordion') // middle part of the document.
    let accordionItems = recordsContainer.xGetN('.accordion-item')
    let nodeList = []
    for (let i=0; i<accordionItems.length; i++) {
        let accordionItem = accordionItems[i]
        nodeList.push(accordionItem)
    }
    nodeList.forEach((n) => { n.remove() })
    document.body.xGet('#x-num-records').xInnerHTML('0')
    scheduleVaultStatsRefresh()   // clearRecords bypasses setNumRecords
    clearAbout()
}

// Create the DOM structure for the new record using the bootstrap
// accordion idiom.
//
// title - is the unique record title
// active - is the boolean active flag
// created - is the creation date string
// recordFields - are the record fields
//
// The data for each record is embedded in the DOM elements that
// compose the fields. Each record is an array of fields.
//
// The name of a field is found by:
//   recordFields[i].getElementsByClassName('x-fld-name')[0].childNodes[0].textContent;
//
// The type of a field is found by:
//   recordFields[i].querySelectorAll('[data-fld-raw-value]')[0].dataset.fldType;
//
// The true value of a field is found by:
//   recordFields[i].querySelectorAll('[data-fld-raw-value]')[0].dataset.fldRawValue;
//
// The display value of a field used for passwords or secrets is found by:
//   recordFields[i].getElementsByClassName('[x-fld-value]')[0].childNodes[0].textContent;
//
// Note to future self:
//   Should the recordFields array have a custom property for the title
//   and other properties?
export function mkRecord(title, active, created, ...recordFields) {
    // Create the accordion item with all of the record information.
    // Accordions in bootstrap only allow one item to be expanded at a time.
    let rid1 = mkid('rid') // unique record id for accordion entry header
    let rid2 = mkid('rid') // unique record id for accordion entry collapsable body

    let activateCheckBoxElement = xmk('input')
        .xClass('form-check-input', 'fs-6', 'm-2')
        .xAttrs({'title': 'click to toggle the activation this record, inactive records can be hidden',
                 'type': 'checkbox',
                 'value': '',
                 'style': 'height: 1.5em; width: 1.5em',
                })
        .xAddEventListener('click', (event) => {
            clog(event.target.checked)
            clog(event.target)
            if (event.target.checked) {
                let item = event.target.xGetParentWithClass('accordion-item')
                let button = item.xGet('.accordion-button')
                button.setAttribute('x-active', 'true')
                renderRecordTitle(button, true)
                searchRecords() // refresh
                scheduleVaultStatsRefresh() // active/inactive changes both
            } else {
                let item = event.target.xGetParentWithClass('accordion-item')
                let button = item.xGet('.accordion-button')
                button.setAttribute('x-active', 'false')
                renderRecordTitle(button, false)
                searchRecords() // refresh
                // Deactivating changes the reuse report (a retired credential
                // is excluded when hideInactiveRecords is set) and moves the
                // record between the active and inactive fingerprints. The
                // other refresh sites fire on a change of record COUNT, which
                // this is not, so without this the cached values go stale and
                // the report shows a record that should no longer be in it.
                scheduleVaultStatsRefresh()
            }
        })

    if (active){
        // Always active for the time being.
        activateCheckBoxElement.xAttrs({'checked': 'checked'})
    }

    let toggleActivateButton = xmk('span')
        .xAppend(
            activateCheckBoxElement,
            xmk('span')
                .xClass('fs-6', 'm-1')
                .xAttrs({'title': 'toggle between active and inactive, inactive records can be hidden in prefernces'})
                .xInnerHTML('&nbsp;Active'))

    let deleteButton = xmk('button')
        .xClass('btn', 'fs-6', 'm-1', 'x-record-delete-btn')
        .xAttrs({'title': 'delete this record permanently'})
        .xAppend(
            icon('bi-trash', 'delete this record permanently'),
            xmk('span').xInnerHTML('&nbsp;Delete'))
        .xAddEventListener('click', (event) => {
            let ai = event.target.xGetParentWithClass('accordion-item')
            let title = getRecordTitle(ai.xGet('.accordion-button'))
            // UX-002: require confirmation before deleting
            if (!confirm(`Delete record "${title}"?\nThis cannot be undone.`)) {
                return
            }
            ai.remove()
            setNumRecords()
            searchRecords() // refresh
        })

    let cloneButton = xmk('button')
        .xClass('btn', 'fs-6', 'm-1')
        .xAttrs({'title': 'duplicate this record'})
        .xAppend(
            icon('bi-files', 'duplicated this record'),
            xmk('span').xInnerHTML('&nbsp;Clone'))
        .xAddEventListener('click', (event) => {
            // bring up the edit record modal dialogue
            let dlg = document.body.xGet('#menuCloneDlg')
            if (dlg) {
                // we replace it each time because the fields are
                // different.
                dlg.remove()
            }
            let now = new Date().toISOString()
            let newDlg = menuCloneDlg(title, active, now)  // cloned records have a new creation date
            document.body.xAppendChild(newDlg)
            dlg = document.body.xGet('#menuCloneDlg')
            let myModal = new bootstrap.Modal(dlg)
            myModal.show()
        })

    let editButton = xmk('button')
        .xClass('btn', 'fs-6', 'm-1')
        .xAttrs({'title': 'edit this record'})
        .xAppend(
            icon('bi-pencil-square', 'edit this record'),
            xmk('span').xInnerHTML('&nbsp;Edit')
        )
        .xAddEventListener('click', (event) => {
            // bring up the edit record modal dialogue
            let dlg = document.body.xGet('#editRecordDlg')
            if (dlg) {
                // we replace it each time because the fields are
                // different.
                dlg.remove()
            }
            let newDlg = editRecordDlg(title, active, created)
            document.body.xAppendChild(newDlg)
            dlg = document.body.xGet('#editRecordDlg')
            let myModal = new bootstrap.Modal(dlg)
            myModal.show()
        })

    let titleButton = xmk('button').xClass('accordion-button', 'fs-4', 'collapsed')
        .xAttrs({
            'type': 'button',
            'data-bs-toggle': 'collapse',
            'data-bs-target': '#' + rid2,
            'aria-expanded': 'false',
            'aria-controls': rid2,
            'x-active': active.toString(),
            'x-created': created,
            'data-title': title,
        })
    renderRecordTitle(titleButton, active)

    return xmk('div').xAppend(
        xmk('div').xClass('accordion-item').xAppend(
            xmk('div').xId(rid1).xClass('accordion-header').xAppend(
                titleButton
            ),
            xmk('div').xId(rid2)
                .xAttrs({
                    'aria-labelledby': rid1,
                    'data-bs-parent': '#records-accordion',
                })
                //.xClass('accordion-collapse', 'collapse', 'show')
                .xClass('accordion-collapse', 'collapse')
                .xAppend(
                    xmk('div')
                        .xClass('accordion-body', 'fs-5')
                        .xAppend(
                            // The record fields with clipboard copy buttons and other stuff.
                            xmk('div')
                                .xClass('container')
                                .xAppend(...recordFields),
                            // The record buttons.
                            xmk('div')
                                .xClass('container')
                                .xAppend(
                                    xmk('div')
                                        .xClass('row', 'align-items-center')
                                        .xAppend(
                                            // the record buttons.
                                            xmk('div')
                                                .xClass('col-12', 'align-self-start')
                                                .xAppend(
                                                    deleteButton,
                                                    cloneButton,
                                                    editButton,
                                                    toggleActivateButton,
                                                    xmk('span')
                                                        .xClass('btn', 'fs-6', 'm-1')
                                                        .xAttrs({'title': 'creation date'})
                                                        .xInnerHTML('&nbsp;Created: <small>'+created+'</small>')
                                                ),
                                        ),
                                ),
                        ),
                ),
        )
    )
}

// Clone an existing record
function menuCloneDlg(title, active, created) {
    let body = mkRecordEditDlg(title + ' Clone')
    copyRecordFieldsToEditDlg(title, body, true)
    let closeButton = mkPopupModalDlgButton('Close',
                                          'btn-secondary',
                                          'close the dialogue with no changes',
                                          (event) => {
                                              clog(event)
                                              cleanRecordEditDlg(event)
                                              return true
                                          })
    let saveButton = mkPopupModalDlgButton('Save',
                                         'btn-primary',
                                         'save the changes and close the dialogue',
                                         (event) => {
                                             clog(event)
                                             checkRecordEditDlg(event, false) // do not allow duplicate titles
                                             let container = event.xGet('.container')
                                             if (container.getAttribute('data-check-failed')) {
                                                 let msg = container.getAttribute('data-check-failed')
                                                 alert(`ERROR: ${msg}\nCANNOT SAVE RECORD`)
                                                 container.removeAttribute('data-check-failed')
                                                 focusMissingTitle(container)
                                                 return false
                                             } else {
                                                 let newTitle = container.xGet('.x-record-title').value.trim()
                                                 // do not delete the old record!
                                                 let src = findRecord(title)
                                                 saveRecordEditDlg(event, active, created,
                                                                   src ? getRecordUnknownKeys(src) : null)
                                                 cleanRecordEditDlg(event)
                                                 searchRecords() // refresh
                                                 return true
                                             }
                                         })
    let e = mkPopupModalDlg('menuCloneDlg', 'Clone Record', body, closeButton, saveButton)
    return e
}

// Clean up the drop down.
// Reset the active to the default.
// event - event listener event
export function cleanRecordEditDlg(event) {
    // define the active selection.
    let button = event.offsetParent.xGet('.dropdown-toggle')
    button.parentElement.xGetN('.dropdown-item').forEach( (n) => {
        n.classList.remove('active') // remove from all entries
        if (n.innerHTML === window.prefs.predefinedRecordFieldsDefault) {
            n.classList.add('active') // activate the text entry
        }
    })

    // reset dropdown state when creating a new record field.
    button.innerHTML = 'New Field'
    let container = button.xGetParentWithClass('container')

    // clear the title
    container.xGet('.x-record-title').value = ''

    // remove artifacts
    xgetn('.x-new-rec-fld').forEach((n) => {n.remove()})
}

// After a failed save, put the cursor in the title field if the title
// is what is missing. Nothing else in the dialogue is touched.
// container - the dialogue's .container element
export function focusMissingTitle(container) {
    let titleElem = container.xGet('.x-record-title')
    if (!!titleElem && !titleElem.value.trim()) {
        titleElem.focus()
    }
}

// check the record edit dialogue before saving.
// event - event listener event
export function checkRecordEditDlg(event, allowCloneTitle) {
    // Check the record to make sure that is copacetic.
    // error info is reported by the data-check-failed attribute.
    // todo: check for blank title
    clog(`checking ${event}`)
    let container = event.xGet('.container')
    let title = container.xGet('.x-record-title').value.trim()
    clog(`title: ${title}`)
    // A blank title is never valid. allowCloneTitle only relaxes the
    // duplicate check below; it used to skip this check too, so the Edit
    // dialogue could save a record whose title had been erased.
    if (!title) {
        // note: could use an attribute here to store error messages
        clog('WARNING: undefined record title')
        container.xAttr('data-check-failed', 'undefined record title')
        return
    }
    // todo: check for dup titles in the global list of records
    let recordsContainer = document.body.xGet('#records-accordion') // middle part of the document.
    let titleNormalized = title.trim().toLowerCase()
    let accordionItems = recordsContainer.xGetN('.accordion-item')
    // allowCloneTitle is true when we know that the old record will be
    // removed so duplicates are okay
    if (!allowCloneTitle && findRecord(title)) {
        container.xAttr('data-check-failed', `title already exists: "${title}"`)
        return
    }
    // use the dom record structure (defined in "save") to look for dups.
    // todo: add empty fields warning
    let flds = container.xGetN('.x-new-rec-fld')
    if (flds.length === 0) {
        // no fields were added.
        if (window.prefs.requireRecordFields) {
            container.xAttr('data-check-failed', 'no fields found')
        }
        return
    } else {
        for (let i=0; i<flds.length; i++) {
            let nameElem = flds[i].xGet('.x-fld-name')
            let name = 'undefined'
            if (!!nameElem) {
                name = nameElem.value.trim()
                if (!name) {
                    let msg = `undefined field name in record: "${title}"`
                    clog(`WARNING: ${msg}`)
                    container.xAttr('data-check-failed', msg)
                    return
                }
            }
            let valueElem = flds[i].xGet('.x-fld-value')
            if (!!valueElem) {
                let value = valueElem.value.trim()
                let type = valueElem.getAttribute('data-fld-type')

                // For number fields, an empty value means the browser rejected
                // the input (e.g. 'bbvv' in <input type="number"> returns '').
                // Give a specific message before the generic empty-value check.
                if (type === 'number' && value === '') {
                    let raw = valueElem.getAttribute('data-fld-raw-value') || ''
                    let msg = `"${name}" must be a valid number (integer or decimal). ` +
                              `Example: 42 or 3.14`
                    clog(`WARNING: ${msg}`)
                    container.xAttr('data-check-failed', msg)
                    return
                }

                if (!value) {
                    let msg = `undefined field value in "${name}" in record: "${title}"`
                    clog(`WARNING: ${msg}`)
                    container.xAttr('data-check-failed', msg)
                    return
                }

                if (type === 'url' ) {
                    if (!isURL(value)) {
                        let msg = `"${name}" is not a valid website URL "${value}" in record: "${title}"`
                        clog(`WARNING: ${msg}`)
                        container.xAttr('data-check-failed', msg)
                        return
                    }
                }
                // todo: for passwords check against min/max length
            }
        }
    }
}

// Make the record fields from the DOM structure of the
// of the popup dialogue described by the container argument.
function mkRecordFields(container) {
    let recordFields = []
    let flds = container.xGetN('.x-new-rec-fld')
    for (let i=0; i<flds.length; i++) {
        let nameElem = flds[i].xGet('.x-fld-name')
        let valueElem = flds[i].xGet('.x-fld-value')
        if (!nameElem || !valueElem) {
            // This field was deleted but there was a '.x-new-rec-fld'
            // artifact.
            continue
        }
        let name = nameElem.value
        let type = valueElem.getAttribute('data-fld-type')
        let value = valueElem.value
        if (valueElem.hasAttribute('data-fld-read-only')) {
            value = valueElem.getAttribute('data-fld-raw-value')  // exactly as loaded
        }
        let field = mkRecordField(name, type, value)
        setFieldUnknownKeys(field, flds[i].getAttribute('data-fld-unknown-keys'))
        recordFields.push(field)
    }
    return recordFields
}

// save the record
// unknownKeys - JSON of the record keys this version does not manage, carried
//               over from the record being edited or cloned (optional)
export function saveRecordEditDlg(event, active, created, unknownKeys) {
    let container = event.xGet('.container')
    let rows = container.xGetN('.row')
    let title = container.xGet('.x-record-title').value
    // Create the accordion item with all of the record information.
    // Accordions in bootstrap only allow one to item to be expanded at a time.
    let recordFields = mkRecordFields(container)
    let newRecord = setRecordUnknownKeys(
        mkRecord(title, active, created, ...recordFields), unknownKeys)
    if (active === true || !window.prefs.hideInactiveRecords) {
        insertRecord(newRecord, title);
    }
}

// edit an existing record.
// this is ephemeral, it is created when the record Edit button is clicked.
function editRecordDlg(title) {
    // Create the dynamic grid for the popup modal dialogue that is
    // used to define the new record.
    // Each record is defined by a title and fields.
    // The user updates the title and fields interactively.
    // Once they are done, they click the "Save" button
    // to save the record to the top level records accordion or
    // they click the "Close" button to abort.
    let body = mkRecordEditDlg(title)
    copyRecordFieldsToEditDlg(title, body, false)
    let closeButton = mkPopupModalDlgButton('Close',
                                          'btn-secondary',
                                          'close the dialogue with no changes',
                                          (event) => {
                                              cleanRecordEditDlg(event)
                                              return true
                                          })
    let saveButton = mkPopupModalDlgButton('Save',
                                         'btn-primary',
                                         'save the changes and close the dialogue',
                                         (event) => {
                                             checkRecordEditDlg(event, true)
                                             let container = event.xGet('.container')
                                             if (container.getAttribute('data-check-failed')) {
                                                 let msg = container.getAttribute('data-check-failed')
                                                 alert(`ERROR: ${msg}\nCANNOT SAVE RECORD`)
                                                 container.removeAttribute('data-check-failed')
                                                 focusMissingTitle(container)
                                                 return false
                                             } else {
                                                 let newTitle = container.xGet('.x-record-title').value.trim()
                                                 // Delete the old one before adding the new one.
                                                 let old = findRecord(title)
                                                 let unknownKeys = null
                                                 if (!!old) {
                                                     unknownKeys = getRecordUnknownKeys(old)
                                                     old.remove()
                                                 }
                                                 let active = true
                                                 let created = new Date().toISOString()
                                                 saveRecordEditDlg(event, active, created, unknownKeys)
                                                 cleanRecordEditDlg(event)
                                                 searchRecords() // refresh
                                                 return true
                                     }
    })
    let e = mkPopupModalDlg('editRecordDlg', 'Edit Record', body, closeButton, saveButton)
    return e
}
