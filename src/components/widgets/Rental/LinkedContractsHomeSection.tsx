'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  removeLinkedContract,
  subscribeLinkedContracts,
  type LinkedContractEntry,
} from '@/services/linkedContractsService';

interface LinkedContractsHomeSectionProps {
  userId?: string | null;
}

/**
 * Displays isolated counterparty / tenant portals (`/contract/[inviteCode]`) saved to the user's app
 * so tenants can always open their apartment directly from the App Home without searching for WhatsApp links.
 */
export const LinkedContractsHomeSection: React.FC<LinkedContractsHomeSectionProps> = ({
  userId,
}) => {
  const router = useRouter();
  const [contracts, setContracts] = useState<LinkedContractEntry[]>([]);

  useEffect(() => {
    return subscribeLinkedContracts(userId, setContracts);
  }, [userId]);

  if (contracts.length === 0) return null;

  return (
    <section
      dir="rtl"
      style={{
        marginBottom: '1.25rem',
        background: 'linear-gradient(135deg, #f0fdfa 0%, #eff6ff 100%)',
        border: '1.5px solid #99f6e4',
        borderRadius: '20px',
        padding: '0.95rem 1rem',
        boxShadow: '0 8px 24px rgba(15, 118, 110, 0.08)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '0.7rem',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <span style={{ fontSize: '1.15rem' }}>🏠</span>
          <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 900, color: '#0f172a' }}>
            הדירות והחוזים שלי (גישה ישירה)
          </h3>
        </div>
        <span
          style={{
            fontSize: '0.7rem',
            fontWeight: 800,
            color: '#0f766e',
            background: '#ccfbf1',
            padding: '2px 8px',
            borderRadius: '999px',
          }}
        >
          {contracts.length} מחובר{contracts.length > 1 ? 'ים' : ''}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: '0.65rem' }}>
        {contracts.map((item) => {
          const icon = item.profile === 'rental' ? '🏠' : item.profile === 'client' ? '💼' : '👷';
          return (
            <div
              key={item.inviteCode}
              onClick={() => router.push(`/contract/${item.inviteCode}`)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  router.push(`/contract/${item.inviteCode}`);
                }
              }}
              style={{
                background: '#ffffff',
                borderRadius: '14px',
                padding: '0.8rem 0.9rem',
                border: '1px solid #cbd5e1',
                boxShadow: '0 3px 10px rgba(15, 23, 42, 0.04)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.65rem',
                transition: 'transform 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                <div
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.25rem',
                    flexShrink: 0,
                  }}
                >
                  {icon}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: '0.9rem',
                      fontWeight: 900,
                      color: '#0f172a',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.title}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: '#475569', fontWeight: 700 }}>
                    {item.profile === 'rental' ? 'פורטל שוכר מאובטח' : 'כרטיסיית הסכם'}
                    {item.leaseEndDate ? ` • עד ${item.leaseEndDate}` : ''}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                <span
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    color: '#0f766e',
                    background: '#f0fdfa',
                    border: '1px solid #99f6e4',
                    borderRadius: '9px',
                    padding: '4px 8px',
                  }}
                >
                  פתח ←
                </span>
                <button
                  type="button"
                  title="הסר ממסך הבית"
                  aria-label="הסר ממסך הבית"
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeLinkedContract(item.inviteCode, userId);
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    padding: '4px',
                  }}
                >
                  ✕
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
