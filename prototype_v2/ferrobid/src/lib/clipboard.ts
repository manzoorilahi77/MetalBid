/* Copy text to the clipboard and say whether it worked (FB-060).

   `navigator.clipboard` is missing on non-secure origins and can reject when the
   page is not focused or permission is denied. The old copy buttons ignored
   both and showed "copied" regardless. This tries the async API, falls back to
   a hidden textarea and execCommand, and reports the truth. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through to the textarea route
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}
