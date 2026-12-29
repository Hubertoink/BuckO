// Load with node --import only in the isolated integration test container.
import assert from 'node:assert/strict'
globalThis.fetch = async (url, opts) => {
  assert.equal(url, 'https://api.openai.com/v1/responses')
  const payload = JSON.parse(opts.body)
  const format = payload.text?.format?.name
  if (format === 'band_check') {
    const { messages, hint } = JSON.parse(payload.input)
    const m = messages.find((m) =>
      m.quotedHistory?.includes('Nova plays Ambient'),
    )
    assert.ok(m)
    const result = {
      name: 'Nova',
      city: 'Unbelegt',
      genres: ['Ambient', 'Fake'],
      sources: [
        { id: m.id, quote: 'Nova plays Ambient' },
        { id: m.id, quote: 'Unbelegt Fake' },
      ],
    }
    if (hint === 'Falscher Act') result.name = hint
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(result) }],
        },
      ],
    })
  }
  if (format === 'booking_review' || format === 'conversation') {
    const result =
      format === 'conversation'
        ? {
            status: 'open',
            date: '',
            venue: { id: 0, quote: '' },
            external: { id: 0, quote: '' },
          }
        : {
            type: 'reply',
            band: '',
            city: '',cityProof:'',
            genres: [],
            dates: [],
            evidence: '',
            confidence: 0.9,
            support: false,
            intent: 'overview',
            ruleHits: [],
          }
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(result) }],
        },
      ],
    })
  }
  if (payload.text?.format?.name?.startsWith('workspace_')) {
    const { sources, question } = JSON.parse(payload.input)
    const result =
      payload.text.format.name === 'workspace_draft'
        ? { text: 'Hallo!\n\nDanke für eure Nachricht.' }
        : sources
          ? {
              answer: 'Nicht verifizierte Modellantwort',
              findings: sources.map((r) => ({
                id: r.id,
                quote: r.text,
                band: r.sender,
                kind: 'application',
              })),
            }
          : {
              intent: question?.includes('Antwortentwurf')
                ? 'draft'
                : 'interest',
              terms: ['Sternfest'],
              from: '',
              until: '',
              artists: false,
              calendar: false,
              mail: true,
            }
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(result) }],
        },
      ],
    })
  }
  if (JSON.parse(payload.input).nights) {
    const {
      nights: [night],
    } = JSON.parse(payload.input)
    const url = 'https://www.instagram.com/p/test-post/'
    const results = [
      {
        channel: 'instagram',
        url,
        date: night.date,
        author: 'venue',
        quote: night.date + ' ' + night.bands.join(' + '),
      },
    ]
    return Response.json({
      status: 'completed',
      output: [
        { type: 'web_search_call', action: { sources: [{ url }] } },
        {
          type: 'message',
          content: [{ type: 'output_text', text: JSON.stringify(results) }],
        },
      ],
    })
  }
  assert.deepEqual(JSON.parse(payload.input), {
    name: 'Nova',
    city: '',
    website: 'https://nova.example/',
  })
  assert.equal(payload.tools[0].type, 'web_search')
  assert(!opts.body.includes('sam@example.org'))
  const source = 'https://nova.example/'
  const results = [
    { name: 'Nova', url: source, city: 'Berlin', genres: ['Rock'] },
    {
      name: 'Nova',
      url: 'https://nova.bandcamp.com/',
      city: 'Berlin',
      genres: ['Ambient'],
    },
    { name: 'Nova', url: 'https://unknown.example/', city: '', genres: [] },
    { name: 'Nova', url: 'https://invented.example/', genres: ['Falsch'] },
    { name: 'Other', url: 'https://other.example/', genres: ['Fremd'] },
  ]
  return Response.json({
    status: 'completed',
    output: [
      {
        type: 'web_search_call',
        action: {
          sources: [
            { url: source },
            { url: 'https://other.example/' },
            { url: 'https://nova.bandcamp.com/' },
            { url: 'https://unknown.example/' },
          ],
        },
      },
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(results) }],
      },
    ],
  })
}
