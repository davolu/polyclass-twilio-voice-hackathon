const REPO = "https://github.com/davolu/polyclass-twilio-voice-hackathon";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p className="site-footer-lead">Built with Twilio</p>
      <a href={REPO}>Source on GitHub</a>
    </footer>
  );
}
