import Image from 'next/image'
import { SignIn } from '@/components/SignIn'

const btn = (label: string, primary = false) => (
  <span className={`btn btn-small${primary ? ' btn-primary' : ''}`}>{label}</span>
)

const FEATURES = [
  {
    title: 'It pushes back',
    body: 'When you state a guess as a fact, Kocha underlines it and asks how you could test it this week. No praise, no cheerleading.',
    demo: (
      <div className="msg-text">
        <p className="who">Kocha</p>
        You said <mark>every barber in Sinza will pay 20,000 TZS a month</mark>. That is a guess until three of them pay. Who could you ask this week?
      </div>
    ),
  },
  {
    title: 'One tap turns talk into action',
    art: 'action',
    body: 'Under each reply Kocha lists the guesses and promises it heard. Turn a guess into a test or keep a date without leaving the chat.',
    demo: (
      <div className="heard" style={{ marginTop: 0 }}>
        <p className="heard-head">Kocha heard 2 things</p>
        <div className="heard-item">
          <span className="kind kind-assumption">Guess</span>
          <span className="heard-text">Barbers will pay 20,000 TZS a month</span>
          <div className="row">{btn('Turn into a test', true)}{btn('Keep as a guess')}</div>
        </div>
        <div className="heard-item">
          <span className="kind kind-commitment">Promise</span>
          <span className="heard-text">Call 10 barbers by Friday</span>
          <div className="row">{btn('Keep the date', true)}{btn('Change it')}</div>
        </div>
      </div>
    ),
  },
  {
    title: 'Guesses become tested facts',
    body: 'Each test has a result that would prove you wrong, a verdict date and a log of evidence for and against. The Ledger shows what is still a guess and what you now know.',
    demo: (
      <div className="test-row">
        <span className="test-name">Barbers will pay 20,000 TZS a month</span>
        <small>Proved wrong if fewer than 3 of 10 say yes. Verdict Friday.</small>
        <div className="for-against" style={{ margin: '8px 0 2px' }}>
          <span className="for" style={{ width: '40%' }} />
          <span className="against" style={{ width: '20%' }} />
        </div>
        <small>4 for, 2 against</small>
      </div>
    ),
  },
  {
    title: 'It keeps track of your promises',
    art: 'promises',
    body: 'Promises sit on one list with their dates, and a two-week strip shows what you kept and what you missed.',
    demo: (
      <div>
        <ul className="todo">
          <li><label><input type="checkbox" defaultChecked disabled /><span><span className="todo-text">Show the price to 5 shops</span><small>Done Tuesday</small></span></label></li>
          <li><label><input type="checkbox" disabled /><span><span className="todo-text">Call 10 barbers</span><small>Due Friday</small></span></label></li>
        </ul>
        <div className="strip" style={{ marginTop: 10 }}>
          {'kkmk.kkkm.kk..'.split('').map((d, i) => <i key={i} className={d === 'k' ? 'kept' : d === 'm' ? 'missed' : ''} />)}
        </div>
      </div>
    ),
  },
  {
    title: 'It checks in on the day',
    body: 'When a promise is due, Kocha asks about it before anything else. Say you kept it, move the date, or answer later.',
    demo: (
      <div className="checkin">
        <p className="checkin-when">Kocha, about a promise due today</p>
        <p>You said you would call 10 barbers today. How did it go?</p>
        <div className="row">{btn('I kept it', true)}{btn('Move the date')}</div>
      </div>
    ),
  },
  {
    title: 'A weekly review on your day',
    body: 'You pick the day. Kocha goes through the week one item at a time: kept, partly or missed, and what to try next. About four minutes.',
    demo: (
      <div className="checkin">
        <p className="checkin-when">Sunday review, 2 of 5</p>
        <p style={{ fontWeight: 600 }}>Call 10 barbers</p>
        <div className="row">{btn('Kept')}{btn('Partly', true)}{btn('Missed')}</div>
      </div>
    ),
  },
  {
    title: 'You decide what it remembers',
    body: 'Kocha suggests what to keep. Nothing is used until you approve it, and suggestions you ignore are deleted after 7 days.',
    demo: (
      <div className="checkin">
        <p className="checkin-when">Keep this?</p>
        <p>Runs a booking app for barbers in Dar es Salaam</p>
        <div className="row">{btn('Remember', true)}{btn("Don't keep")}</div>
      </div>
    ),
  },
  {
    title: 'Your data stays yours',
    art: 'data',
    body: 'See, edit, export or delete every memory. Text you paste from someone else cannot give Kocha orders. Delete your account and it is gone.',
    demo: (
      <div className="row">{btn('Export my data')}<span className="btn btn-small btn-danger">Delete account</span></div>
    ),
  },
]

export default async function Home({ searchParams }: PageProps<'/'>) {
  const params = await searchParams
  const linkFailed = params.link === 'failed' || !!params.error_code
  return (
    <>
      <main className="landing">
        <section className="landing-intro">
          <p className="wordmark">Kocha</p>
          <h1 style={{ marginTop: 28 }}>A coach that remembers, and tells you the truth.</h1>
          <p className="lede">
            Kocha is Kiswahili for coach. It helps founders think clearly, keep their commitments and test what they assume.
          </p>
          <a className="see-more" href="#features">See what it does</a>
        </section>
        <div className="landing-signin" id="start">
          <SignIn linkFailed={linkFailed} />
        </div>
        <Image className="hero-art" src="/hero.webp" width={900} height={678} alt="" priority sizes="(min-width: 880px) 560px, 100vw" />
      </main>
      <section className="features" id="features" aria-labelledby="features-title">
        <h2 id="features-title">What Kocha does</h2>
        <ol className="feature-grid">
          {FEATURES.map((f) => (
            <li key={f.title} className="feature">
              <div className="feature-demo" aria-hidden="true" inert>{f.demo}</div>
              <div className="feature-text">
                {'art' in f && <Image className="feature-art" src={`/art-${f.art}.webp`} width={320} height={320} alt="" />}
                <div>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <p className="features-cta"><a className="btn btn-primary" href="#start">Start talking to Kocha</a></p>
      </section>
    </>
  )
}
