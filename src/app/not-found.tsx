import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="landing">
      <section className="landing-intro">
        <p className="wordmark">Kocha</p>
        <h1 style={{ marginTop: 28 }}>This page is not here.</h1>
        <p className="lede">The link may be old, or the page is not open to your account.</p>
        <p style={{ marginTop: 20 }}><Link className="btn btn-primary" href="/">Go to Kocha</Link></p>
      </section>
    </main>
  )
}
