import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { live } from './mode'

export const states = [
  'Neu',
  'Interessant',
  'In Prüfung',
  'Angefragt',
  'Warten auf Rückmeldung',
  'In Verhandlung',
  'Zugesagt',
  'Abgesagt',
  'Zurückgestellt',
  'Archiviert',
]
export const colors = [
  '#eab9dd',
  '#be9afa',
  '#f9c565',
  '#79b8ff',
  '#e89acb',
  '#80d7ec',
  '#6cd8a3',
  '#fe7878',
  '#b6bac0',
  '#aaa',
]
export const folders = [
  'Posteingang',
  'Entwürfe',
  'Gesendet',
  'Archiv',
  'Papierkorb',
]
export const calendarColors = ['#bab0fa', '#f6c56a', '#75d9af']
export const kinds = ['Anfrage', 'Option', 'Bestätigt']
export const day = (date: string) => new Date(date + 'T12:00:00')
export const dateKey = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
export const pretty = (date: string) =>
  day(date).toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
export const today = dateKey(new Date())
const info = [
  [
    'Velvet Static',
    'Berlin',
    'Post-Punk',
    'Indie Rock',
    'Mara Klein',
    'Northern Lights',
    'Booking-Anfrage – Herbsttour 2027',
    '10:42',
    0,
    4,
    ['2027-10-15', '2027-10-16'],
    'Hey liebes Kesselhaus-Team,\n\nwir sind Velvet Static, eine vierköpfige Post-Punk-Band aus Berlin. Im Oktober sind wir mit unserer neuen EP „Northern Lights“ auf Tour und würden super gerne bei euch spielen.\n\nHättet ihr am 15. oder 16. Oktober 2027 noch einen Slot frei? Wir sind flexibel und spielen auch gerne als Support.\n\nAnbei findet ihr unsere aktuelle Single und das EPK.\n\nLiebe Grüße aus Berlin\nMara',
  ],
  [
    'Blue Hours',
    'Köln',
    'Shoegaze',
    'Dream Pop',
    'Tom Reuter',
    'Into Blue',
    'Support für eure Show im Oktober',
    '09:18',
    1,
    5,
    ['2027-10-08'],
    'Hallo zusammen,\n\nwir suchen einen Support-Slot für den 8. Oktober. Mit unserem neuen Set können wir 30 bis 45 Minuten spielen. Wie sieht es bei euch aus?\n\nBeste Grüße\nTom',
  ],
  [
    'Mina West',
    'Hamburg',
    'Art Pop',
    'Electronic',
    'Lina West',
    'Open Season',
    'Re: Tourdaten & Konditionen',
    '08:56',
    5,
    4,
    ['2027-10-22'],
    'Hi Nikolas,\n\nder 22. passt! Können wir für das Trio eine Übernachtung und einen Soundcheck ab 16 Uhr einplanen? Vor der Zusage müssten wir noch über die Gage sprechen.\n\nViele Grüße\nLina',
  ],
  [
    'The Howlers',
    'Leipzig',
    'Garage Rock',
    'Punk',
    'Jan Roth',
    'Shadow',
    'Neue Single & Live-Termine',
    'Gestern',
    0,
    0,
    ['2027-10-29', '2027-10-30'],
    'Hi Kesselhaus,\n\nunsere Single „Shadow“ ist draußen. Wir würden sie Ende Oktober gerne bei euch vorstellen. Habt ihr noch Platz für ein lautes Trio?\n\nBis bald\nJan',
  ],
  [
    'Low Signal',
    'Dresden',
    'Electronic',
    'Ambient',
    'Robin Beck',
    'Phase Shift',
    'Live-Set für die Clubnacht',
    'Gestern',
    2,
    3,
    ['2027-10-16'],
    'Hi,\n\nhier wie besprochen ein Ausschnitt aus dem neuen Live-Set. Der 16. wäre unser Wunschtermin. Wir bringen unsere eigenen Synths mit.\n\nViele Grüße\nRobin',
  ],
  [
    'Soft Collapse',
    'Wien',
    'Dream Pop',
    'Shoegaze',
    'Elif Braun',
    'Fade Out',
    'Re: Technischer Rider',
    'Gestern',
    6,
    5,
    ['2027-10-09'],
    'Hallo liebes Team,\n\nalles steht für den 9. Oktober! Wir sind ab 17 Uhr am Club. Schickt uns bitte noch den Kontakt für den Einlass.\n\nDanke und bis bald\nElif',
  ],
  [
    'Burning Palms',
    'Bremen',
    'Stoner Rock',
    'Grunge',
    'Ben Kurz',
    'Reverb',
    'Booking für den Herbst',
    '18. Dez.',
    0,
    0,
    ['2027-10-23'],
    'Hallo,\n\nwir sind im Herbst unterwegs und könnten noch den 23. Oktober anbieten. Hört doch mal in unser Set rein.\n\nGrüße\nBen',
  ],
  [
    'June & July',
    'Basel',
    'Indie Pop',
    'Folk',
    'Eva Graf',
    'Satellites',
    'Bestätigung für den 2. Oktober',
    '17. Dez.',
    6,
    4,
    ['2027-10-02'],
    'Hey Nikolas,\n\nvielen Dank für die Bestätigung. Wir freuen uns auf den Abend bei euch! Unser neues EPK findet ihr im Anhang.\n\nLiebe Grüße\nEva',
  ],
] as const
export const bands = info.map(
  (
    [
      name,
      city,
      genre,
      genre2,
      sender,
      song,
      subject,
      time,
      status,
      rating,
      dates,
      body,
    ],
    id,
  ) => ({
    id,
    group: id,
    automatic: false,
    to: 'booking@kesselhaus.example',
    name: String(name),
    city,
    bandTags: [genre, genre2] as string[],
    mailTags: [] as string[],
    sender,
    song,
    subject,
    time,
    status: Number(status),
    rating: Number(rating),
    dates: [...dates] as string[],
    body,
    email: 'booking@' + name.toLowerCase().replace(/[^a-z]/g, '') + '.example',
    unread: [1, 2, 3, 6].includes(id),
    star: [1, 5].includes(id),
    folder: 0,
    note: '',
    history: [] as string[],
  }),
)
export type ResearchDecision = {
  alias?: string
  source: string
  accepted: boolean
  links: string[]
  city: string
  genres: string[]
}

export type Band = Omit<
  (typeof bands)[number],
  'city' | 'sender' | 'song' | 'body' | 'subject' | 'time'
> & {
  city: string
  cityEdited?: boolean
  genresEdited?:boolean
  originalEmail?: string
  contactName?: string
  deleted?: boolean
  sender: string
  song: string
  body: string
  subject: string
  time: string
  website?: string
  profileLinks?: string[]
  webResearch?: boolean
  researchApplied?: boolean
  researchDecisions?: ResearchDecision[]
  press?: { text: string; source: string; summary?: string; mail?: number }
  approvedCover?: string
  manual?: boolean
  sourceThread?: number
  receivedId?: number
  receivedAt?: string
  source?: string
  category?: string
}
export type Slot = {
  sourceThread?: number
  sourceMail?: number
  id: string
  band: number
  date: string
  time: string
  kind: number
  role: string
}
const slots: Slot[] = bands.flatMap((b) =>
  b.dates.map((date, i) => ({
    id: b.id + '-' + i,
    band: b.id,
    date,
    time: '20:00',
    role: b.id === 1 ? 'Support' : 'Headliner',
    kind: b.status === 6 ? 2 : [2, 4].includes(b.id) ? 1 : 0,
  })),
)
export type Draft = {
  forwardOf?: number
  replyTo?: number
  replySentId?: number
  id: string
  to: string
  cc: string
  bcc: string
  subject: string
  body: string
  html?: string
  band: number
  sent: boolean
}
export const emptyDraft = (band = -1): Draft => ({
  id: crypto.randomUUID(),
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  body: '',
  band,
  sent: false,
})
type DB = {
  mailDesign?: import('./mailDesign').Library
  artists: Band[]
  events: Slot[]
  drafts: Draft[]
  patch: (id: number, values: Partial<Band>, reason?: string) => void
  saveSlot: (event: Slot, remove?: boolean) => void
  saveDraft: (draft: Draft, remove?: boolean) => void
  reset: () => void
}
const log = (b: Band, reason?: string) =>
  reason
    ? [
        new Date().toLocaleString('de-DE', {
          dateStyle: 'short',
          timeStyle: 'short',
        }) +
          ' · ' +
          reason,
        ...b.history,
      ]
    : b.history
export const useDB = create<DB>()(
  persist(
    (set) => ({
      artists: live ? [] : bands,
      events: live ? [] : slots,
      drafts: [],
      patch: (id, v, reason) => {
        if(v.bandTags!==undefined)v={...v,genresEdited:true}
        set((s) => ({
          artists: s.artists.map((b) =>
            b.id === id
              ? {
                  ...b,
                  ...v,
                  ...(v.email !== undefined && !b.manual
                    ? { originalEmail: b.originalEmail ?? b.email }
                    : {}),
                  history: log(b, reason),
                }
              : live && b.group === s.artists[id].group
                ? {
                    ...b,
                    ...(v.email !== undefined && !b.manual
                      ? { originalEmail: b.originalEmail ?? b.email }
                      : {}),
                    ...Object.fromEntries(
                      Object.entries(v).filter(([k]) =>
                        [
                          'rating',
                          'bandTags',
                          'note',
                          'name',
                          'website',
                          'profileLinks',
                          'researchDecisions',
                          'press',
                          'approvedCover',
                          'email',
                          'contactName',
                          'city',
                          'cityEdited','genresEdited',
                          'deleted',
                        ].includes(k),
                      ),
                    ),
                  }
                : b,
          ),
        }))},
      saveSlot: (event, remove) =>
        set((s) => {
          const events = s.events.filter((e) => e.id !== event.id)
          if (!remove) events.push(event)
          const reason =
            pretty(event.date) +
            ' · ' +
            event.role +
            ' · ' +
            (remove ? 'Entfernt' : kinds[event.kind])
          return {
            events,
            artists: s.artists.map((b) =>
              b.id === event.band ? { ...b, history: log(b, reason) } : b,
            ),
          }
        }),
      saveDraft: (draft, remove) =>
        set((s) => ({
          drafts: [
            ...(remove ? [] : [draft]),
            ...s.drafts.filter((d) => d.id !== draft.id),
          ],
        })),
      reset: () =>
        set({
          artists: bands,
          events: slots,
          drafts: [],
          mailDesign: undefined,
        }),
    }),
    {
      name: 'bucko.study.1',
      ...(live
        ? {
            storage: {
              getItem: () => null,
              setItem: () => {},
              removeItem: () => {},
            },
          }
        : {}),
      version: 1,
      migrate(raw) {
        const old = raw as DB
        return {
          ...old,
          artists: old.artists.map((b) => ({ ...bands[b.id], ...b })),
        }
      },
    },
  ),
)
