import { useEffect } from 'react';
import './blocked.css';

/**
 * The page a visitor actually got from gartic.io: Cloudflare's
 * "Sorry, you have been blocked" interstitial.
 */
export function Blocked() {
  useEffect(() => {
    const previous = document.title;
    const previousLang = document.documentElement.lang;
    document.title = 'Attention Required! | Cloudflare';
    document.documentElement.lang = 'en-US';
    document.documentElement.classList.add('cf-doc');
    return () => {
      document.title = previous;
      document.documentElement.lang = previousLang;
      document.documentElement.classList.remove('cf-doc');
    };
  }, []);

  return (
    <div className="cf-page">
      <div className="cf-container cf-head">
        <h1>Sorry, you have been blocked</h1>
        <h2>You are unable to access gartic.io</h2>
      </div>

      <div className="cf-band" aria-hidden="true">
        <div className="cf-container">
          <div className="cf-browser">
            <div className="cf-chrome">
              <i className="cf-dot cf-dot-1" />
              <i className="cf-dot cf-dot-2" />
              <i className="cf-dot cf-dot-3" />
              <i className="cf-tab" />
            </div>
            <div className="cf-window" />
            <div className="cf-x">
              <svg className="cf-x-circle" viewBox="0 0 158 158" preserveAspectRatio="none" focusable="false">
                <circle cx="79" cy="79" r="79" fill="#bd2426" />
              </svg>
              <svg className="cf-x-mark" viewBox="39 37 80 84" preserveAspectRatio="none" focusable="false">
                <path
                  d="M50 48 Q79 79 108 110 M108 48 Q79 79 50 110"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="22"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      <main className="cf-container cf-main">
        <div className="cf-cols">
          <section className="cf-section">
            <h2>Why have I been blocked?</h2>
            <p>
              This website is using a security service to protect itself from online attacks. The action you
              just performed triggered the security solution. There are several actions that could trigger
              this block including submitting a certain word or phrase, a SQL command or malformed data.
            </p>
          </section>
          <section className="cf-section">
            <h2>What can I do to resolve this?</h2>
            <p>
              You can email the site owner to let them know you were blocked. Please include what you were
              doing when this page came up and the Cloudflare Ray ID found at the bottom of this page.
            </p>
          </section>
        </div>
      </main>

      <div className="cf-container">
        <footer className="cf-foot">
          <p>
            <span className="cf-part">Cloudflare Ray ID: a6e07e516925cbea</span>
            <span className="cf-bullet"> • </span>
            <span className="cf-part">
              Your IP: <button type="button">Click to reveal</button>
            </span>
            <span className="cf-bullet"> • </span>
            <span className="cf-part">
              Performance &amp; security by{' '}
              <a href="https://www.cloudflare.com/5xx-error-landing">Cloudflare</a>
            </span>
          </p>
        </footer>
      </div>
    </div>
  );
}
