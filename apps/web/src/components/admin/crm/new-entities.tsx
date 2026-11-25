'use client';

import { useRouter } from 'next/navigation';
import { ContactForm } from './contacts';
import { LeadForm } from './leads';

export function NewContact() {
  const router = useRouter();
  return <ContactForm onSaved={(id) => router.push(`/yonetim/kisiler/${id}`)} />;
}

export function NewLead() {
  const router = useRouter();
  return <LeadForm onSaved={(id) => router.push(`/yonetim/firsatlar/${id}`)} />;
}
