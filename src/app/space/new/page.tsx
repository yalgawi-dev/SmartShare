"use client";
// @ts-nocheck

import { useState } from 'react';
import styles from './page.module.css';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSpaces } from '../../context/SpacesContext';
import { AVAILABLE_FEATURES } from '../../data/features';

import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';

const TEMPLATES = [
  {
    id: 'coparenting',
    title: 'הורות משותפת וגירושים',
    desc: 'ניהול רגוע, מסודר ומתועד להורים שלא גרים יחד: זמני שהות והחלפות ימים, כרטיסי ילדים ומסמכים, הוצאות משותפות ותקשורת מתועדת.',
    icon: '👨‍👩‍👧‍👦',
    badge: 'ייעודי',
    features: ['smart_calendar', 'vault', 'scanner', 'finance', 'partners', 'chat'],
    seedShelves: [
      { id: 'shelf-coparent-agreements', name: 'הסכמים ופסקי דין', icon: '⚖️', color: '#4f46e5', allowedPartners: [] },
      { id: 'shelf-coparent-children', name: 'מסמכי ילדים', icon: '👧', color: '#0891b2', allowedPartners: [] },
      { id: 'shelf-coparent-expenses', name: 'קבלות והוצאות חריגות', icon: '🧾', color: '#059669', allowedPartners: [] },
    ],
  },
  { 
    id: 'scanner', 
    title: 'סורק ומחסן מסמכים חכם', 
    desc: 'סריקה מקצועית מהירה, עריכה, שיתוף, ותיוק מסמכים לפי מדפים ותיקיות בענן.', 
    icon: '📷', 
    features: ['scanner', 'vault', 'partners', 'chat'] 
  },
  { 
    id: 'finance', 
    title: 'ניהול הוצאות / התחשבנויות', 
    desc: 'ניהול תקציב, סריקת קבלות וחלוקת הוצאות בין שותפים.', 
    icon: '💰', 
    features: ['finance', 'scanner', 'partners', 'vault', 'chat'] 
  },
  { 
    id: 'medical', 
    title: 'תיעוד מסמכים ותהליכים בזמן', 
    desc: 'ציר זמן חכם לסריקת מסמכים, סיכומי פגישות ושיתוף בעלי עניין.', 
    icon: '🗂️', 
    features: ['chat', 'partners', 'vault', 'scanner'] 
  },
  { 
    id: 'event', 
    title: 'תכנון אירוע / חתונה (בקרוב)', 
    desc: 'ניהול מוזמנים (RSVP), הוצאות ספקים ותיאום משותף.', 
    icon: '🎉', 
    features: ['finance'] 
  },
  { 
    id: 'construction', 
    title: 'פרויקט בנייה / שיפוץ (בקרוב)', 
    desc: 'ניהול קבלנים, סריקת חשבוניות ותוכניות אדריכליות.', 
    icon: '🏗️', 
    features: ['finance'] 
  },
  { 
    id: 'custom', 
    title: 'הרכב בעצמך (Custom)', 
    desc: 'מרחב נקי לגמרי. התחל מאפס והוסף כלים ממחסן הכלים.', 
    icon: '🧩', 
    features: [] 
  }
];

import { Suspense } from 'react';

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
    const template = TEMPLATES.find(t => t.id === selectedTemplate);
    return (
      <div className={styles.container}>
        <header className={styles.header} style={{ marginTop: '1rem' }}>
          <h1 className={styles.title}>הגדרת מרחב: {template?.icon} {template?.title}</h1>
        </header>

        <div className={styles.formGroup}>
          <label className={styles.label}>שם המרחב (ניתן לעריכה)</label>
          <input 
            type="text" 
            className={styles.input} 
            value={spaceName}
            onChange={(e) => { setSpaceName(e.target.value); if (nameError) setNameError(''); }}
              onFocus={(e) => { const t = e.target; setTimeout(() => t.select(), 50); }}
          />
          {nameError && (
            <div style={{ color: '#dc2626', fontSize: '0.82rem', fontWeight: 700, marginTop: '0.35rem' }}>
              {nameError}
            </div>
          )}
        </div>

        {template?.id === 'custom' && (
          <div className={styles.formGroup} style={{ marginTop: '2rem', animation: 'fadeIn 0.5s ease-out' }}>
            <div style={{ background: 'var(--bg-card)', padding: '2rem', borderRadius: '16px', border: '1px solid var(--border-light)', textAlign: 'center', boxShadow: 'var(--shadow-sm)' }}>
              <div style={{ fontSize: '3rem', marginBottom: '1rem', animation: 'float 3s ease-in-out infinite' }}>🧩</div>
              <h3 style={{ margin: '0 0 1rem 0', color: 'var(--text-primary)', fontSize: '1.4rem' }}>מרחב חדש נבנה עבורך</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '1rem', lineHeight: '1.5', maxWidth: '400px', margin: '0 auto 1.5rem auto' }}>
                המרחב שלך ייווצר כקיר נקי וחלק. 
                מיד לאחר הכניסה למרחב, תוכל לגשת ל<strong>מחסן הכלים</strong> ולהדליק רק את הפיצ'רים שאתה באמת צריך (למשל: סורק מסמכים, ניהול משימות, ארכיון שותפים ועוד).
              </p>
              
              {/* Mini visual simulation */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', alignItems: 'center', background: 'var(--bg-main)', padding: '1rem', borderRadius: '12px', border: '1px dashed var(--border-light)', maxWidth: '300px', margin: '0 auto' }}>
                <div style={{ width: '100%', height: '40px', background: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-light)' }}></div>
                <div style={{ width: '100%', height: '80px', background: 'rgba(99, 102, 241, 0.1)', borderRadius: '8px', border: '2px dashed var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--primary)', fontWeight: 'bold', fontSize: '1.1rem' }}>
                  ➕ מחסן הכלים
                </div>
                <div style={{ width: '100%', height: '40px', background: 'var(--bg-card)', borderRadius: '8px', border: '1px solid var(--border-light)' }}></div>
              </div>
            </div>
          </div>
        )}

        {template?.id !== 'custom' && (
          <div className={styles.formGroup} style={{ marginTop: '2rem' }}>
            <label className={styles.label}>ווידג'טים שיופעלו אוטומטית בקיר:</label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '1rem' }}>
              {template?.features.map(fId => {
                const feature = AVAILABLE_FEATURES.find(f => f.id === fId);
                return (
                  <div key={fId} style={{ background: 'rgba(255,255,255,0.1)', padding: '0.5rem 1rem', borderRadius: '8px', fontSize: '0.9rem' }}>
                    {feature?.icon} {feature?.name}
                  </div>
                )
              })}
            </div>
            <p style={{ marginTop: '1rem', fontSize: '0.85rem', color: '#999' }}>
              * תמיד תוכל להוסיף ווידג'טים נוספים לקיר המרכזי מתוך מסך המרחב.
            </p>
          </div>
        )}

        <button className={styles.submitBtn} onClick={handleCreate} style={{ marginTop: '2rem' }}>
          צור מרחב והיכנס
        </button>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <h1 className={styles.title}>בחר תבנית למרחב החדש</h1>
        <p style={{ color: '#aaa', marginTop: '0.5rem' }}>הקיר המרכזי יבנה אוטומטית בהתאם לתבנית שתבחר</p>
      </header>

      <div className={styles.featuresGrid} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.9rem' }}>
        {TEMPLATES.map((template: any) => {
          const isHighlighted = highlightedId === template.id;
          const isDimmed = highlightedId && !isHighlighted;
          const isToolsOpen = Boolean(expandedToolsIds[template.id]);
          const hasTools = template.features && template.features.length > 0;
          return (
            <div 
              key={template.id} 
              id={`template-${template.id}`}
              className={`card ${styles.featureCard}`}
              onClick={() => handleSelectTemplate(template.id)}
              style={{ 
                padding: '1.15rem', 
                display: 'flex', 
                flexDirection: 'column', 
                justifyContent: 'space-between',
                opacity: isDimmed ? 0.5 : 1,
                transform: isHighlighted ? 'scale(1.02)' : 'scale(1)',
                boxShadow: isHighlighted ? '0 0 0 3px var(--primary), 0 20px 40px rgba(99, 102, 241, 0.3)' : 'var(--shadow-sm)',
                transition: 'all 0.25s ease',
                position: 'relative',
                borderRadius: '16px',
                border: template.id === 'coparenting' ? '1.5px solid rgba(79, 70, 229, 0.45)' : '1px solid var(--border-light)',
                cursor: 'pointer'
              }}
            >
              {isHighlighted && (
                <div style={{ position: 'absolute', top: '-10px', right: '1rem', background: 'var(--primary)', color: 'white', padding: '0.15rem 0.6rem', borderRadius: '10px', fontSize: '0.75rem', fontWeight: 'bold' }}>
                  מומלץ עבורך! 👇
                </div>
              )}
              
              <div>
                <div className={styles.featureHeader} style={{ fontSize: '1.08rem', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                    <span className={styles.featureIcon} style={{ fontSize: '1.55rem', lineHeight: 1 }}>{template.icon}</span>
                    <span className={styles.featureName} style={{ fontWeight: 800, fontSize: '1.02rem', lineHeight: 1.3 }}>{template.title}</span>
                  </div>
                  {template.badge && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, background: 'rgba(79, 70, 229, 0.12)', color: '#4f46e5', padding: '2px 8px', borderRadius: '999px', flexShrink: 0 }}>
                      {template.badge}
                    </span>
                  )}
                </div>
                <p className={styles.featureDesc} style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: '1.45', margin: '0.35rem 0 0.75rem 0' }}>
                  {template.desc}
                </p>
              </div>

              {/* Clean, collapsed-by-default tools preview toggle (eliminates visual overload!) */}
              <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '0.55rem', marginTop: 'auto' }}>
                {hasTools ? (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedToolsIds(prev => ({ ...prev, [template.id]: !prev[template.id] }));
                      }}
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 'none',
                        padding: '0.15rem 0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        color: 'var(--text-secondary)',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <span>כלים כלולים בתבנית ({template.features.length})</span>
                      <span style={{ fontSize: '0.72rem' }}>{isToolsOpen ? '▲' : '▼'}</span>
                    </button>
                    {isToolsOpen && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.45rem' }}>
                        {template.features.map((fId: string) => {
                          const f = AVAILABLE_FEATURES.find(feat => feat.id === fId);
                          return f ? (
                            <span key={fId} style={{ fontSize: '0.72rem', background: 'rgba(99, 102, 241, 0.08)', color: 'var(--text-primary)', padding: '3px 7px', borderRadius: '6px', border: '1px solid var(--border-light)', whiteSpace: 'nowrap' }}>
                              {f.icon} {f.name}
                            </span>
                          ) : null;
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontStyle: 'italic' }}>
                    כלים נבחרים עצמאית מתוך מחסן הכלים
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
