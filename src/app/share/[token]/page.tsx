import type { Metadata } from 'next';
import { buildSharePageMetadata } from '@/utils/shareMetadataBuilder';
import SharePageClient from './SharePageClient';

interface SharePageRouteProps {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ c?: string; subject?: string }>;
}

export async function generateMetadata({
  params,
  searchParams,
}: SharePageRouteProps): Promise<Metadata> {
  const { token } = await params;
  const sp = await searchParams;
  const campaignCode = typeof sp?.c === 'string' ? sp.c.trim() : '';
  return buildSharePageMetadata(token, campaignCode);
}

export default async function PublicSharePage({ params, searchParams }: SharePageRouteProps) {
  const { token } = await params;
  const sp = await searchParams;
  const campaignCode = typeof sp?.c === 'string' ? sp.c.trim() : '';
  return <SharePageClient token={token} initialCampaignCode={campaignCode} />;
}
