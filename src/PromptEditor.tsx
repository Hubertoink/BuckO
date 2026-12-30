import { Plus, Trash2 } from 'lucide-react'

export type PromptRule = { prompt: string; enabled: boolean }

export function PromptEditor({
  rules,
  change,
}: {
  rules: PromptRule[]
  change: (rules: PromptRule[]) => void
}) {
  function update(index: number, patch: Partial<PromptRule>) {
    change(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  }
  return (
    <section className="promptEditor">
      <h3>Eigene KI-Regeln</h3>
      <p>
        Schreibe in eigenen Worten, was die KI berücksichtigen soll und welches
        Tag du bei einem Treffer sehen möchtest. KI-Regeln verschieben keine
        Mails. Für den Papierkorb nutze den Rechtsklick auf eine Mail und
        „Absenderregel erstellen“.
      </p>
      {rules.map((r, i) => (
        <div className="promptRule" key={i}>
          <div className="flex between">
            <strong>Regel {i + 1}</strong>
            <label className="flex">
              <input
                type="checkbox"
                checked={r.enabled}
                onChange={(e) => update(i, { enabled: e.target.checked })}
              />
              {r.enabled ? 'Aktiv' : 'Pausiert'}
            </label>
            <button
              className="icon"
              type="button"
              aria-label={'Regel ' + (i + 1) + ' löschen'}
              onClick={() => change(rules.filter((_, index) => index !== i))}
            >
              <Trash2 />
            </button>
          </div>
          <textarea
            autoFocus={!r.prompt}
            aria-label={'Regel ' + (i + 1)}
            rows={4}
            maxLength={1600}
            placeholder="Wenn …, dann …"
            value={r.prompt}
            onChange={(e) => update(i, { prompt: e.target.value })}
          />
        </div>
      ))}
      <button
        className="btn full"
        type="button"
        disabled={rules.length >= 20}
        onClick={() => change([...rules, { prompt: '', enabled: true }])}
      >
        <Plus />
        KI-Regel hinzufügen
      </button>
      <p>
        Aktive Regeln gehen bei künftigen Analysen als Kontext an OpenAI. Die KI
        ergänzt Tags mit Textbeleg. Sie verschickt keine Mails und bucht keine
        Termine. Änderungen gelten nach „Einstellungen speichern“.
      </p>
    </section>
  )
}
