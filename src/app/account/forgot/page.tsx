import { AuthTabs } from '@/components/AuthTabs';
import { ForgotForm } from './ForgotForm';

export const metadata = { title: 'Forgot password' };

export default function ForgotPage() {
  return (
    <AuthTabs tab="login" heading="Forgot your password?">
      <ForgotForm />
    </AuthTabs>
  );
}
