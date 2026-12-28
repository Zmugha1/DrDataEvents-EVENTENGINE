// Pure helpers for the guest list. No I/O.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'   // no 0/O, 1/I/L

// Short code: first word of the family name (up to 6 letters) plus 3 safe characters. FAIZA-K7M.
export function makeCode(familyName: string, rand: () => number = Math.random): string {
  const first = familyName.toUpperCase().replace(/^THE\s+/, '').replace(/[^A-Z0-9 ]/g, '').trim().split(/\s+/)[0] ?? ''
  const stem = first.slice(0, 6) || 'GUEST'
  let tail = ''
  for (let i = 0; i < 3; i++) tail += ALPHABET[Math.floor(rand() * ALPHABET.length)]
  return `${stem}-${tail}`
}

export type CsvRow = { name: string; email: string | null; phone: string | null; seats: number; side: 'groom' | 'bride' | 'both' | null; slugs: string[] }

// Columns: name, email, phone, seats, side, events. Header row optional. Events: slugs or short codes separated by ; or space.
// Short codes: YM = yasmeen-mehndi, ZM = zakki-mehndi, N = nikkah, V = valima.
const SHORT: Record<string, string> = { YM: 'yasmeen-mehndi', ZM: 'zakki-mehndi', N: 'nikkah', V: 'valima' }

export function parseCsv(text: string, knownSlugs: string[]): { rows: CsvRow[]; errors: string[] } {
  const rows: CsvRow[] = []; const errors: string[] = []
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  lines.forEach((line, i) => {
    const c = line.split(/\t|,/).map(x => x.trim())
    if (i === 0 && /^name$/i.test(c[0] ?? '')) return
    const name = c[0]; if (!name) { errors.push(`Line ${i + 1}: no name`); return }
    const email = c[1]?.toLowerCase() || null
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errors.push(`Line ${i + 1}: bad email "${email}"`); return }
    const seats = Math.max(1, Math.min(20, parseInt(c[3] ?? '', 10) || 1))
    const sideRaw = (c[4] ?? '').toLowerCase()
    const side = sideRaw === 'groom' || sideRaw === 'bride' || sideRaw === 'both' ? sideRaw : null
    const slugs = (c[5] ?? '').split(/[;\s]+/).filter(Boolean).map(t => SHORT[t.toUpperCase()] ?? t.toLowerCase())
    const bad = slugs.filter(s => !knownSlugs.includes(s))
    if (bad.length) { errors.push(`Line ${i + 1}: unknown event "${bad.join(', ')}"`); return }
    rows.push({ name, email, phone: c[2] || null, seats, side, slugs })
  })
  return { rows, errors }
}

export const inviteLink = (base: string, code: string) => `${base.replace(/\/$/, '')}/i/${encodeURIComponent(code.toLowerCase())}`

// Text and WhatsApp links open the phone's own app with the message prefilled. Zubia or Asiya taps Send.
export const DEFAULT_SMS = 'Assalamu alaikum {family}. With gratitude to Allah, we invite you to the wedding of Zakki and Yasmeen.\n{events}\nYour page and RSVP ({seats} seats): {link}\nPlease reply by {reply_by}. Zubia and Kamran, Asiya and Taqi'
export function digits(phone: string | null | undefined): string { const d = (phone ?? '').replace(/\D/g, ''); return d.length === 10 ? '1' + d : d }
export const smsHref = (phone: string, text: string) => `sms:+${digits(phone)}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? '&' : '?'}body=${encodeURIComponent(text)}`
export const waHref = (phone: string, text: string) => `https://wa.me/${digits(phone)}?text=${encodeURIComponent(text)}`
