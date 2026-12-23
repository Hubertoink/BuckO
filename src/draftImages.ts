import { useLayoutEffect, useRef, useState } from 'react'
import type { ClipboardEvent } from 'react'
import DOMPurify from 'dompurify'
import { live } from './mode'
import { libraryId } from './mailDesign'
import { api } from './Workspace'

// Never restore remote images, pasted HTML, or temporary blob URLs into a draft.
export function safeHtml(value: string, draft: string) {
  const fragment = DOMPurify.sanitize(value, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: [
      'a',
      'b',
      'i',
      'strong',
      'em',
      'u',
      'ul',
      'ol',
      'li',
      'div',
      'br',
      'p',
      'img',
    ],
    ALLOWED_ATTR: [
      'href',
      'src',
      'alt',
      'data-icon',
      'data-block',
      'data-tone',
      'data-size',
      'data-bytes',
    ],
    ALLOWED_URI_REGEXP: /^(?:https?:\/\/|mailto:|\/api\/draft-images\/)/i,
    ADD_URI_SAFE_ATTR: [
      'data-icon',
      'data-bytes',
      'data-block',
      'data-tone',
      'data-size',
    ],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  })
  if (!fragment) return ''
  const prefixes = [draft, libraryId].map(
    (id) => '/api/draft-images/' + id + '/',
  )
  for (const img of fragment.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? ''
    if (
      live
        ? !prefixes.some(
            (prefix) =>
              src.startsWith(prefix) &&
              /^[0-9a-f-]{36}$/.test(src.slice(prefix.length)),
          )
        : !/^data:image\/(?:png|jpeg|gif);base64,[a-z0-9+/]+=*$/i.test(src)
    )
      img.remove()
  }
  const wrapper = document.createElement('template')
  wrapper.content.append(fragment)
  return wrapper.innerHTML
}

export async function storeImage(file: File, draft: string) {
  const image = await createImageBitmap(file)
  const pixels = image.width * image.height
  image.close()
  if (pixels > 64000000) throw Error('dimensions')
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  if (!live) return data
  const { id } = await api('draft-images', { draft, data: data.split(',')[1] })
  return '/api/draft-images/' + draft + '/' + id
}

export function useDraftImages(draft: string, inform: (s: string) => void) {
  const [pending, setPending] = useState(0)
  const urls = useRef(new Map<string, string>())
  useLayoutEffect(
    () => () => {
      for (const src of urls.current.keys()) URL.revokeObjectURL(src)
      urls.current.clear()
    },
    [draft],
  )

  function html(editor: HTMLDivElement) {
    if (!urls.current.size) return safeHtml(editor.innerHTML, draft)
    // Keep the preview in the editor for native undo/redo. Persist only finished uploads.
    const copy = document.createElement('template')
    copy.innerHTML = editor.innerHTML
    for (const img of copy.content.querySelectorAll<HTMLImageElement>(
      'img[src^="blob:"]',
    )) {
      const path = urls.current.get(img.src)
      if (path) img.src = path
      else img.remove()
    }
    return safeHtml(copy.innerHTML, draft)
  }

  function paste(e: ClipboardEvent<HTMLDivElement>) {
    const editor = e.currentTarget
    const files = Array.from(e.clipboardData.files).filter((f) =>
      f.type.startsWith('image/'),
    )
    if (!files.length) return false
    const existing = Array.from(editor.querySelectorAll('img'))
    const bytes =
      existing.reduce((n, img) => n + Number(img.dataset.bytes || 0), 0) +
      files.reduce((n, f) => n + f.size, 0)
    if (files.some((f) => !['image/png', 'image/jpeg'].includes(f.type)))
      inform('Bitte ein PNG- oder JPEG-Bild einfügen.')
    else if (existing.length + files.length > 20)
      inform('Maximal 20 Bilder pro Nachricht.')
    else if (bytes > (live ? 6 : 1) * 1024 * 1024)
      inform(
        live
          ? 'Maximal 6 MB an Bildern pro Nachricht.'
          : 'Maximal 1 MB an Bildern in der Demo.',
      )
    else {
      const previews = files.map((file) => {
        const src = URL.createObjectURL(file)
        urls.current.set(src, '')
        return { file, src }
      })
      const tags = previews
        .map(
          ({ src, file }) =>
            '<img alt="Bild" src="' + src + '" data-bytes="' + file.size + '">',
        )
        .join('')
      if (!document.execCommand('insertHTML', false, tags)) {
        inform('Bild konnte nicht eingefügt werden.')
        return true
      }
      setPending((n) => n + 1)
      void Promise.allSettled(
        previews.map(async ({ file, src }) => {
          const url = await storeImage(file, draft)
          if (urls.current.has(src)) urls.current.set(src, url)
        }),
      ).then((results) => {
        if (!editor.isConnected) return
        const failed = previews.filter(
          (_, i) => results[i].status === 'rejected',
        )
        for (const { src } of failed) {
          for (const img of editor.querySelectorAll('img'))
            if (img.src === src) img.remove()
          URL.revokeObjectURL(src)
          urls.current.delete(src)
        }
        // React's latest input handler also sees text typed during the upload.
        editor.dispatchEvent(new Event('input', { bubbles: true }))
        setPending((n) => n - 1)
        if (failed.length)
          inform('Bild konnte nicht gespeichert werden. Bitte erneut einfügen.')
      })
    }
    return true
  }
  return { html, paste, pending }
}
