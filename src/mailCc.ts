import type { Thread } from './Correspondence'

type Letter = Thread['messages'][number]
const key = (address?: string) => address?.trim().toLowerCase()

export function visibleCc(
  message: Letter,
  thread: Thread,
  own?: string,
  primary?: string,
) {
  const seen = new Set(
    [own, primary, message.email, message.to, ...(message.toList ?? [])].map(
      key,
    ),
  )
  const people = []
  for (const address of message.ccList ?? []) {
    const email = key(address)
    if (!email || seen.has(email)) continue
    seen.add(email)
    // Older imports stored Cc addresses without their display names.
    let name = message.ccNames?.[email]
    for (let i = thread.messages.length - 1; !name && i >= 0; i--) {
      const m = thread.messages[i]
      if (key(m.email) === email && key(m.sender) !== email) name = m.sender
      if (key(m.to) === email && key(m.recipientName) !== email)
        name ||= m.recipientName
      name ||= m.ccNames?.[email]
    }
    people.push({ email, name: name || email })
  }
  return people
}
