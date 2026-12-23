import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  RemoveFormatting,
} from 'lucide-react'

const commands = [
  ['bold', 'Fett', Bold],
  ['italic', 'Kursiv', Italic],
  ['underline', 'Unterstrichen', Underline],
  ['insertUnorderedList', 'Aufzählung', List],
  ['insertOrderedList', 'Nummerierung', ListOrdered],
  ['removeFormat', 'Formatierung entfernen', RemoveFormatting],
] as const

export function activeFormats() {
  return commands
    .filter(
      ([cmd]) => cmd !== 'removeFormat' && document.queryCommandState(cmd),
    )
    .map(([cmd]) => cmd)
}

export function FormatButtons({
  format,
  pressed,
}: {
  format: (cmd: string) => void
  pressed?: string[]
}) {
  return (
    <>
      {commands.map(([cmd, title, Glyph]) => (
        <button
          type="button"
          key={cmd}
          className="icon"
          aria-pressed={
            cmd === 'removeFormat' || !pressed
              ? undefined
              : pressed.includes(cmd)
          }
          title={title}
          aria-label={title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => format(cmd)}
        >
          <Glyph />
        </button>
      ))}
    </>
  )
}
