import { SignIn } from '@/components/SignIn'

export default async function Home({ searchParams }: PageProps<'/'>) {
  const params = await searchParams
  const linkFailed = params.link === 'failed' || !!params.error_code
  return (
    <main className="landing">
      <section className="landing-intro">
        <p className="wordmark">Kocha</p>
        <h1 style={{ marginTop: 28 }}>A coach that remembers, and tells you the truth.</h1>
        <p className="lede">
          Kocha is Kiswahili for coach. It helps founders think clearly, keep their commitments and test what they assume.
        </p>
      </section>
      <div className="landing-signin">
        <SignIn linkFailed={linkFailed} />
      </div>
      <ul className="points">
        <li>
          <strong>It pushes back</strong>
          When you state a guess as a fact, Kocha names it and asks how you will test it.
        </li>
        <li>
          <strong>You decide what it remembers</strong>
          Kocha suggests what to keep. Nothing is used until you approve it, and suggestions you ignore are deleted after 7 days.
        </li>
        <li>
          <strong>Your data stays yours</strong>
          See, edit, export or delete every memory. Delete your account and it is gone.
        </li>
      </ul>
    </main>
  )
}
