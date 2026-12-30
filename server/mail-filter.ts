// Shared by the browser preview and the Node importer.
export const fields = {
  email: 'E-Mail-Adresse',
  domain: 'Domain',
  sender: 'Absendername',
  subject: 'Betreff',
}
export const comparisons = {
  equals: 'ist',
  contains: 'enthält',
  starts: 'beginnt mit',
  ends: 'endet mit',
  excludes: 'enthält nicht',
}
export type Condition = {
  field: keyof typeof fields
  op: keyof typeof comparisons
  value: string
}
export type MailFilter = {
  id: string
  mode: 'all' | 'any'
  conditions: Condition[]
  folder: number
  imap: boolean
}
type Header = { email: string; sender: string; subject: string; sent?: boolean }

const normalize = (s: string) => s.trim().normalize('NFC').toLowerCase()

export function validFilter(rule: MailFilter) {
  return (
    rule &&
    (rule.mode === 'all' || rule.mode === 'any') &&
    Number.isInteger(rule.folder) &&
    ([0, 3, 4, 5].includes(rule.folder) ||
      (rule.folder >= 6 && rule.folder <= 32767)) &&
    typeof rule.imap === 'boolean' &&
    (!rule.imap || rule.folder === 4) &&
    Array.isArray(rule.conditions) &&
    rule.conditions.length > 0 &&
    rule.conditions.length <= 8 &&
    rule.conditions.every((c) => {
      if (
        !c ||
        typeof c.field !== 'string' ||
        typeof c.op !== 'string' ||
        !Object.hasOwn(fields, c.field) ||
        !Object.hasOwn(comparisons, c.op) ||
        typeof c.value !== 'string' ||
        !c.value.trim() ||
        c.value.length > 300
      )
        return false
      if (c.field === 'domain')
        return (
          c.op === 'equals' &&
          /^@?[^@\s.]+(?:\.[^@\s.]+)+$/.test(c.value.trim())
        )
      if (c.field === 'email' && c.op === 'equals')
        return /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(c.value.trim())
      return c.op !== 'excludes' || rule.mode === 'all'
    }) &&
    rule.conditions.some((c) => c.op !== 'excludes')
  )
}

export function matchesFilter(rule: MailFilter, mail: Header, own = '') {
  const email = normalize(mail.email || '')
  if (mail.sent || !email.includes('@') || email === normalize(own))
    return false
  function match({ field, op, value }: Condition) {
    const term = normalize(value)
    if (!term) return false
    if (field === 'domain')
      return email.split('@')[1] === term.replace(/^@/, '')
    const text = normalize(mail[field] || '')
    switch (op) {
      case 'equals':
        return text === term
      case 'contains':
        return text.includes(term)
      case 'starts':
        return text.startsWith(term)
      case 'ends':
        return text.endsWith(term)
      case 'excludes':
        return !text.includes(term)
    }
  }
  return rule.mode === 'all'
    ? rule.conditions.every(match)
    : rule.conditions.some(match)
}
