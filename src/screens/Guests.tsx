import { useCallback, useEffect, useState } from 'react'
import type { Store } from './Shell'
import { Card } from './Shell'
import type { Party, Registration, RsvpRow } from '../lib/types'
import { fmtDate } from '../lib/types'
import { loadParties, loadGuestRegs, loadRsvp, addParty, setInvited, updateParty, deleteParty, loadQueue, sendAction, loadLeads, setPartyContact, loadSiteContent, type QueueRow, type LeadLite } from '../lib/data'
import { parseCsv, inviteLink, DEFAULT_SMS, smsHref, waHref } from '../lib/guests'
import { renderTemplate, eventLines, fmtLongDate } from '../lib/mail'

const SITE = import.meta.env.VITE_SITE_URL ?? 'https://zakkiwedsyasmeen.netlify.app'
const inp = 'border border-line rounded-md px-3 py-2 w-full text-sm'
const btn = 'rounded-md px-3 py-2 text-sm font-medium'
const families = (n: number) => `${n} ${n === 1 ? 'family' : 'families'}`

export default function Guests({ s }: { s: Store }) {
  const parent = s.events.find(e => !e.parent_event_id)
  const kids = s.events.filter(e => e.parent_event_id).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
  const [parties, setParties] = useState<Party[]>([])
  const [regs, setRegs] = useState<Registration[]>([])
  const [rsvp, setRsvp] = useState<RsvpRow[]>([])
  const [queue, setQueue] = useState<QueueRow[]>([])
  const [leads, setLeads] = useState<LeadLite[]>([])
  const [smsTpl, setSmsTpl] = useState<string>(DEFAULT_SMS)
  const [err, setErr] = useState<string | null>(null)
  const [view, setView] = useState<'all' | 'groom' | 'bride' | 'waiting' | 'unsent'>('all')
  const [panel, setPanel] = useState<'none' | 'add' | 'paste' | 'events'>('none')
  const [open, setOpen] = useState<string | null>(null)
  const [editing, setEditing] = useState<Party | null>(null)
  const [f, setF] = useState({ name: '', phone: '', email: '', seats: '2', side: 'groom' as Party['side'], ids: kids.map(k => k.id) })
  const [csv, setCsv] = useState(''); const [csvMsg, setCsvMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const [p, r, v, q, l, c] = await Promise.all([loadParties(), loadGuestRegs(), loadRsvp(), loadQueue(), loadLeads(), loadSiteContent()])
      setParties(p); setRegs(r); setRsvp(v); setQueue(q); setLeads(l); const t = c.find(x => x.key === 'sms_body')?.body; if (t) setSmsTpl(t); setErr(null)
    } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { reload() }, [reload])
  if (!parent) return <p className="text-muted text-sm">No event yet.</p>

  const regOf = (p: Party, eid: string) => regs.find(r => r.party_id === p.id && r.event_id === eid)
  const regsOf = (p: Party) => regs.filter(r => r.party_id === p.id)
  const waiting = (p: Party) => regsOf(p).some(r => r.status === 'invited')
  const answered = (p: Party) => regsOf(p).filter(r => r.status !== 'invited').length
  const leadOf = (p: Party) => leads.find(l => l.id === p.primary_lead_id)
  const list = parties.filter(p => view === 'all' || (view === 'waiting' ? waiting(p) && p.invited_at : view === 'unsent' ? !p.invited_at : p.side === view))
  const totals = { families: parties.length, people: parties.reduce((a, p) => a + p.seats, 0), unsent: parties.filter(p => !p.invited_at).length, waiting: parties.filter(p => p.invited_at && waiting(p)).length }

  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setNote(null); try { await fn(); await reload() } catch (e) { setErr((e as Error).message) } setBusy(null) }
  const add = () => run('add', async () => {
    if (!f.name.trim()) { setErr('Type the family name.'); return }
    if (!f.ids.length) { setErr('Tick at least one event they are invited to.'); return }
    const seatsN = Math.max(1, +f.seats || 1)
    if (editing) {
      await updateParty(editing.id, { name: f.name.trim(), seats: seatsN, side: f.side })
      await setPartyContact(editing, f.email.trim() || null, f.phone.trim() || null)
      for (const k of kids) {
        const r = regOf(editing, k.id), want = f.ids.includes(k.id)
        if (want && !r) await setInvited(editing, k.id, true)
        if (!want && r && r.status === 'invited') await setInvited(editing, k.id, false)
      }
    } else {
      await addParty({ parent_id: parent.id, name: f.name.trim(), email: f.email.trim() || null, phone: f.phone.trim() || null, seats: seatsN, side: f.side, event_ids: f.ids })
    }
    setF({ ...f, name: '', phone: '', email: '', seats: '2', ids: kids.map(k => k.id) }); setEditing(null); setPanel('none'); setErr(null)
  })
  const startEdit = (p: Party) => {
    const l = leadOf(p)
    setF({ name: p.name, phone: l?.phone ?? '', email: l?.email ?? '', seats: String(p.seats), side: p.side, ids: kids.filter(k => regOf(p, k.id)).map(k => k.id) })
    setEditing(p); setPanel('add'); setOpen(null); window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const importCsv = () => run('import', async () => {
    const { rows, errors } = parseCsv(csv, kids.map(k => k.slug))
    if (errors.length) { setCsvMsg(errors.join(' · ')); return }
    let n = 0
    for (const r of rows) { await addParty({ parent_id: parent.id, name: r.name, email: r.email, phone: r.phone, seats: r.seats, side: r.side, event_ids: kids.filter(k => r.slugs.includes(k.slug)).map(k => k.id) }); n++ }
    setCsvMsg(`${families(n)} added.`); setCsv('')
  })
  const toggle = (p: Party, eid: string) => { const r = regOf(p, eid); if (r && r.status !== 'invited') return; run('toggle', () => setInvited(p, eid, !r)) }
  const copy = (p: Party) => run('copy', async () => { await navigator.clipboard.writeText(inviteLink(SITE, p.invite_code)); setNote('Link copied. Paste it into any message.') })
  const remove = (p: Party) => { if (confirm(`Remove ${p.name} and their invitations?`)) run('remove', () => deleteParty(p.id)) }
  const markInvited = (p: Party) => { if (!p.invited_at) run('mark', () => updateParty(p.id, { invited_at: new Date().toISOString() })) }
  const email = (p: Party, kind: 'invite' | 'reminder') => run('email', async () => {
    const r = await sendAction({ action: kind, party_id: p.id })
    setNote(r.failed ? 'Email is not set up yet. Use Text or WhatsApp.' : 'Email sent.')
  })
  const smsText = (p: Party) => renderTemplate(smsTpl, {
    family: p.name, seats: String(p.seats), link: inviteLink(SITE, p.invite_code), reply_by: fmtLongDate(parent.reply_by),
    events: eventLines(kids.filter(k => regOf(p, k.id)).map(k => ({ name: k.name, date: k.date, venue_name: k.venue_name, start_time: k.start_time }))),
  })
  const statusLine = (p: Party) => {
    const parts: string[] = [p.invited_at ? `Invited ${fmtDate(p.invited_at.slice(0, 10))}` : 'Not sent yet']
    if (p.opened_at) parts.push('opened')
    const n = regsOf(p).length, a = answered(p)
    if (n) parts.push(a === n ? 'replied' : a ? `${a} of ${n} answered` : 'no reply yet')
    if (p.reminder_count) parts.push(`${p.reminder_count} reminder${p.reminder_count === 1 ? '' : 's'}`)
    return parts.join(' · ')
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-semibold">Guests</h2><p className="text-muted text-sm">{families(totals.families)} · {totals.people} people invited{totals.unsent ? ` · ${totals.unsent} not sent yet` : ''}{totals.waiting ? ` · ${totals.waiting} no reply yet` : ''}</p></div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setPanel(panel === 'add' ? 'none' : 'add')} className={`${btn} bg-orange text-white`}>Invite a family</button>
          <button onClick={() => setPanel(panel === 'paste' ? 'none' : 'paste')} className={`${btn} border border-line bg-white`}>Paste a list</button>
          <button onClick={() => setPanel(panel === 'events' ? 'none' : 'events')} className={`${btn} border border-line bg-white`}>By event</button>
        </div>
      </div>
      {err && <div className="bg-bad/10 text-bad rounded-md p-3 mb-4 text-sm">{err}</div>}
      {note && <div className="bg-ok/10 text-ok rounded-md p-3 mb-4 text-sm">{note}</div>}

      {panel === 'add' && <Card title={editing ? `Edit invitation · ${editing.name}` : 'Invite a family'}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
          <label className="col-span-2">Family name<input className={inp} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="The Ahmed family" autoFocus /></label>
          <label>Phone<input className={inp} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="414 555 0100" /></label>
          <label>People they can bring<input type="number" min={1} className={inp} value={f.seats} onChange={e => setF({ ...f, seats: e.target.value })} /></label>
          <label>Side<select className={inp} value={f.side ?? ''} onChange={e => setF({ ...f, side: e.target.value as Party['side'] })}><option value="groom">Groom</option><option value="bride">Bride</option><option value="both">Both</option></select></label>
          <label>Email <span className="text-muted">(optional)</span><input className={inp} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
          <div className="col-span-2 md:col-span-4"><div className="text-muted mb-1">Invited to <span className="text-xs">(tap to turn an event on or off)</span></div><div className="flex flex-wrap gap-1">{kids.map(k => <Pill key={k.id} on={f.ids.includes(k.id)} onClick={() => setF({ ...f, ids: f.ids.includes(k.id) ? f.ids.filter(x => x !== k.id) : [...f.ids, k.id] })}>{f.ids.includes(k.id) ? '✓ ' : ''}{k.name}</Pill>)}</div>{!f.ids.length && <div className="text-bad text-xs mt-1">No events ticked. The family would get an empty invitation.</div>}{editing && <div className="text-muted text-xs mt-1">An event they already answered stays on their invitation.</div>}</div>
        </div>
        <div className="flex gap-2 mt-3"><button onClick={add} disabled={!!busy} className={`${btn} bg-navy text-white`}>{editing ? 'Save' : 'Invite'}</button><button onClick={() => { setPanel('none'); setEditing(null); setF({ ...f, name: '', phone: '', email: '', seats: '2', ids: kids.map(k => k.id) }) }} className={`${btn} border border-line bg-white`}>Cancel</button></div>
      </Card>}

      {panel === 'paste' && <Card title="Paste a list">
        <p className="text-muted text-sm mb-2">One family per line: <code>name, email, phone, people, side, events</code>. Events: YM, ZM, N, V. Example: <code>The Ahmed family, , 414 555 0100, 4, groom, N V</code></p>
        <textarea className={inp + ' h-28 font-mono'} value={csv} onChange={e => setCsv(e.target.value)} />
        <div className="flex gap-2 items-center mt-2 text-sm"><button onClick={importCsv} disabled={!!busy} className={`${btn} bg-navy text-white`}>Import</button>{csvMsg && <span className={csvMsg.includes('added.') ? 'text-ok' : 'text-bad'}>{csvMsg}</span>}</div>
      </Card>}

      {panel === 'events' && <Card title="By event">
        {rsvp.map(r => <div key={r.event_id} className="flex flex-wrap justify-between gap-2 py-2 border-b border-line last:border-0 text-sm">
          <div><b>{r.name}</b> <span className="text-muted">{fmtDate(r.date)}</span></div>
          <div className="text-muted"><b className="text-ink">{r.guests_coming}</b> coming · {r.parties_accepted} yes · {r.parties_declined} no · {r.parties_waiting} no reply</div>
        </div>)}
      </Card>}

      <div className="flex flex-wrap gap-1 mb-3 text-sm">
        {([['all', 'Everyone'], ['groom', 'Groom side'], ['bride', 'Bride side'], ['unsent', 'Not sent yet'], ['waiting', 'No reply yet']] as const).map(([id, l]) => <Pill key={id} on={view === id} onClick={() => setView(id)}>{l}</Pill>)}
      </div>

      <Card>
        {!list.length ? <p className="text-muted text-sm">{parties.length ? 'No families in this view.' : 'No families yet. Tap Invite a family.'}</p> : list.map(p => {
          const ph = leadOf(p)?.phone, em = leadOf(p)?.email, isOpen = open === p.id
          const names = regsOf(p).map(r => r.attending_names).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ')
          return (
            <div key={p.id} className="border-b border-line last:border-0 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[15px]">{p.name} <span className="text-muted font-normal text-sm">· {p.seats} {p.seats === 1 ? 'person' : 'people'} · {p.side ?? 'side?'}</span></div>
                  <div className="text-muted text-sm">{statusLine(p)}</div>
                </div>
                <div className="flex gap-2 shrink-0">
                  {ph ? <>
                    <a className={`${btn} bg-navy text-white`} href={smsHref(ph, smsText(p))} onClick={() => markInvited(p)}>Text</a>
                    <a className={`${btn} border border-line bg-white`} href={waHref(ph, smsText(p))} target="_blank" rel="noopener" onClick={() => markInvited(p)}>WhatsApp</a>
                  </> : <button className={`${btn} bg-navy text-white`} onClick={() => startEdit(p)}>Add phone</button>}
                  <button className={`${btn} border border-line bg-white`} onClick={() => startEdit(p)}>Edit</button>
                  <button className={`${btn} border border-line bg-white`} onClick={() => setOpen(isOpen ? null : p.id)} aria-label="More">⋯</button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 mt-2">
                {kids.map(k => { const r = regOf(p, k.id); return (
                  <button key={k.id} onClick={() => toggle(p, k.id)} title={r ? (r.status === 'invited' ? 'Invited, no reply yet' : r.status) : 'Not invited. Tap to invite.'}
                    className={`px-2.5 py-1 rounded-full border text-sm ${!r ? 'bg-white border-line text-muted' : r.status === 'accepted' ? 'bg-ok/10 border-ok text-ok' : r.status === 'declined' ? 'bg-bad/10 border-bad text-bad' : 'bg-navy text-white border-navy'}`}>
                    {k.short_name ?? k.name}{r?.status === 'accepted' ? ` ✓ ${r.attending_count ?? ''}` : r?.status === 'declined' ? ' ✗' : ''}
                  </button>) })}
              </div>
              {(names || p.dua) && <div className="text-sm mt-1.5">{names && <span className="text-muted">{names}</span>}{p.dua && <div className="italic">“{p.dua}”</div>}</div>}
              {isOpen && <div className="flex flex-wrap gap-2 mt-2 text-sm">
                <button className={`${btn} border border-line bg-white`} onClick={() => copy(p)}>Copy link</button>
                {em && <button className={`${btn} border border-line bg-white`} disabled={!!busy} onClick={() => email(p, p.invited_at && waiting(p) ? 'reminder' : 'invite')}>{p.invited_at ? 'Email a reminder' : 'Email the invitation'}</button>}
                <button className={`${btn} border border-bad text-bad bg-white`} onClick={() => remove(p)}>Remove</button>
                <span className="text-muted self-center">Code {p.invite_code}</span>
              </div>}
            </div>
          )
        })}
      </Card>
      {queue.some(q => q.status === 'error') && <p className="text-muted text-xs">Some email sends did not go out because email is not set up yet. They will send once it is.</p>}
    </>
  )
}
const Pill = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button onClick={onClick} className={`px-3 py-1.5 rounded-full border text-sm ${on ? 'bg-navy text-white border-navy' : 'bg-white border-line'}`}>{children}</button>
)
