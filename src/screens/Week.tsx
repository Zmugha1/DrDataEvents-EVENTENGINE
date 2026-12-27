import type { Store } from './Shell'
import { Card, Kpi } from './Shell'
import TaskRow from './TaskRow'
import { money } from '../lib/types'

export default function Week({ s }: { s: Store }) {
  const mine = s.tasks.filter(t => t.owner_id === s.me.id && !t.done)
  const soon = mine.filter(t => t.urgency === 'overdue' || t.urgency === 'soon')
  const rest = mine.filter(t => t.urgency === 'open')
  const due = mine.reduce((a, t) => a + (t.remaining ?? 0), 0)
  const paid = s.tasks.filter(t => t.owner_id === s.me.id).reduce((a, t) => a + t.paid, 0)
  const first = s.me.name.split(' ')[0]

  return (
    <>
      <div className="mb-4"><h2 className="text-xl font-semibold">{first}'s tasks</h2><p className="text-muted text-sm">What is yours, what is due, what is paid.</p></div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        <Kpi l="Open" v={mine.length} /><Kpi l="Overdue" v={mine.filter(t => t.urgency === 'overdue').length} cls={mine.some(t => t.urgency === 'overdue') ? 'text-bad' : ''} />
        <Kpi l="Due this week" v={mine.filter(t => t.urgency === 'soon').length} /><Kpi l="Still to pay" v={money(due)} /><Kpi l="Paid" v={money(paid)} />
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <Card title="Due soon">{soon.length ? soon.map(t => <TaskRow key={t.id} t={t} owners={s.members} showOwner={false} onChange={s.refresh} />) : <p className="text-muted text-xs">Nothing due this week.</p>}</Card>
        <Card title="Later">{rest.length ? rest.map(t => <TaskRow key={t.id} t={t} owners={s.members} showOwner={false} onChange={s.refresh} />) : <p className="text-muted text-xs">Nothing else.</p>}</Card>
      </div>
    </>
  )
}
