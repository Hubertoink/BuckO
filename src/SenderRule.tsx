import { useMemo, useState } from 'react'
import { Dialog } from '@mui/material'
import {
  ArrowRight,
  ChevronDown,
  FolderInput,
  ListFilter,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  comparisons,
  fields,
  matchesFilter,
  validFilter,
  type Condition,
  type MailFilter,
} from '../server/mail-filter'
import { useServer, api, refresh } from './Workspace'
import { useLetters, loadLetters, type Thread } from './Correspondence'
import { FolderEditor, folderLabel, useDestinations } from './Folders'

export function SenderRule({
  email = '',
  once,
  thread,
  sample,
  original,
  close,
}: {
  email?: string
  once?: boolean
  thread?: number
  sample?: Thread['messages'][number]
  original?: MailFilter
  close: () => void
}) {
  const config = useServer((s) => s.config)
  const targets = useDestinations()
  const threads = useLetters((s) => s.threads)
  const [folderDialog, create] = useState(false)
  const [rule, setRule] = useState<MailFilter>(
    () =>
      original || {
        id: '',
        mode: 'all',
        folder: once ? 4 : -1,
        imap: false,
        conditions: [{ field: 'email', op: 'equals', value: email }],
      },
  )
  const [existing, include] = useState(!!once)
  const [future, enable] = useState(!once)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const [status, finish] = useState('')
  const trash = rule.folder === 4
  const valid = validFilter({ ...rule, folder: 4 })
  const matches = useMemo(
    () =>
      !valid
        ? []
        : threads
            .filter((t) => thread === undefined || t.id === thread)
            .flatMap((t) =>
              t.messages
                .filter(
                  (m) => m.inbound && matchesFilter(rule, m, config?.user),
                )
                .map((m) => ({ m, thread: t.id })),
            )
            .sort((a, b) => b.m.stamp.localeCompare(a.m.stamp)),
    [rule, config?.user, thread, threads, valid],
  )
  const senders = new Set(matches.map(({ m }) => m.email.toLowerCase())).size
  const conversations = new Set(matches.map((x) => x.thread)).size
  const now = existing && !!matches.length
  const canSave =
    valid &&
    (trash || targets.some((t) => t.id === rule.folder)) &&
    (now || future)
  const title = original
    ? 'Regel bearbeiten'
    : once
      ? 'Mails verschieben'
      : 'Mailregel erstellen'
  function change(patch: Partial<MailFilter>) {
    setRule({ ...rule, imap: false, ...patch })
    include(false)
    fail('')
  }
  function update(i: number, patch: Partial<Condition>) {
    change({
      conditions: rule.conditions.map((c, j) =>
        i === j ? { ...c, ...patch } : c,
      ),
    })
  }
  function pickField(i: number, field: Condition['field']) {
    const c = rule.conditions[i]
    const from = c.field === 'email' && c.value.includes('@') ? c.value : email
    const value =
      field === 'domain'
        ? from.split('@')[1]
        : field === 'email'
          ? email
          : sample?.[field]
    update(i, {
      field,
      op: field === 'subject' ? 'contains' : 'equals',
      value: value || '',
    })
  }
  async function save() {
    if (!canSave || busy) return
    wait(true)
    fail('')
    try {
      const { moved, pending } = await api('sender-rule', {
        action: original ? 'edit' : future ? 'always' : 'once',
        id: original?.id,
        previous: original,
        rule,
        thread,
        ids: now ? matches.map(({ m }) => m.id) : [],
      })
      finish(
        [
          original ? 'Regel gespeichert.' : future && 'Regel aktiviert.',
          moved > 0 &&
            (trash
              ? moved +
                (moved === 1 ? ' Mail' : ' Mails') +
                ' im Bucko-Papierkorb.'
              : moved +
                (moved === 1 ? ' Verlauf' : ' Verläufe') +
                ' nach „' +
                folderLabel(rule.folder) +
                '“ verschoben.'),
          pending > 0 &&
            'Beim nächsten IMAP-Abruf werden die Originale verschoben.',
        ]
          .filter(Boolean)
          .join(' '),
      )
      await Promise.all([loadLetters(), refresh()])
    } catch (e) {
      fail(
        String(e).includes('409')
          ? 'Eine Regel mit diesen Bedingungen existiert bereits oder die Auswahl hat sich geändert. Bitte prüfe die Mailregeln.'
          : 'Änderung fehlgeschlagen. Prüfe Bedingungen und Zielordner.',
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      className="dialog filterDialog"
      open
      fullWidth
      maxWidth="sm"
      onClose={busy ? undefined : close}
      aria-label={title}
    >
      <div className="form senderRule">
        <div className="flex between">
          <h2>{title}</h2>
          <button
            className="icon"
            aria-label="Dialog schließen"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {status ? (
          <p role="status">{status}</p>
        ) : (
          <>
            <div className="filterHeading flex">
              <ListFilter />
              <strong>Wenn</strong>
              {rule.conditions.length > 1 && (
                <select
                  aria-label="Bedingungen verknüpfen"
                  value={rule.mode}
                  onChange={(e) =>
                    change({ mode: e.target.value as MailFilter['mode'] })
                  }
                >
                  <option value="all">alle Bedingungen zutreffen</option>
                  <option
                    value="any"
                    disabled={rule.conditions.some((c) => c.op === 'excludes')}
                  >
                    mindestens eine zutrifft
                  </option>
                </select>
              )}
            </div>
            {rule.conditions.map((c, i) => (
              <div className="filterCondition" key={i}>
                <select
                  aria-label={'Feld ' + (i + 1)}
                  value={c.field}
                  onChange={(e) =>
                    pickField(i, e.target.value as Condition['field'])
                  }
                >
                  {Object.entries(fields).map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={'Vergleich ' + (i + 1)}
                  disabled={c.field === 'domain'}
                  value={c.op}
                  onChange={(e) =>
                    update(i, { op: e.target.value as Condition['op'] })
                  }
                >
                  {Object.entries(comparisons)
                    .filter(([v]) => v !== 'excludes' || rule.mode === 'all')
                    .map(([v, name]) => (
                      <option key={v} value={v}>
                        {name}
                      </option>
                    ))}
                </select>
                <input
                  aria-label={'Wert ' + (i + 1)}
                  maxLength={300}
                  placeholder={
                    {
                      email: 'name@beispiel.de',
                      domain: 'beispiel.de',
                      sender: 'Name',
                      subject: 'Stichwort',
                    }[c.field]
                  }
                  value={c.value}
                  onChange={(e) => update(i, { value: e.target.value })}
                />
                {rule.conditions.length > 1 && (
                  <button
                    className="icon"
                    aria-label={'Bedingung ' + (i + 1) + ' entfernen'}
                    onClick={() =>
                      change({
                        conditions: rule.conditions.filter((_, j) => i !== j),
                      })
                    }
                  >
                    <X />
                  </button>
                )}
              </div>
            ))}
            {rule.conditions.length < 8 && (
              <button
                className="flex filterAdd"
                onClick={() =>
                  change({
                    conditions: [
                      ...rule.conditions,
                      { field: 'subject', op: 'contains', value: '' },
                    ],
                  })
                }
              >
                <Plus />
                Bedingung hinzufügen
              </button>
            )}
            <div className="filterHeading flex">
              <FolderInput />
              <strong>Dann verschieben nach</strong>
            </div>
            <div className="filterTarget">
              <select
                aria-label="Zielordner"
                value={rule.folder}
                onChange={(e) => change({ folder: +e.target.value })}
              >
                <option value={-1} disabled>
                  Zielordner wählen …
                </option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.path}
                  </option>
                ))}
                <option value={4}>Papierkorb</option>
              </select>
              <button className="btn flex" onClick={() => create(true)}>
                <Plus />
                Neuer Ordner
              </button>
            </div>
            {folderDialog && (
              <FolderEditor
                edit={{
                  parent: -1,
                  forRule: true,
                  after: (folder) => change({ folder }),
                }}
                close={() => create(false)}
              />
            )}
            <div className="filterPreview">
              {!valid ? (
                <span>
                  Bitte fülle die Bedingungen aus. Mindestens eine muss einen
                  positiven Treffer verlangen.
                </span>
              ) : (
                <details key={matches.length ? 'hits' : 'empty'}>
                  <summary>
                    <ChevronDown />
                    {matches.length === 1
                      ? '1 passende Mail'
                      : matches.length + ' passende Mails'}{' '}
                    · {senders} Absender
                    {thread !== undefined ? ' · Dieser Verlauf' : ''}
                  </summary>
                  <div>
                    {matches.map(({ m }) => (
                      <div key={m.id}>
                        <strong>{m.subject}</strong>
                        <small>
                          {m.email} ·{' '}
                          {new Date(m.stamp).toLocaleDateString('de-DE')}
                        </small>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
            {!original && (
              <label>
                <input
                  type="checkbox"
                  checked={future}
                  onChange={(e) => enable(e.target.checked)}
                />
                Regel für neue Mails aktivieren
              </label>
            )}
            <label>
              <input
                type="checkbox"
                disabled={!matches.length || rule.folder < 0}
                checked={now}
                onChange={(e) => include(e.target.checked)}
              />
              {trash || rule.folder < 0
                ? matches.length +
                  (matches.length === 1
                    ? ' vorhandene Mail'
                    : ' vorhandene Mails')
                : conversations +
                  (conversations === 1
                    ? ' passenden Verlauf'
                    : ' passende Verläufe')}{' '}
              jetzt verschieben
            </label>
            {trash && config?.mail && (
              <label>
                <input
                  type="checkbox"
                  checked={rule.imap}
                  onChange={(e) => setRule({ ...rule, imap: e.target.checked })}
                />
                Auch Originale im IMAP-Postfach verschieben
              </label>
            )}
            <p className="ruleNote">
              {rule.imap
                ? 'Originale aus dem IMAP-Eingang kommen in den Papierkorb des Anbieters. Dessen Löschfristen gelten. Wiederherstellen in Bucko gilt nur lokal.'
                : trash
                  ? 'Nur passende Eingänge landen im Bucko-Papierkorb. Die Originale bleiben im Postfach.'
                  : 'Ordner gelten für den gesamten Verlauf in Bucko. Die Originale bleiben im Postfach.'}
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="flex bottom">
          <button className="btn" disabled={busy} onClick={close}>
            {status ? 'Schließen' : 'Abbrechen'}
          </button>
          <span className="grow" />
          {!status && (
            <button
              className="btn primary"
              disabled={!canSave || busy}
              onClick={save}
            >
              {original
                ? now
                  ? 'Speichern und verschieben'
                  : 'Regel speichern'
                : future
                  ? now
                    ? 'Aktivieren und verschieben'
                    : 'Regel aktivieren'
                  : 'Jetzt verschieben'}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function FilterList() {
  const rules = useServer((s) => s.config?.senderRules)
  const pending = useServer((s) => s.config?.pendingTrash)
  const [editing, edit] = useState<MailFilter | null>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  return (
    <>
      <div className="flex between filterListTitle">
        <h3>Eingehende Mails</h3>
        <button className="flex filterAdd" onClick={() => edit(null)}>
          <Plus />
          Neue Regel
        </button>
      </div>
      <p>
        Für neue Mails gilt die erste passende Regel von oben. Neue Regeln
        stehen ganz oben.
      </p>
      {rules?.map((r) => (
        <div className="flex senderRow" key={r.id}>
          <button
            className="grow"
            onClick={() => edit(r)}
            title="Regel bearbeiten"
          >
            {r.conditions
              .map(
                (c) =>
                  fields[c.field] +
                  ' ' +
                  comparisons[c.op] +
                  ' „' +
                  c.value +
                  '“',
              )
              .join(r.mode === 'all' ? ' und ' : ' oder ')}
            <small className="flex">
              <ArrowRight />
              {folderLabel(r.folder)}
              {r.imap ? ' · auch IMAP' : ''}
              <Pencil style={{ marginLeft: 'auto' }} />
            </small>
          </button>
          <button
            className="icon"
            title="Regel entfernen"
            aria-label={'Regel entfernen für ' + r.conditions[0].value}
            disabled={busy}
            onClick={async () => {
              wait(true)
              fail(false)
              try {
                await api('sender-rule', {
                  action: 'remove',
                  id: r.id,
                  previous: r,
                  ids: [],
                })
                await refresh()
              } catch {
                fail(true)
              } finally {
                wait(false)
              }
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {error && (
        <p role="alert">
          Entfernen fehlgeschlagen. Bitte die Regeln erneut öffnen.
        </p>
      )}
      {!!pending && (
        <p role="status">
          {pending} ausstehende IMAP-Verschiebungen · siehe Einstellungen →
          E-Mail
        </p>
      )}
      {editing !== undefined && (
        <SenderRule
          original={editing || undefined}
          close={() => edit(undefined)}
        />
      )}
    </>
  )
}
