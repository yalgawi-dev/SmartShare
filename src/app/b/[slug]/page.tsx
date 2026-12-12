import React from 'react';
import PublicBookingFlow from '@/components/common/BookingEngine/PublicBookingFlow';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ embed?: string; returnTo?: string }>;
}

export default async function PublicBusinessBookingPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const embedMode = sp?.embed === '1' || sp?.embed === 'true';
  const rawReturn = typeof sp?.returnTo === 'string' ? sp.returnTo : '';
  // Allow only safe internal relative paths for returnTo
  const returnTo = rawReturn.startsWith('/') && !rawReturn.startsWith('//') ? rawReturn : '';

  return <PublicBookingFlow slug={slug} embedMode={embedMode} returnTo={returnTo} />;
}
