'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import ClientCrmEngine from './ClientCrmEngine';
import type { CrmClient } from '@/types/booking';

interface SpaceClientCrmWidgetProps {
  space: any;
}

/**
 * Plug-and-play wrapper for using the decoupled `ClientCrmEngine` inside ANY Space
 * (when added from the Toolbox / `מחסן הכלים` as `clients_crm`).
 */
export default function SpaceClientCrmWidget({ space }: SpaceClientCrmWidgetProps) {
  const { user } = useAuth();
  const [clients, setClients] = useState<CrmClient[]>([]);
  const [loading, setLoading] = useState(true);

  const spaceId = String(space?.id || '');
  const ownerId = String(user?.id || space?.creatorId || '');

  const loadClients = useCallback(async () => {
    if (!spaceId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/booking/clients?spaceId=${encodeURIComponent(spaceId)}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setClients(Array.isArray(data?.clients) ? data.clients : []);
      }
    } catch (err) {
      console.error('[SpaceClientCrmWidget] load error:', err);
    } finally {
      setLoading(false);
    }
  }, [spaceId]);

  useEffect(() => {
    loadClients();
  }, [loadClients]);

  return (
    <section
      dir="rtl"
      style={{
        background: '#f8fafc',
        borderRadius: '20px',
        padding: '1rem',
        border: '1px solid #e2e8f0',
        marginBottom: '1rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
          👥 ניהול לקוחות ({clients.length})
        </h3>
      </div>
      <ClientCrmEngine
        spaceId={spaceId}
        ownerId={ownerId}
        clients={clients}
        loading={loading}
        onRefresh={loadClients}
      />
    </section>
  );
}
