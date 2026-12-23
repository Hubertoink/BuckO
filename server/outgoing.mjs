import { inlineImages } from './draft-images.mjs'
import { createTransport } from 'nodemailer'
import { parseFragment } from 'parse5'
import { address } from './contacts.mjs'
import { decode, mailboxClient } from './organize.mjs'

// A saved IMAP password must never go to an arbitrary SMTP host.
export function smtpHost(mail) {
  if (mail?.host?.toLowerCase() === 'imap.strato.de' && address(mail.user))
    return 'smtp.strato.de'
}
function smtp(mail) {
  const host = smtpHost(mail)
  if (!host) throw Error('SMTP unavailable')
  return createTransport({
    host,
    port: 465,
    secure: true,
    auth: { user: mail.user, pass: mail.password },
    tls: { servername: host, rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
  })
}
const allowed = new Set('b strong i em u ul ol li div br p a'.split(' '))
const escapeHtml = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const palette = {
  iris: '#bda6ff',
  mint: '#80deb9',
  rose: '#ffa7ce',
  sun: '#ffcf85',
  sky: '#9dcfff',
}
function render(node, images, depth = 0) {
  if (depth > 60) throw Error('Nested HTML')
  if (node.nodeName === '#text')
    return escapeHtml(node.value).replace(/\r?\n/g, '<br>')
  const tag = node.tagName
  const attr = (name) => node.attrs?.find((a) => a.name === name)?.value
  const block = attr('data-block')
  if (tag === 'img') return images.render(attr('src'), block === 'logo')
  if (tag === 'br') return '<br>'
  const text = (node.childNodes || [])
    .map((n) => render(n, images, depth + 1))
    .join('')
  if (!allowed.has(tag)) return text
  // Styles are rebuilt from fixed design tokens. Never forward user CSS.
  if (block) {
    const key = attr('data-tone')
    const color = Object.hasOwn(palette, key) ? palette[key] : palette.iris
    const px =
      attr('data-size') === 'small'
        ? 13
        : attr('data-size') === 'large'
          ? 18
          : 15
    if (tag === 'a' && ['button', 'social'].includes(block)) {
      const dest = attr('href')
      if (!dest || !URL.canParse(dest)) return text
      const u = new URL(dest)
      if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password)
        return text
      const style =
        block === 'button'
          ? 'display:inline-block;background:' +
            color +
            ';padding:11px 18px;font-weight:bold;color:#191821;text-decoration:none'
          : 'font-weight:bold;text-decoration:underline;color:inherit'
      return (
        '<a href="' +
        escapeHtml(u.href) +
        '" style="' +
        style +
        '">' +
        (block === 'social' ? images.icon(attr('data-icon')) : '') +
        text +
        '</a>'
      )
    }
    if (tag === 'div') {
      const box = {
        line: 'border-top:2px solid ' + color + ';font-size:0;line-height:0',
        event:
          'border-left:4px solid ' +
          color +
          ';padding:10px 16px;background:#24232e;color:#ffffff',
        banner:
          'font-size:24px;padding:22px;font-weight:bold;color:#181720;background:' +
          color +
          ';background-image:linear-gradient(115deg,' +
          color +
          ',#ffd1b3)',
        heading: 'font-size:' + (px + 5) + 'px;font-weight:bold',
        signature: 'margin-top:24px',
        text: '',
        photo: '',
        logo: '',
        links: '',
      }
      if (Object.hasOwn(box, block))
        return (
          '<div style="font-family:Arial,sans-serif;font-size:' +
          px +
          'px;line-height:1.55;margin-bottom:14px;' +
          box[block] +
          '">' +
          text +
          '</div>'
        )
    }
  }
  if (tag === 'a') {
    // Rebuild links from visible text, never from untrusted attributes.
    const raw = node.childNodes?.length === 1 && node.childNodes[0].value
    if (!raw) return text
    const href = address(raw)
      ? 'mailto:' + raw
      : /^(?:www\.|youtu\.be\/|(?:music\.)?youtube\.com\/)/i.test(raw)
        ? 'https://' + raw
        : raw
    if (
      !/^(?:mailto:|https?:\/\/)/i.test(href) ||
      /[\s"<>]/.test(href) ||
      !URL.canParse(href)
    )
      return text
    return '<a href="' + escapeHtml(href) + '">' + text + '</a>'
  }
  return '<' + tag + '>' + text + '</' + tag + '>'
}

export async function composeMail(d, from, parent = {}, query) {
  const list = (s) => (s ? s.split(',').map((a) => address(a)) : [])
  const to = list(d.to),
    cc = list(d.cc),
    bcc = list(d.bcc)
  const recipients = [...new Set([...to, ...cc, ...bcc])]
  if (
    !to.length ||
    recipients.length > 50 ||
    !address(from) ||
    recipients.some(
      (a) => !a || !/^[a-z0-9._%+'-]+@[a-z\d.-]+\.[a-z\d-]+$/i.test(a),
    ) ||
    !d.subject?.trim() ||
    d.subject.length > 300 ||
    /[\x00-\x1f]/.test(d.subject) ||
    typeof d.body !== 'string' ||
    d.body.length > 24000 ||
    d.html?.length > 200000
  )
    throw Error('Invalid mail')
  const images = inlineImages(d.id)
  const html = d.html ? render(parseFragment(d.html), images) : undefined
  const attachments = await images.attachments(query)
  if (!attachments.length && !d.body.trim()) throw Error('Empty mail')
  const valid = (s) =>
    typeof s === 'string' && /^<[^<>\s\x00-\x1f]{1,500}>$/.test(s)
  const inReplyTo = valid(parent.messageId) ? parent.messageId : undefined
  const references = inReplyTo
    ? [...new Set([...(parent.refs || []).filter(valid).slice(-20), inReplyTo])]
    : undefined
  const composer = createTransport({
    streamTransport: true,
    buffer: true,
    newline: 'windows',
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const { message: raw, messageId } = await composer.sendMail({
    from,
    to,
    cc,
    subject: d.subject,
    text: d.body.trim() ? d.body : '[Bild]',
    html,
    attachments,
    inReplyTo,
    references,
  })
  return { raw, messageId, envelope: { from, to: recipients } }
}

async function archive(mail, folder, { raw, messageId }) {
  if (!folder) return false
  const client = await mailboxClient(mail)
  try {
    await client.connect()
    await client.mailboxOpen(folder, { readOnly: true })
    const ids = await client.search(
      { header: { 'message-id': messageId } },
      { uid: true },
    )
    if (!Array.isArray(ids)) return false
    if (!ids.length) await client.append(folder, raw, ['\\Seen'])
    return true
  } finally {
    client.close()
  }
}

export function outgoing({
  query,
  letters,
  check,
  transport = smtp,
  copy = archive,
}) {
  return async (config, body) => {
    const mail = config.mail
    check(smtpHost(mail), 409)
    const client = transport(mail)
    if (body.action === 'verify') {
      try {
        await client.verify()
        return { ok: true }
      } catch (e) {
        return { ok: false, auth: e.code === 'EAUTH' }
      }
    }
    const d = body.draft
    check(
      body.action === 'send' &&
        body.confirmed === true &&
        body.from === mail.user &&
        d?.sent === false &&
        /^[a-f0-9-]{36}$/i.test(d.id),
    )
    const {
      rows: [parent],
    } = d.replyTo
      ? await query(
          'SELECT data FROM letters WHERE inbound_id=$1 OR (sent AND id=$2) ORDER BY sent DESC LIMIT 1',
          [d.replyTo, d.replySentId || null],
        )
      : { rows: [] }
    let message
    try {
      message = await composeMail(d, mail.user, parent?.data, query)
    } catch {
      return { status: 'invalid' }
    }
    const { rowCount } = await query(
      "INSERT INTO mail_dispatch(draft,status) SELECT $1,'pending' FROM bucko_workspace WHERE id=1 AND EXISTS(SELECT 1 FROM jsonb_array_elements(state->'drafts') AS item WHERE item=$2::jsonb) ON CONFLICT DO NOTHING",
      [d.id, d],
    )
    if (!rowCount) {
      const {
        rows: [prior],
      } = await query('SELECT status FROM mail_dispatch WHERE draft=$1', [d.id])
      return {
        status:
          prior?.status === 'sent' ? 'already' : prior ? 'unknown' : 'stale',
      }
    }
    let report
    try {
      // Bcc is only in the SMTP envelope. No hidden recipient in the MIME.
      report = await client.sendMail({
        raw: message.raw,
        envelope: message.envelope,
      })
    } catch (e) {
      if (
        e.responseCode >= 400 ||
        ['EAUTH', 'EDNS', 'ECONNECTION', 'ETLS', 'EENVELOPE'].includes(
          e.code,
        ) ||
        e.command === 'CONN'
      ) {
        await query(
          "DELETE FROM mail_dispatch WHERE draft=$1 AND status='pending'",
          [d.id],
        )
        return { status: e.code === 'EAUTH' ? 'auth' : 'failed' }
      }
      await query("UPDATE mail_dispatch SET status='unknown' WHERE draft=$1", [
        d.id,
      ])
      return { status: 'unknown' }
    }
    const rejected = report.rejected || []
    const status = rejected.length ? 'partial' : 'sent'
    await query('UPDATE mail_dispatch SET status=$2 WHERE draft=$1', [
      d.id,
      status,
    ])
    let saved = false,
      copied = false
    try {
      await letters.save(await decode(message.raw))
      saved = true
      await query(
        "INSERT INTO contacts(address,label,manual) SELECT unnest($1::text[]),'',false ON CONFLICT DO NOTHING",
        [
          message.envelope.to.filter(
            (a) => a !== address(mail.user) && !rejected.includes(a),
          ),
        ],
      )
    } catch {}
    try {
      copied = await copy(mail, config.outbox?.folder, message)
    } catch {}
    return { status, rejected, saved, copied }
  }
}
