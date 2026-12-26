import type { ReactNode } from 'react';
import { HelpContact } from './HelpContact';

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="py-4 first:pt-0">
    <h3 className="font-bold tracking-tight">{title}</h3>
    {children}
  </section>
);
/** Numbered steps; the words to press or look for are in bold. */
const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="mt-2.5 space-y-2.5 text-muted [counter-reset:s] [&_b]:font-semibold [&_b]:text-ink [&>li]:relative [&>li]:min-h-6 [&>li]:pl-9 [&>li]:[counter-increment:s] [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-0 [&>li]:before:grid [&>li]:before:h-6 [&>li]:before:w-6 [&>li]:before:place-items-center [&>li]:before:rounded-full [&>li]:before:bg-brand-soft [&>li]:before:text-xs [&>li]:before:font-bold [&>li]:before:text-ink [&>li]:before:content-[counter(s)]">
    {children}
  </ol>
);
const Say = ({ children }: { children: ReactNode }) => <p className="mt-1.5 text-muted [&_b]:font-semibold [&_b]:text-ink">{children}</p>;

/**
 * The whole of two-step sign-in in plain words: on the staff Help page and under the code box when signing in.
 * Written for anyone who is asked for a code, so it stays right if students are asked one day too.
 */
export function TwoStepGuide() {
  return (
    <div className="divide-y divide-line text-left text-sm leading-relaxed">
      <Part title="What it is">
        <Say>After your password you type a 6-digit code from an app on your phone. Someone who steals your password still cannot get in. It is free and needs no SMS.</Say>
      </Part>
      <Part title="Set it up on a computer">
        <Steps>
          <li>On your phone, install <b>Google Authenticator</b> from the Play Store or App Store.</li>
          <li>On the computer, open <b>My profile</b>, then <b>Two-step sign-in</b>, and press <b>Set it up</b>. A square QR code shows.</li>
          <li>On the phone, open Google Authenticator, press <b>+</b>, then <b>Scan a QR code</b>, and point the phone at the screen.</li>
          <li>The phone now shows a 6-digit code. Type it on the computer.</li>
          <li>Write down the 8 backup codes. They are shown only once.</li>
        </Steps>
      </Part>
      <Part title="Set it up using only your phone">
        <Steps>
          <li>Install <b>Google Authenticator</b> from the Play Store or App Store.</li>
          <li>In the LMS, open <b>Two-step sign-in</b> in your profile, press <b>Set it up</b>, then <b>Copy key</b>.</li>
          <li>Open Google Authenticator, press <b>+</b>, then <b>Enter a setup key</b>.</li>
          <li>Write “Al Midrar LMS” as the name, paste the key, keep <b>Time based</b> and press <b>Add</b>.</li>
          <li>Go back to the LMS and type the 6-digit code from the app.</li>
          <li>Write down the 8 backup codes. They are shown only once.</li>
        </Steps>
      </Part>
      <Part title="Signing in after that">
        <Steps>
          <li>Type your email and password.</li>
          <li>Open Google Authenticator on your phone and type the newest code.</li>
          <li>On your own phone or computer you can tick <b>Do not ask on this device for 30 days</b>. Never tick it on a shared computer.</li>
        </Steps>
      </Part>
      <Part title="Signing in on a second device">
        <Say>You do not set it up again. The codes on your one phone work on every device, on the website and in the app. Each code works once, so wait for the next one if you just used it.</Say>
      </Part>
      <Part title="The code is refused">
        <Say>Use the newest code; it changes every 30 seconds. In your phone’s settings, turn on <b>automatic date and time</b>. After 5 wrong codes, wait 10 minutes.</Say>
      </Part>
      <Part title="Your phone is not with you">
        <Say>Press <b>Use a backup code</b> when signing in and type one of your 8 codes. Each one works once. Keep them on paper, not only on your phone.</Say>
      </Part>
      <Part title="New, lost or stolen phone">
        <Say><b>New phone:</b> open Two-step sign-in in your profile and press <b>Change phone</b>.</Say>
        <Say><b>Lost phone and no backup codes:</b> ask the super admin to reset two-step sign-in for you, then set it up again.</Say>
        <Say><b>Stolen phone:</b> tell the super admin at once, even if you have your codes. They set a new password for you and reset two-step sign-in, which signs that phone out.</Say>
      </Part>
      <div className="pt-4"><HelpContact message="Assalam u alaikum, I need help with two-step sign-in in the LMS." /></div>
    </div>
  );
}
