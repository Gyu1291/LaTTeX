// MAIN world: Overleaf exports the exact CodeMirror classes its editor uses.
// No native messaging or credentials cross this boundary.
(() => {
  if (window.__lattexV1) return
  const editors = new Set()

  window.addEventListener('UNSTABLE_editor:extensions', event => {
    const { CodeMirror, extensions } = event.detail
    const { ViewPlugin, isolateHistory } = CodeMirror
    extensions.push(ViewPlugin.define(view => {
      const entry = { view, isolateHistory, id: crypto.randomUUID(), revision: 0 }
      editors.add(entry)
      return {
        update(change) { if (change.docChanged) entry.revision++ },
        destroy() { editors.delete(entry) },
      }
    }))
  })

  function fileName(view) {
    const icon = [...view.dom.querySelectorAll('.ol-cm-breadcrumbs .material-symbols')]
      .find(node => node.textContent.trim() === 'description')
    const label = icon?.nextElementSibling
    const tree = document.querySelector('[role="treeitem"][aria-selected="true"] > [data-file-type="doc"]')
    return (label?.textContent || tree?.parentElement.getAttribute('aria-label') || 'Current file').slice(0, 180)
  }

  function editor(action, data) {
    const visible = [...editors].filter(({ view }) =>
      view.dom.isConnected && view.dom.getClientRects().length)
    if (visible.length !== 1) return { error: 'NO_EDITOR' }
    const { view, id, revision, isolateHistory } = visible[0]
    const { state } = view
    const { main, ranges } = state.selection
    const readOnly = state.readOnly || !view.contentDOM.isContentEditable
    if (action === 'apply') {
      if (readOnly) return { error: 'READ_ONLY' }
      const { snapshot, changes, replacement } = data
      const { from, to, source } = snapshot
      if (snapshot.id !== id || snapshot.revision !== revision ||
        state.sliceDoc(from, to) !== source) return { error: 'STALE' }
      const tx = state.update({
        changes,
        selection: snapshot.selected
          ? { anchor: from, head: from + replacement.length }
          : { anchor: Math.min(main.head, replacement.length) },
        annotations: isolateHistory?.of('full'), userEvent: 'input.lattex',
        scrollIntoView: true,
      })
      // Some Overleaf transaction filters normalize characters. Never silently
      // apply anything different from the exact text the user reviewed.
      const expected = state.doc.replace(from, to, state.toText(replacement))
      if (!tx.newDoc.eq(expected)) return { error: 'FILTERED' }
      view.dispatch(tx)
      if (!view.state.doc.eq(expected)) return { error: 'FILTERED' }
      view.focus()
      return { ok: true }
    }
    if (ranges.length !== 1) return { error: 'MULTIPLE' }
    const selected = !main.empty
    const from = selected ? main.from : 0
    const to = selected ? main.to : state.doc.length
    const info = {
      id, revision, name: fileName(view), readOnly, selected, from, to,
      line: state.doc.lineAt(from).number, lastLine: state.doc.lineAt(to).number,
    }
    if (action === 'read') {
      if (to - from > 80000) return { error: 'TOO_LONG' }
      return { ...info, source: state.sliceDoc(from, to) }
    }
    return info
  }
  Object.defineProperty(window, '__lattexV1', { value: editor })
  // Also works when installed after the editor has already mounted.
  if (document.readyState !== 'loading') window.dispatchEvent(new Event('editor:extension-loaded'))
})()
