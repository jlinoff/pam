// status messages
import { xget, xmk } from './lib.js'
import { clog } from './utils.js'

var STATUS_TIMEOUT = 1500

// Report a status message.
// The message is shown as text, never as HTML: messages can include text
// from the page or from a file (a file name, a field type), and markup in
// it must not be interpreted. Flagged by CodeQL as "DOM text reinterpreted
// as HTML" when it used innerHTML.
export function status(msg) {
    let e = xget('#status')
    e.replaceChildren(
        xmk('i').xClass('bi', 'bi-exclamation-octagon'),
        document.createTextNode('\u00a0' + msg))
    clog(msg)
}

// Report a status message for 1.5s, then clear it.
// Only this message is cleared: if another message has replaced it in the
// meantime (for example a lasting notice set by status()), that one stays.
export function statusBlip(msg) {
    status(msg)
    let shown = xget('#status').innerHTML
    setTimeout(() => {
        let e = xget('#status')
        if (e.innerHTML === shown) {
            e.innerHTML = '&nbsp;'
        }
    }, window.prefs.statusMsgDurationMS)
}
