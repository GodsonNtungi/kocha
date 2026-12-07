'use client'

import { useId, useState } from 'react'
import { dateChoices, type Day } from '@/lib/ledger'
import { formatDay } from '@/lib/labels'

export function Meter({ level, tone, big = false }: { level: number; tone: string; big?: boolean }) {
  return (
    <span className={`meter${big ? ' meter-big' : ''}`} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= level ? `on tone-${tone}` : undefined} />
      ))}
    </span>
  )
}

export function ForAgainst({ support, against }: { support: number; against: number }) {
  const total = support + against
  return (
    <span className="for-against" aria-hidden="true">
      {total > 0 && <i className="for" style={{ width: `${(support / total) * 100}%` }} />}
      {total > 0 && <i className="against" style={{ width: `${(against / total) * 100}%` }} />}
    </span>
  )
}

export function RecordStrip({ days }: { days: Day[] }) {
  const kept = days.reduce((n, d) => n + d.kept, 0)
  const missed = days.reduce((n, d) => n + d.missed, 0)
  return (
    <div>
      <div className="strip" role="img" aria-label={`Last ${days.length} days: ${kept} kept, ${missed} missed`}>
        {days.map((d) => (
          <i key={d.date} title={`${formatDay(d.date)}: ${d.kept} kept, ${d.missed} missed`} className={d.kept && d.missed ? 'mixed' : d.missed ? 'missed' : d.kept ? 'kept' : undefined} />
        ))}
      </div>
      <p className="small muted">
        {kept || missed ? `${kept} kept, ${missed} missed in the last ${days.length} days.` : `Nothing due in the last ${days.length} days.`}
      </p>
    </div>
  )
}

// A few likely dates as one tap each, plus the native date input for anything else.
export function DateChoice({ today, value, onChange, label }: { today: string; value: string; onChange: (d: string) => void; label: string }) {
  const id = useId()
  const choices = dateChoices(today)
  const [other, setOther] = useState(!!value && !choices.includes(value))
  const [picked, setPicked] = useState(false)
  return (
    <fieldset className="date-choice">
      <legend>{label}</legend>
      <div className="choices">
        {choices.map((d) => (
          <button key={d} type="button" className="choice" aria-pressed={!other && value === d} onClick={() => { setOther(false); onChange(d) }}>
            {formatDay(d)}
          </button>
        ))}
        <button type="button" className="choice" aria-pressed={other} onClick={() => { setOther(true); setPicked(true) }}>
          Other date
        </button>
      </div>
      {other && (
        <>
          <label htmlFor={id} className="sr-only">{label}</label>
          <input id={id} type="date" autoFocus={picked} min={today} value={value} onChange={(e) => onChange(e.target.value)} className="date-input" />
        </>
      )}
    </fieldset>
  )
}
