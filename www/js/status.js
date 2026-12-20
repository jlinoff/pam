// status messages
import { xget } from './lib.js'
import { clog } from './utils.js'

var STATUS_TIMEOUT = 1500
var STATUS_ICON = '<i class="bi bi-exclamation-octagon"></i>'

// Report a status message.
export function status(msg) {
    let e = xget('#status')
    e.innerHTML = STATUS_ICON + '&nbsp;' + msg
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
