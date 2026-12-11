"use client";
// @ts-nocheck

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSpaces } from '../../context/SpacesContext';
import { AVAILABLE_FEATURES } from '../../data/features';
import { APP_VERSION } from '@/constants/version';
import { BUSINESS_CATEGORIES, type BusinessCategoryId } from '@/types/booking';

const TEMPLATES = [
  {
    id: 'coparenting',
    title: 'הורות משותפת וגירושים',
    desc: 'ניהול רגוע, מסודר ומתועד להורים שלא גרים יחד: זמני שהות והחלפות ימים, כרטיסי ילדים ומסמכים, הוצאות משותפות ותקשורת מתועדת.',
    icon: '👨‍👩‍👧‍👦',
    badge: 'ייעודי ✨',
    accent: '#4f46e5',
    accentSoft: '#eef2ff',
    gradient: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)',
    features: ['smart_calendar', 'vault', 'scanner', 'finance', 'partners', 'chat'],
    seedShelves: [
      { id: 'shelf-coparent-agreements', name: 'הסכמים ופסקי דין', icon: '⚖️', color: '#4f46e5', allowedPartners: [] },
      { id: 'shelf-coparent-children', name: 'מסמכי ילדים', icon: '👧', color: '#0891b2', allowedPartners: [] },
      { id: 'shelf-coparent-expenses', name: 'קבלות והוצאות חריגות', icon: '🧾', color: '#059669', allowedPartners: [] },
    ],
  },
  {
    id: 'rental',
    title: 'שכירות ונכסים',
    desc: 'ניהול שכירות חכם למשכיר או שוכר: כרטיסי דירות וחוזים, אחוזי שותפים נפרדים לכל נכס, פורטל ישיר לשוכר באפליקציה, חשבונות ותחזוקה.',
    icon: '🏠',
    badge: 'ייעודי ✨',
    accent: '#0f766e',
    accentSoft: '#f0fdfa',
    gradient: 'linear-gradient(135deg, #0f766e 0%, #0284c7 100%)',
    features: ['finance', 'vault', 'scanner', 'partners', 'smart_calendar', 'chat'],
    seedShelves: [
      { id: 'shelf-rental-contracts', name: 'חוזים וערבויות', icon: '📄', color: '#0f766e', allowedPartners: [], isSystemBuiltIn: true },
      { id: 'shelf-rental-utilities', name: 'חשבונות ומונים', icon: '⚡', color: '#0284c7', allowedPartners: [], isSystemBuiltIn: true },
      { id: 'shelf-rental-maintenance', name: 'תיקונים ותחזוקה', icon: '🔧', color: '#d97706', allowedPartners: [], isSystemBuiltIn: true },
    ],
  },
  {
    id: 'booking_studio',
    title: 'עסק, תורים ולקוחות',
    desc: 'יומן תורים חכם לבעלי מקצוע (ספרים, מאמני כושר, דיאטניות, מורים וקליניקות): דף הזמנה ב-3 קליקים, הטמעה באתר, התראות Push, ניהול לקוחות ועדכוני עיכוב.',
    icon: '💈',
    badge: 'ייעודי ✨',
    accent: '#2563eb',
    accentSoft: '#eff6ff',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)',
    features: ['booking', 'clients_crm', 'smart_calendar'],
  },
  { 
    id: 'scanner', 
    title: 'סורק ומחסן מסמכים חכם', 
    desc: 'סריקה מקצועית מהירה, עריכה, שיתוף, ותיוק מסמכים לפי מדפים ותיקיות בענן.', 
    icon: '📷', 
    accent: '#0284c7',
    accentSoft: '#e0f2fe',
    gradient: 'linear-gradient(135deg, #0284c7 0%, #06b6d4 100%)',
    features: ['scanner', 'vault', 'partners', 'chat'] 
  },
  { 
    id: 'finance', 
    title: 'ניהול הוצאות / התחשבנויות', 
    desc: 'ניהול תקציב, סריקת קבלות וחלוקת הוצאות בין שותפים.', 
    icon: '💰', 
    accent: '#059669',
    accentSoft: '#d1fae5',
    gradient: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    features: ['finance', 'scanner', 'partners', 'vault', 'chat'] 
  },
  { 
    id: 'medical', 
    title: 'תיעוד מסמכים ותהליכים בזמן', 
    desc: 'ציר זמן חכם לסריקת מסמכים, סיכומי פגישות ושיתוף בעלי עניין.', 
    icon: '🗂️', 
    accent: '#d97706',
    accentSoft: '#fef3c7',
    gradient: 'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
    features: ['chat', 'partners', 'vault', 'scanner'] 
  },
  { 
    id: 'event', 
    title: 'תכנון אירוע / חתונה (בקרוב)', 
    desc: 'ניהול מוזמנים (RSVP), הוצאות ספקים ותיאום משותף.', 
    icon: '🎉', 
    accent: '#db2777',
    accentSoft: '#fce7f3',
    gradient: 'linear-gradient(135deg, #db2777 0%, #ec4899 100%)',
    features: ['finance'] 
  },
  { 
    id: 'construction', 
    title: 'פרויקט בנייה / שיפוץ (בקרוב)', 
    desc: 'ניהול קבלנים, סריקת חשבוניות ותוכניות אדריכליות.', 
    icon: '🏗️', 
    accent: '#ea580c',
    accentSoft: '#ffedd5',
    gradient: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
    features: ['finance'] 
  },
  { 
    id: 'custom', 
    title: 'הרכב בעצמך (Custom)', 
    desc: 'מרחב נקי לגמרי. התחל מאפס והוסף כלים ממחסן הכלים.', 
    icon: '🧩', 
    accent: '#334155',
    accentSoft: '#f1f5f9',
    gradient: 'linear-gradient(135deg, #334155 0%, #475569 100%)',
    features: [] 
  }
];

export default function CreateSpacePage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>טוען...</div>}>
      <CreateSpaceContent />
    </Suspense>
  );
}

function CreateSpaceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addSpace } = useSpaces();
  
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null);
  const [rentalRole, setRentalRole] = useState<'landlord' | 'tenant'>('landlord');
  const [businessCategory, setBusinessCategory] = useState<BusinessCategoryId>('barber_beauty');
  const [spaceName, setSpaceName] = useState('');
  const [nameError, setNameError] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]); // Only used for custom
  const [expandedToolsIds, setExpandedToolsIds] = useState<Record<string, boolean>>({});

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    const highlight = searchParams?.get('highlight');
    if (highlight && TEMPLATES.find(t => t.id === highlight)) {
      setHighlightedId(highlight);
      setTimeout(() => {
        const el = document.getElementById(`template-${highlight}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 300);
    }
  }, [searchParams]);

  const handleSelectTemplate = (templateId: string) => {
    setSelectedTemplate(templateId);
    const template = TEMPLATES.find(t => t.id === templateId);
    if (template) {
      setSpaceName(template.title); // Set default name to template title (editable by user)
      if (templateId !== 'custom') {
        setSelectedFeatures(template.features);
      } else {
        setSelectedFeatures([]);
      }
    }
  };

  const toggleCustomFeature = (featureId: string) => {
    setSelectedFeatures(prev => 
      prev.includes(featureId) ? prev.filter(f => f !== featureId) : [...prev, featureId]
    );
  };

  const handleCreate = async () => {
    if (!spaceName.trim()) {
      setNameError('נא להזין שם למרחב החדש.');
      return;
    }
    setNameError('');
    
    const template: any = TEMPLATES.find(t => t.id === selectedTemplate);
    if (!template) return;

    const seededShelves = Array.isArray(template.seedShelves)
      ? template.seedShelves.map((s: any) => ({
          ...s,
          id: `${s.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        }))
      : undefined;

    const newId = await addSpace({
      title: spaceName.trim(),
      description: template.id === 'custom' ? 'מרחב מותאם אישית' : `מרחב מבוסס על תבנית ${template.title}`,
      icon: template.icon,
      features: selectedFeatures,
      templateId: template.id,
      ...(template.id === 'rental'
        ? {
            settings: {
              enableContractLedgers: true,
              rentalRole,
            },
          }
        : {}),
      ...(template.id === 'booking_studio'
        ? {
            settings: {
              businessCategory,
            },
          }
        : {}),
      ...(seededShelves ? { shelves: seededShelves } : {}),
    } as any);

    router.push(`/?highlight=${newId}`);
  };

  useEffect(() => {
    const handleBackStep = (e: any) => {
      if (selectedTemplate) {
        setSelectedTemplate(null);
        if (e?.detail) e.detail.handled = true;
      }
    };
    window.addEventListener('smartshare:navigate_back_one_step', handleBackStep);
    return () => window.removeEventListener('smartshare:navigate_back_one_step', handleBackStep);
  }, [selectedTemplate]);

  if (selectedTemplate) {
    const template: any = TEMPLATES.find(t => t.id === selectedTemplate);
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          background: 'linear-gradient(180deg, #eef2f7 0%, #e2e8f0 100%)',
          padding: '1rem 1rem 6.5rem',
        }}
      >
        <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Cohesive Midnight Indigo Hero Header */}
          <header
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%)',
              borderRadius: '22px',
              padding: '1.25rem 1.3rem',
              color: '#ffffff',
              boxShadow: '0 14px 32px rgba(15, 23, 42, 0.22)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.85rem',
            }}
          >
            <div
              style={{
                width: '50px',
                height: '50px',
                borderRadius: '14px',
                background: template?.gradient || 'linear-gradient(135deg, #4f46e5, #7c3aed)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.65rem',
                flexShrink: 0,
                boxShadow: '0 6px 16px rgba(0,0,0,0.28)',
              }}
            >
              {template?.icon}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#a5b4fc', marginBottom: '2px' }}>
                הגדרת מרחב חדש
              </div>
              <h1 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.25 }}>
                {template?.title}
              </h1>
            </div>
          </header>

          {/* Elevated White Card */}
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              padding: '1.25rem',
              border: '1px solid #cbd5e1',
              boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.4rem' }}>
                שם המרחב (ניתן לעריכה)
              </label>
              <input
                type="text"
                value={spaceName}
                onChange={(e) => { setSpaceName(e.target.value); if (nameError) setNameError(''); }}
                onFocus={(e) => { const t = e.target; setTimeout(() => t.select(), 50); }}
                style={{
                  width: '100%',
                  padding: '0.8rem 0.95rem',
                  borderRadius: '12px',
                  border: nameError ? '1.5px solid #dc2626' : '1.5px solid #cbd5e1',
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontSize: '1rem',
                  fontWeight: 700,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {nameError && (
                <div style={{ color: '#dc2626', fontSize: '0.82rem', fontWeight: 700, marginTop: '0.35rem' }}>
                  {nameError}
                </div>
              )}
            </div>

            {template?.id === 'booking_studio' && (
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.5rem' }}>
                  מה תחום העסק? (נתאים לך שירותים ומחירים לדוגמה)
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {BUSINESS_CATEGORIES.map((cat) => {
                    const active = businessCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setBusinessCategory(cat.id)}
                        style={{
                          padding: '0.5rem 0.8rem',
                          borderRadius: '12px',
                          border: active ? '2px solid #2563eb' : '1px solid #cbd5e1',
                          background: active ? '#eff6ff' : '#f8fafc',
                          color: active ? '#1d4ed8' : '#334155',
                          fontWeight: active ? 800 : 600,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        {cat.icon} {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {template?.id === 'rental' && (
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#1e293b', marginBottom: '0.5rem' }}>
                  מה התפקיד שלך במרחב הזה?
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                  <button
                    type="button"
                    onClick={() => setRentalRole('landlord')}
                    style={{
                      padding: '0.85rem 0.75rem',
                      borderRadius: '14px',
                      border: rentalRole === 'landlord' ? '2px solid #0f766e' : '1.5px solid #cbd5e1',
                      background: rentalRole === 'landlord' ? 'linear-gradient(135deg, #f0fdfa 0%, #ccfbf1 100%)' : '#f8fafc',
                      color: '#0f172a',
                      textAlign: 'right',
                      cursor: 'pointer',
                      boxShadow: rentalRole === 'landlord' ? '0 6px 16px rgba(15, 118, 110, 0.16)' : 'none',
                    }}
                  >
                    <div style={{ fontSize: '1.35rem', marginBottom: '0.2rem' }}>🔑</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>אני משכיר</div>
                    <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '0.15rem', lineHeight: 1.35 }}>
                      נכס אחד או יותר, גביית שכ״ד, שותפים ואחוזים לכל דירה
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRentalRole('tenant')}
                    style={{
                      padding: '0.85rem 0.75rem',
                      borderRadius: '14px',
                      border: rentalRole === 'tenant' ? '2px solid #0284c7' : '1.5px solid #cbd5e1',
                      background: rentalRole === 'tenant' ? 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)' : '#f8fafc',
                      color: '#0f172a',
                      textAlign: 'right',
                      cursor: 'pointer',
                      boxShadow: rentalRole === 'tenant' ? '0 6px 16px rgba(2, 132, 199, 0.16)' : 'none',
                    }}
                  >
                    <div style={{ fontSize: '1.35rem', marginBottom: '0.2rem' }}>🏡</div>
                    <div style={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>אני שוכר</div>
                    <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '0.15rem', lineHeight: 1.35 }}>
                      מעקב תשלומים למשכיר, חוזה, ארנונה/חשמל ותיעוד תקלות
                    </div>
                  </button>
                </div>
              </div>
            )}

            {template?.id === 'custom' ? (
              <div style={{ background: '#f8fafc', padding: '1.25rem', borderRadius: '14px', border: '1px dashed #94a3b8', textAlign: 'center' }}>
                <div style={{ fontSize: '2.2rem', marginBottom: '0.5rem' }}>🧩</div>
                <h3 style={{ margin: '0 0 0.4rem 0', color: '#0f172a', fontSize: '1.05rem', fontWeight: 900 }}>מרחב נקי לבנייה עצמאית</h3>
                <p style={{ color: '#475569', fontSize: '0.86rem', lineHeight: '1.5', margin: 0 }}>
                  המרחב ייווצר כקיר נקי וחלק, ומיד לאחר הכניסה תוכל להדליק מ<strong>מחסן הכלים</strong> רק את מה שאתה צריך.
                </p>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#334155', marginBottom: '0.5rem' }}>
                  כלים שיופעלו אוטומטית במרחב:
                </div>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {template?.features.map((fId: string) => {
                    const feature = AVAILABLE_FEATURES.find(f => f.id === fId);
                    return (
                      <span
                        key={fId}
                        style={{
                          background: template.accentSoft || '#eef2ff',
                          color: '#0f172a',
                          border: `1px solid ${template.accent || '#4f46e5'}35`,
                          padding: '0.38rem 0.72rem',
                          borderRadius: '10px',
                          fontSize: '0.8rem',
                          fontWeight: 800,
                        }}
                      >
                        {feature?.icon} {feature?.name}
                      </span>
                    );
                  })}
                </div>
                <p style={{ margin: '0.65rem 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                  * תמיד ניתן להוסיף או להסיר כלים נוספים מתוך מסך המרחב.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleCreate}
              style={{
                width: '100%',
                padding: '0.92rem',
                borderRadius: '14px',
                border: 'none',
                background: template?.gradient || 'linear-gradient(135deg, #4f46e5, #4338ca)',
                color: '#ffffff',
                fontSize: '1rem',
                fontWeight: 900,
                cursor: 'pointer',
                boxShadow: '0 10px 24px rgba(15, 23, 42, 0.18)',
                marginTop: '0.25rem',
              }}
            >
              צור מרחב והיכנס ✨
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: 'linear-gradient(180deg, #eef2f7 0%, #e2e8f0 100%)',
        padding: '0.9rem 0.9rem 6.5rem',
      }}
    >
      <div style={{ maxWidth: '960px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {/* High-Contrast Midnight Indigo Hero Header */}
        <header
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #312e81 100%)',
            borderRadius: '22px',
            padding: '1.25rem 1.35rem',
            color: '#ffffff',
            boxShadow: '0 14px 34px rgba(15, 23, 42, 0.22)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.55rem' }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                background: 'rgba(56, 189, 248, 0.18)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#7dd3fc',
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '0.72rem',
                fontWeight: 800,
              }}
            >
              <span>✨</span>
              <span>הקמת מרחב חדש ב-10 שניות</span>
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#94a3b8' }}>{APP_VERSION}</span>
          </div>
          <h1 style={{ margin: 0, fontSize: '1.45rem', fontWeight: 900, color: '#ffffff', lineHeight: 1.2 }}>
            בחר תבנית למרחב החדש
          </h1>
          <p style={{ margin: '0.35rem 0 0', fontSize: '0.86rem', color: '#cbd5e1', lineHeight: 1.45, maxWidth: '460px' }}>
            כל תבנית מכינה מראש את הכלים והתיקיות המדויקים לצורך שלך — לחץ על תבנית כדי להתחיל.
          </p>
        </header>

        {/* Crisp, Color-Coded Elevated Template Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.85rem' }}>
          {TEMPLATES.map((template: any) => {
            const isHighlighted = highlightedId === template.id;
            const isDimmed = highlightedId && !isHighlighted;
            const isToolsOpen = Boolean(expandedToolsIds[template.id]);
            const hasTools = template.features && template.features.length > 0;
            const accent = template.accent || '#4f46e5';
            const accentSoft = template.accentSoft || '#eef2ff';
            const gradient = template.gradient || 'linear-gradient(135deg, #4f46e5, #6366f1)';

            return (
              <div
                key={template.id}
                id={`template-${template.id}`}
                onClick={() => handleSelectTemplate(template.id)}
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  border: isHighlighted ? `2px solid ${accent}` : '1px solid #cbd5e1',
                  borderRight: `5px solid ${accent}`,
                  padding: '1.05rem 1.1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  opacity: isDimmed ? 0.5 : 1,
                  transform: isHighlighted ? 'scale(1.015)' : 'scale(1)',
                  boxShadow: isHighlighted
                    ? `0 0 0 3px ${accent}28, 0 16px 32px rgba(15, 23, 42, 0.14)`
                    : '0 6px 18px rgba(15, 23, 42, 0.07)',
                  transition: 'all 0.2s ease',
                  position: 'relative',
                  cursor: 'pointer',
                }}
              >
                {isHighlighted && (
                  <div style={{ position: 'absolute', top: '-10px', left: '1rem', background: accent, color: '#ffffff', padding: '2px 10px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 900, boxShadow: '0 4px 10px rgba(0,0,0,0.18)' }}>
                    מומלץ עבורך! 👇
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.8rem' }}>
                  {/* Vibrant Gradient Squircle Icon Tile */}
                  <div
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '14px',
                      background: gradient,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.55rem',
                      flexShrink: 0,
                      boxShadow: `0 6px 14px ${accent}38`,
                    }}
                  >
                    {template.icon}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
                      <span style={{ fontWeight: 900, fontSize: '1.02rem', color: '#0f172a', lineHeight: 1.25 }}>
                        {template.title}
                      </span>
                      {template.badge && (
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 900,
                            background: accentSoft,
                            color: accent,
                            border: `1px solid ${accent}40`,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            flexShrink: 0,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {template.badge}
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: '0.83rem', color: '#475569', lineHeight: 1.48, margin: '0.32rem 0 0' }}>
                      {template.desc}
                    </p>
                  </div>
                </div>

                {/* Bottom Action Bar: Collapsible Tools Peek + Clear Colored CTA Pill */}
                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    {hasTools ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedToolsIds(prev => ({ ...prev, [template.id]: !prev[template.id] }));
                        }}
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          borderRadius: '999px',
                          padding: '0.26rem 0.68rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          color: '#334155',
                          fontSize: '0.74rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        <span>כלים כלולים ({template.features.length})</span>
                        <span style={{ fontSize: '0.66rem' }}>{isToolsOpen ? '▲' : '▼'}</span>
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 700 }}>
                        בחירה חופשית של כלים
                      </span>
                    )}

                    <span
                      style={{
                        background: accentSoft,
                        color: accent,
                        border: `1px solid ${accent}38`,
                        borderRadius: '999px',
                        padding: '0.28rem 0.78rem',
                        fontSize: '0.76rem',
                        fontWeight: 900,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      בחר ←
                    </span>
                  </div>

                  {isToolsOpen && hasTools && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', paddingTop: '0.15rem' }}>
                      {template.features.map((fId: string) => {
                        const f = AVAILABLE_FEATURES.find(feat => feat.id === fId);
                        return f ? (
                          <span
                            key={fId}
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              background: accentSoft,
                              color: '#1e293b',
                              padding: '3px 8px',
                              borderRadius: '8px',
                              border: `1px solid ${accent}30`,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {f.icon} {f.name}
                          </span>
                        ) : null;
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
