import type { ReactNode } from 'react';

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="py-4 first:pt-0 last:pb-0">
    <h3 className="font-bold tracking-tight">{title}</h3>
    {children}
  </section>
);
const Steps = ({ children }: { children: ReactNode }) => <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted marker:font-semibold marker:text-ink">{children}</ol>;
const Say = ({ children }: { children: ReactNode }) => <p className="mt-1.5 text-muted">{children}</p>;

/** The whole of two-step sign-in in plain words: on the staff Help page and under the code box when signing in. */
export function TwoStepGuide() {
  return (
    <div className="divide-y divide-line text-left text-sm leading-relaxed">
      <Part title="What it is">
        <Say>After your password you type a 6-digit code from an app on your phone. Someone who steals your password still cannot get in. It is free and needs no SMS.</Say>
      </Part>
      <Part title="Set it up on your phone">
        <Steps>
          <li>Install Google Authenticator from the Play Store or App Store.</li>
          <li>In the LMS, open Two-step sign-in in your profile and press Set it up.</li>
          <li>Press Copy key.</li>
          <li>Open Google Authenticator, press +, then Enter a setup key.</li>
          <li>Write “Al Midrar LMS” as the name, paste the key and keep Time based.</li>
          <li>Go back to the LMS and type the 6-digit code.</li>
        </Steps>
      </Part>
      <Part title="Set it up on a computer">
        <Steps>
          <li>Install Google Authenticator on your phone.</li>
          <li>On the computer, open My profile, then Two-step sign-in, and press Set it up.</li>
          <li>In Google Authenticator press +, then Scan a QR code, and point the phone at the screen.</li>
          <li>Type the 6-digit code on the computer.</li>
        </Steps>
      </Part>
      <Part title="Save your backup codes">
        <Say>You get 8 codes at the end, shown only once. Write them down or save them somewhere other than your phone. Each one signs you in once.</Say>
      </Part>
      <Part title="Signing in after that">
        <Say>Type your email and password, then the newest code from the app. Tick “Do not ask on this device for 30 days” only on your own phone or computer. One setup works for both the website and the app.</Say>
      </Part>
      <Part title="The code is refused">
        <Say>Use the newest code; it changes every 30 seconds and works once. In your phone’s settings, turn on automatic date and time. After 5 wrong codes, wait 10 minutes.</Say>
      </Part>
      <Part title="New phone or lost phone">
        <Say>New phone: open Two-step sign-in in your profile and press Change phone. Lost phone: press Use a backup code when signing in. No codes left: ask the super admin to reset it, then set it up again.</Say>
        <Say>Stolen phone: tell the super admin at once, even if you have your codes. They set a new password for you and reset two-step sign-in, which signs that phone out.</Say>
      </Part>
    </div>
  );
}
