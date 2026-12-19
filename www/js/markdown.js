// markdown.js — a deliberately small markdown renderer for viewing notes.
//
// Used only by the per-field view toggle on textarea fields (field.js): the
// stored value is always plain text, and rendering is a temporary way of
// looking at it. Nothing rendered here is ever saved.
//
// Escape first, then format. Every piece of user text goes through
// escapeHtml() before any markup is added, and the only markup added is the
// small fixed set of tags below, so the input cannot produce elements,
// attributes or URLs of its own.
//
// Supported:
//   - pipe tables (header row, delimiter row, optional :--: alignment)
//   - headings (# to ######), shown at modest sizes
//   - bullet lists (-, *, +) and numbered lists (1. or 1)), one level
//   - fenced code blocks (```) and inline code (`code`)
//   - **bold**, __bold__, *italic*, _italic_, ~~strikethrough~~
//   - paragraphs; a single line break is kept as a line break
//
// Deliberately not supported, and shown as plain text:
//   - raw HTML
//   - images (a remote image would tell its server when a record was viewed)
//   - links (a password manager should not turn note text into clickable
//     destinations; url fields already exist for that)
//   - nested lists, block quotes, footnotes and other extensions
//
// No dependencies: a vendored or CDN markdown library would add a supply
// chain to a password manager for a convenience feature.

import { escapeHtml } from './utils.js'

const FENCE = /^\s*```/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const BULLET = /^\s*[-*+]\s+(.*)$/
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/
const DELIMITER_CELL = /^\s*:?-+:?\s*$/

/**
 * Render markdown text as HTML using the subset described above.
 * @param {string} text The stored note text.
 * @returns {string} HTML containing only the renderer's own tags.
 */
export function renderMarkdown(text) {
    const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
    const out = []
    let i = 0
    while (i < lines.length) {
        const line = lines[i]
        if (line.trim() === '') {
            i++
        } else if (FENCE.test(line)) {
            i = renderFence(lines, i, out)
        } else if (HEADING.test(line)) {
            const m = line.match(HEADING)
            // Heading levels map to h4..h6 so a note never shouts over the
            // record title.
            const level = Math.min(m[1].length + 3, 6)
            out.push(`<h${level} class="x-md-heading">${renderInline(m[2])}</h${level}>`)
            i++
        } else if (isTableStart(lines, i)) {
            i = renderTable(lines, i, out)
        } else if (BULLET.test(line) || NUMBERED.test(line)) {
            i = renderList(lines, i, out)
        } else {
            i = renderParagraph(lines, i, out)
        }
    }
    return out.join('\n')
}

/**
 * Render the inline formatting of one line or table cell.
 * @param {string} text Raw text.
 * @returns {string} HTML.
 */
export function renderInline(text) {
    // Code spans first: their contents are shown exactly, with no further
    // formatting. Split on backtick runs and treat odd pieces as code.
    const parts = String(text).split(/`([^`]*)`/)
    return parts.map((part, idx) => {
        if (idx % 2 === 1) {
            return `<code>${escapeHtml(part)}</code>`
        }
        return formatEmphasis(escapeHtml(part))
    }).join('')
}

// Applied to text that is already escaped. The markers (* _ ~) are not
// characters escapeHtml changes, so matching them cannot split an entity,
// and the captured content is already safe.
function formatEmphasis(escaped) {
    return escaped
        .replace(/\*\*(?=\S)(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^\w])__(?=\S)(.+?)__(?!\w)/g, '$1<strong>$2</strong>')
        .replace(/\*(?=\S)(.+?)\*/g, '<em>$1</em>')
        .replace(/(^|[^\w])_(?=\S)(.+?)_(?!\w)/g, '$1<em>$2</em>')
        .replace(/~~(?=\S)(.+?)~~/g, '<del>$1</del>')
}

function renderFence(lines, start, out) {
    const body = []
    let i = start + 1
    while (i < lines.length && !FENCE.test(lines[i])) {
        body.push(lines[i])
        i++
    }
    out.push(`<pre class="x-md-code"><code>${escapeHtml(body.join('\n'))}</code></pre>`)
    return i + 1  // skip the closing fence (or run off the end if unclosed)
}

function renderParagraph(lines, start, out) {
    const body = []
    let i = start
    while (i < lines.length && lines[i].trim() !== '' && !startsBlock(lines, i)) {
        body.push(renderInline(lines[i].trim()))
        i++
    }
    out.push(`<p class="x-md-p">${body.join('<br>')}</p>`)
    return i
}

function startsBlock(lines, i) {
    const line = lines[i]
    return FENCE.test(line) || HEADING.test(line) || BULLET.test(line) ||
        NUMBERED.test(line) || isTableStart(lines, i)
}

function renderList(lines, start, out) {
    const numbered = NUMBERED.test(lines[start])
    const pattern = numbered ? NUMBERED : BULLET
    const tag = numbered ? 'ol' : 'ul'
    const items = []
    let i = start
    while (i < lines.length && pattern.test(lines[i])) {
        items.push(`<li>${renderInline(lines[i].match(pattern)[1])}</li>`)
        i++
    }
    out.push(`<${tag} class="x-md-list">${items.join('')}</${tag}>`)
    return i
}

/**
 * Split a table row into raw cell texts. A backslash-escaped pipe (\|) is
 * part of the cell, not a separator.
 * @param {string} line One table row.
 * @returns {string[]} The cells, trimmed, with \| turned back into |.
 */
export function splitTableRow(line) {
    let row = line.trim()
    if (row.startsWith('|')) {
        row = row.slice(1)
    }
    if (row.endsWith('|') && !row.endsWith('\\|')) {
        row = row.slice(0, -1)
    }
    // Protect escaped pipes with a placeholder rather than a lookbehind,
    // which older Safari (iPad) versions do not support.
    const PIPE = '\u0000'
    return row.replace(/\\\|/g, PIPE).split('|')
        .map((cell) => cell.trim().split(PIPE).join('|'))
}

function isTableStart(lines, i) {
    if (i + 1 >= lines.length || !lines[i].includes('|')) {
        return false
    }
    const cells = splitTableRow(lines[i + 1])
    return cells.length > 0 && lines[i + 1].includes('-') &&
        cells.every((cell) => DELIMITER_CELL.test(cell))
}

function alignmentClass(delimiter) {
    const left = delimiter.startsWith(':')
    const right = delimiter.endsWith(':')
    if (left && right) {
        return 'text-center'
    }
    if (right) {
        return 'text-end'
    }
    return 'text-start'
}

// Each cell carries its raw text in data-md-copy and a copy button, so a
// single value (one backup code, one account number) can be copied from a
// rendered table. field.js wires the buttons up.
function renderCell(tag, raw, align) {
    return `<${tag} class="${align}">${renderInline(raw)}` +
        `<button type="button" class="btn btn-sm p-0 ms-1 x-md-copy" ` +
        `title="copy this cell" data-md-copy="${escapeHtml(raw)}">` +
        '<i class="bi bi-clipboard"></i></button>' +
        `</${tag}>`
}

function renderTable(lines, start, out) {
    const header = splitTableRow(lines[start])
    const aligns = splitTableRow(lines[start + 1]).map(alignmentClass)
    const cols = header.length
    const alignOf = (c) => aligns[c] || 'text-start'
    const headerHtml = header.map((cell, c) => renderCell('th', cell, alignOf(c))).join('')
    const rows = []
    let i = start + 2
    while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        const cells = splitTableRow(lines[i])
        const tds = []
        for (let c = 0; c < cols; c++) {
            tds.push(renderCell('td', c < cells.length ? cells[c] : '', alignOf(c)))
        }
        rows.push(`<tr>${tds.join('')}</tr>`)
        i++
    }
    out.push('<table class="table table-sm table-bordered x-md-table">' +
             `<thead><tr>${headerHtml}</tr></thead>` +
             `<tbody>${rows.join('')}</tbody></table>`)
    return i
}
