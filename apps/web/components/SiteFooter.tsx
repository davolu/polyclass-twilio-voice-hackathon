const REPO = "https://github.com/davolu/polyclass-twilio-voice-hackathon";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <p className="site-footer-lead">Built with Twilio · ElevenLabs · Claude</p>
      <p className="site-footer-sub">
        Twilio Voice + Media Streams · ElevenLabs Scribe & voice · Anthropic Claude
      </p>
      <a href={REPO}>Source on GitHub</a>
    </footer>
  );
}
