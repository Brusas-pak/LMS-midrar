import { redirect } from 'next/navigation';

export default function OldInitiativesPage() {
  redirect('/admin/website?tab=welfare');
}
