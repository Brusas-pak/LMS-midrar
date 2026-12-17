import { redirect } from 'next/navigation';

export default function OldHomePageAdmin() {
  redirect('/admin/website?tab=banners');
}
