import { deckHash } from '../lib/route'

/**
 * Entry page. Same trick as the famysys.com footer: a quiet dot beside the brand
 * is the only door into the deck.
 */
export function Landing() {
  return (
    <div className="landing">
      <main className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <p className="eyebrow">FerroBid · Metal e-auction marketplace</p>
          <h1 id="landing-title">
            Metal sold in the open.<br /><em>Fair, inspected, recorded.</em>
          </h1>
          <p>
            A B2B marketplace where scrap and industrial metal is inspected, catalogued and auctioned
            lot by lot — live or by sealed tender.
          </p>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-brand">
          <img src="./ferrobid-icon.png" alt="" />
          <strong>FerroBid</strong>
          <a className="deck-dot" href={deckHash(1)} aria-label="Open the FerroBid deck" title="Open the deck" />
        </div>
        <p className="landing-meta">
          A Famysys product
          <br />
          10193 W Grand Parkway S., Ste. 103-229, Houston, TX 77407, United States
        </p>
        <p className="landing-mail">hello@famysys.com</p>
        <p className="landing-copy">© 2026 FAMYSYS. All rights reserved.</p>
      </footer>
    </div>
  )
}
