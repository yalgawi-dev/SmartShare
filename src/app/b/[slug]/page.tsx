import React from 'react';
import PublicBookingFlow from '@/components/common/BookingEngine/PublicBookingFlow';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ embed?: string }>;
}

export default async function PublicBusinessBookingPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const sp = await searchParams;
  const embedMode = sp?.embed === '1' || sp?.embed === 'true';

  return <PublicBookingFlow slug={slug} embedMode={embedMode} />;
}
