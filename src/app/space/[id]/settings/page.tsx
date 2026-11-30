'use client';
import { PartnersDirectoryWidget } from '../../../../components/widgets/Partners/PartnersDirectoryWidget';
import { SpaceAnnouncementSettingsCard } from '../../../../components/common/SpaceAnnouncementBanner';
import { BusinessCardSettingsCard } from '../../../../components/space/BusinessCardSettingsCard';

import { use, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSpaces } from '../../../context/SpacesContext';
import { useAuth } from '../../../context/AuthContext';
import styles from '../page.module.css';
import { getFeatureById } from '../../../data/features';

export default function SpaceSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { spaces, updateSpaceSettings, updateMemberPermissions, toggleFeature, removeMember, getRoleForSpace } = useSpaces();
  const { user } = useAuth();
  
  const space = spaces.find(s => s.id === id);
  const myRole = getRoleForSpace(id);
  const isCreatorMe = myRole === 'creator' || user?.id === space?.creatorId || user?.isAdmin;
  const [vatRate, setVatRate] = useState<number>(18);
  const [expandedFeature, setExpandedFeature] = useState<string | null>(() => typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('openFeature') || (window.location.hash ? window.location.hash.replace('#', '') : null)) : null);

  useEffect(() => {
    if (space?.settings) {
      setVatRate(space.settings.defaultVatRate);
    }
  }, [space]);

  if (!space) return <div className={styles.container}><h1>המרחב אינו קיים.</h1></div>;

  const handleVatChange = (newVat: number) => {
    setVatRate(newVat);
    updateSpaceSettings(id, { defaultVatRate: newVat });
  };

  const handleToggleWallEdit = (allow: boolean) => {
    updateSpaceSettings(id, { allowPartnersToEditWall: allow });
  };

  const removeFeature = (featureId: string, featureName: string) => {
    let msg = `האם אתה בטוח שברצונך להסיר את "${featureName}"?\nהוא יוסר מהמרחב אך הנתונים יישמרו (אם קיימים).`;
    if (featureId === 'partners') {
      msg = 'שים לב! הסרת תוסף שותפים לא תמחק שותפים קיימים, אך הם לא יוכלו לגשת להוצאות. המאזנים יתאפסו. האם אתה בטוח?';
    }
    if (window.confirm(msg)) {
      toggleFeature(id, featureId as any, user?.id || 'me');
    }
  };

  return (
    <div className={styles.container} style={{ maxWidth: '800px', margin: '0 auto', paddingBottom: '7.5rem' }}>
      
      
      {/* Unified Sticky Header - Professional Premium UI */}
      <div style={{ 
        position: 'sticky', top: 0, background: 'rgba(248, 250, 252, 0.9)', 
        backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
        zIndex: 100, padding: '0.75rem 1rem', margin: '-1rem -1rem 1.5rem -1rem', 
        borderBottom: '1px solid rgba(0,0,0,0.06)', display: 'grid', 
        gridTemplateColumns: '80px 1fr 80px', alignItems: 'center', boxShadow: '0 4px 20px rgba(0,0,0,0.03)'
      }}>
        {/* Right side - Spacer */}
        <div style={{ display: 'flex', justifyContent: 'flex-start' }}></div>
        
        {/* Center - Title with Ellipsis to prevent wrapping */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', fontWeight: '800', color: 'var(--text-primary)', fontSize: '1.1rem', overflow: 'hidden', whiteSpace: 'nowrap' }}>
          <span style={{ fontSize: '1.2rem', flexShrink: 0 }}>{space.icon || '📁'}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{space.title}</span>
        </div>
        
        {/* Left side - Empty spacer to balance the grid */}
        <div></div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '3.5rem' }}>
        
        {/* GLOBAL SPACE ACCESS & MANAGED MODE SECTION (Rule 16: Independent of features) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', paddingLeft: '0.5rem', paddingRight: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--primary)', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
              ניהול הרשאות ומצב מרחב
            </span>
            <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to right, rgba(0,0,0,0.1), transparent)' }}></div>
          </div>

          <section className="card glass-panel" style={{ padding: '1.25rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', boxShadow: '0 10px 40px rgba(0,0,0,0.06)', border: '1px solid rgba(0,0,0,0.05)', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Managed Mode Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
              <div style={{ paddingLeft: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>מרחב מנוהל (היררכי)</h4>
                  <span style={{ fontSize: '0.7rem', color: '#1d4ed8', background: '#dbeafe', padding: '2px 8px', borderRadius: '12px', fontWeight: 800 }}>🛡️ בקרת גישה</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                  במצב מנוהל: מנהלים (יוצר המרחב ומנהלים ממונים) רואים את כל המידע והתיקיות. שותפים רגילים רואים רק חומרים ששויכו אליהם אישית או פריטים שהם עצמם העלו. (מתאים לצוותי מכירות, ועדי בית ובתי ספר).
                </p>
              </div>
              <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', flexShrink: 0, opacity: isCreatorMe ? 1 : 0.5, cursor: isCreatorMe ? 'pointer' : 'not-allowed' }}>
                <input 
                  type="checkbox" 
                  disabled={!isCreatorMe}
                  checked={Boolean(space.settings?.isManagedMode)}
                  onChange={(e) => {
                    if (!isCreatorMe) return;
                    updateSpaceSettings(id, {
                      isManagedMode: e.target.checked
                    });
                  }}
                  style={{ opacity: 0, width: 0, height: 0 }}
                />
                <span style={{
                  position: 'absolute', cursor: isCreatorMe ? 'pointer' : 'not-allowed', top: 0, left: 0, right: 0, bottom: 0,
                  backgroundColor: Boolean(space.settings?.isManagedMode) ? '#2563eb' : '#cbd5e1',
                  borderRadius: '34px', transition: '.3s'
                }}>
                  <span style={{
                    position: 'absolute', height: '20px', width: '20px', 
                    left: Boolean(space.settings?.isManagedMode) ? '4px' : '24px', 
                    bottom: '3px',
                    backgroundColor: 'white', borderRadius: '50%', transition: '.3s'
                  }} />
                </span>
              </label>
            </div>

            {/* Space Breaking Announcement Setting (Global Space Feature) */}
            <SpaceAnnouncementSettingsCard spaceId={id} />

            {/* Standalone Members Directory when Partners Feature is NOT enabled */}
            {!(space.features || []).includes('partners') && (
              <div style={{ marginTop: '0.5rem', borderTop: '1px solid var(--border-light)', paddingTop: '1rem' }}>
                <div style={{ marginBottom: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <h4 style={{ margin: 0, fontSize: '0.95rem', color: '#1e293b' }}>חברי המרחב והרשאות ניהול</h4>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>שליטה על תפקידי מנהל / שותף</span>
                </div>
                <PartnersDirectoryWidget space={space} />
              </div>
            )}
          </section>
        </div>

        {/* Empty State for Settings */}
        {(!space.features || space.features.length === 0) && (
          <div style={{ textAlign: 'center', padding: '4rem 2rem', background: 'white', borderRadius: '24px', boxShadow: '0 10px 40px rgba(0,0,0,0.03)', border: '1px solid rgba(0,0,0,0.05)', marginTop: '2rem' }}>
            <div style={{ fontSize: '4rem', marginBottom: '1.5rem', opacity: 0.8 }}>⚙️</div>
            <h2 style={{ fontSize: '1.75rem', color: 'var(--text-primary)', marginBottom: '1rem', fontWeight: '800' }}>לוח הבקרה שלך ריק</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '1.1rem', lineHeight: '1.6', maxWidth: '450px', margin: '0 auto 2rem auto' }}>
              כאן יופיעו ההגדרות המתקדמות של כל תוסף שתוסיף לקיר שלך.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', textAlign: 'right', background: '#f8fafc', padding: '1.5rem', borderRadius: '16px' }}>
              <div>
                <strong style={{ color: '#334155', display: 'block', marginBottom: '0.5rem' }}>🔧 ניהול תוספים</strong>
                <span style={{ fontSize: '0.9rem', color: '#64748b' }}>תוכל לכבות או להסיר תוספים (המחיקה לא מוחקת את המידע שלך!).</span>
              </div>
              <div>
                <strong style={{ color: '#334155', display: 'block', marginBottom: '0.5rem' }}>⚙️ הגדרות מתקדמות לכל כלי</strong>
                <span style={{ fontSize: '0.9rem', color: '#64748b' }}>תוכל לשלוט בהרשאות, להגדיר שיעור מע"מ לניהול הוצאות, ועוד.</span>
              </div>
            </div>
            <Link href={`/space/${id}`} style={{ display: 'inline-block', marginTop: '2.5rem', padding: '0.75rem 2rem', background: 'var(--primary)', color: 'white', borderRadius: '100px', fontWeight: 'bold', textDecoration: 'none', boxShadow: '0 4px 15px rgba(59, 130, 246, 0.3)' }}>
              חזור לקיר כדי להוסיף כלים
            </Link>
          </div>
        )}
        {/* Dynamic Features Sections */}
        {(space.features || []).map((featureId: string) => {
          const feature = getFeatureById(featureId);
          if (!feature) return null;

          return (
            <div key={featureId} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', paddingLeft: '0.5rem', paddingRight: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--primary)', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
                  הגדרות הכלים &bull; {feature.name}
                </span>
                <div style={{ flex: 1, height: '1px', background: 'linear-gradient(to right, rgba(0,0,0,0.1), transparent)' }}></div>
              </div>
              <section className="card glass-panel" style={{ padding: '0', background: 'var(--bg-card)', borderRadius: 'var(--radius-lg)', overflow: 'hidden', boxShadow: '0 10px 40px rgba(0,0,0,0.08)', border: '1px solid rgba(0,0,0,0.05)' }}>
              
              {/* Feature Header */}
              <div 
                onClick={() => setExpandedFeature(expandedFeature === featureId ? null : featureId)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(0,0,0,0.03)', borderBottom: expandedFeature === featureId ? '1px solid var(--border-light)' : 'none', padding: '1.25rem 1.5rem', cursor: 'pointer', transition: 'background 0.2s' }}
              >
                <h2 style={{ fontSize: '1.25rem', margin: 0, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.75rem', fontWeight: '800' }}>
                  <span style={{ fontSize: '1.5rem' }}>{feature.icon}</span> {feature.name}
                </h2>
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                  <button 
                    onClick={(e) => { e.stopPropagation(); removeFeature(feature.id, feature.name); }}
                    style={{ background: 'transparent', color: '#ef4444', border: '1px solid #fca5a5', padding: '0.4rem 1rem', borderRadius: 'var(--radius-full)', fontWeight: 'bold', cursor: 'pointer', fontSize: '0.85rem', transition: 'all 0.2s', backgroundColor: 'rgba(239, 68, 68, 0.05)' }}
                  >
                    הסרת הכלי
                  </button>
                  <div style={{ transform: expandedFeature === featureId ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.3s', fontSize: '1.2rem', color: 'var(--text-secondary)' }}>
                     ▼
                  </div>
                </div>
              </div>

              {/* Feature Body */}
              {expandedFeature === featureId && (
                <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', animation: 'fadeIn 0.3s ease-in-out' }}>
                
                {/* Specific configs for Finance */}
                {featureId === 'finance' && (
                  <>
                    {/* Shared Expenses Only (without debts/settlements) - Admin Only */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                      <div style={{ paddingLeft: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>מעקב הוצאות משותף בלבד (ללא התחשבנות)</h4>
                          {!isCreatorMe && <span style={{ fontSize: '0.7rem', color: '#94a3b8', background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>🔒 מנהל בלבד</span>}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                          הפיכת המערכת לריכוז וסכימת כלל ההוצאות ללא חישובי חובות, ללא אחוזים וללא קיזוזים (מתאים להורים, משקי בית ועוד). כל היסטוריית ההתחשבנות נשמרת וניתן לחזור בכל עת.
                        </p>
                      </div>
                      <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', flexShrink: 0, opacity: isCreatorMe ? 1 : 0.5, cursor: isCreatorMe ? 'pointer' : 'not-allowed' }}>
                        <input 
                          type="checkbox" 
                          disabled={!isCreatorMe}
                          checked={Boolean(space.settings?.sharedExpensesOnly || space.settings?.disableSettlements)}
                          onChange={(e) => {
                            if (!isCreatorMe) return;
                            const val = e.target.checked;
                            updateSpaceSettings(id, {
                              sharedExpensesOnly: val,
                              disableSettlements: val
                            });
                          }}
                          style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span style={{
                          position: 'absolute', cursor: isCreatorMe ? 'pointer' : 'not-allowed', top: 0, left: 0, right: 0, bottom: 0,
                          backgroundColor: Boolean(space.settings?.sharedExpensesOnly || space.settings?.disableSettlements) ? 'var(--primary)' : '#cbd5e1',
                          borderRadius: '34px', transition: '.3s'
                        }}>
                          <span style={{
                            position: 'absolute', height: '20px', width: '20px', 
                            left: Boolean(space.settings?.sharedExpensesOnly || space.settings?.disableSettlements) ? '4px' : '24px', 
                            bottom: '3px',
                            backgroundColor: 'white', borderRadius: '50%', transition: '.3s'
                          }} />
                        </span>
                      </label>
                    </div>

                    {/* Monthly Rolling Default View - Admin Only */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                      <div style={{ paddingLeft: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>👷 ספקים, קבלנים, לקוחות ושכירות (התחשבנויות-בנים)</h4>
                          {!isCreatorMe && <span style={{ fontSize: '0.7rem', color: '#94a3b8', background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>🔒 מנהל בלבד</span>}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                          הוספת לשונית ייעודית בתוך ההתחשבנויות לניהול כרטיסיות נפרדות לקבלנים, ספקים, לקוחות או שוכרי/משכירי דירות — כולל הסכם חתום, סרטון כניסה, שלבי תשלום, תזכורות ביומן וגלגול אוטומטי לראשי. כבוי כברירת מחדל.
                        </p>
                      </div>
                      <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', flexShrink: 0, opacity: isCreatorMe ? 1 : 0.5, cursor: isCreatorMe ? 'pointer' : 'not-allowed' }}>
                        <input 
                          type="checkbox" 
                          disabled={!isCreatorMe}
                          checked={Boolean(space.settings?.enableContractLedgers)}
                          onChange={(e) => {
                            if (!isCreatorMe) return;
                            updateSpaceSettings(id, { enableContractLedgers: e.target.checked });
                          }}
                          style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span style={{
                          position: 'absolute', cursor: isCreatorMe ? 'pointer' : 'not-allowed', top: 0, left: 0, right: 0, bottom: 0,
                          backgroundColor: Boolean(space.settings?.enableContractLedgers) ? 'var(--primary)' : '#cbd5e1',
                          borderRadius: '34px', transition: '.3s'
                        }}>
                          <span style={{
                            position: 'absolute', height: '20px', width: '20px', 
                            left: Boolean(space.settings?.enableContractLedgers) ? '4px' : '24px', 
                            bottom: '3px',
                            backgroundColor: 'white', borderRadius: '50%', transition: '.3s'
                          }} />
                        </span>
                      </label>
                    </div>

                    {/* Monthly Rolling Default View - Admin Only */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                      <div style={{ paddingLeft: '1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>תצוגה חודשית שוטפת אוטומטית</h4>
                          {!isCreatorMe && <span style={{ fontSize: '0.7rem', color: '#94a3b8', background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>🔒 מנהל בלבד</span>}
                        </div>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                          הצגת נתוני החודש הנוכחי (החל מה-1 לחודש) כברירת מחדל אוטומטית בקוביית סה"כ הוצאות ובמאזנים. לחיצה ארוכה על הקוביה תציג את נתוני החודש הקודם.
                        </p>
                      </div>
                      <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px', flexShrink: 0, opacity: isCreatorMe ? 1 : 0.5, cursor: isCreatorMe ? 'pointer' : 'not-allowed' }}>
                        <input 
                          type="checkbox" 
                          disabled={!isCreatorMe}
                          checked={Boolean(space.settings?.monthlyRollingDefault)}
                          onChange={(e) => {
                            if (!isCreatorMe) return;
                            updateSpaceSettings(id, {
                              monthlyRollingDefault: e.target.checked
                            });
                          }}
                          style={{ opacity: 0, width: 0, height: 0 }}
                        />
                        <span style={{
                          position: 'absolute', cursor: isCreatorMe ? 'pointer' : 'not-allowed', top: 0, left: 0, right: 0, bottom: 0,
                          backgroundColor: Boolean(space.settings?.monthlyRollingDefault) ? 'var(--primary)' : '#cbd5e1',
                          borderRadius: '34px', transition: '.3s'
                        }}>
                          <span style={{
                            position: 'absolute', height: '20px', width: '20px', 
                            left: Boolean(space.settings?.monthlyRollingDefault) ? '4px' : '24px', 
                            bottom: '3px',
                            backgroundColor: 'white', borderRadius: '50%', transition: '.3s'
                          }} />
                        </span>
                      </label>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                      <div>
                        <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem' }}>אחוז מע"מ מוגדר</h4>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>ישפיע על חישוב המע"מ בסורק</p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input 
                          type="number" 
                          value={vatRate}
                          onChange={(e) => setVatRate(Number(e.target.value))}
                          onBlur={() => handleVatChange(vatRate)}
                          style={{ width: '70px', padding: '0.4rem', borderRadius: '8px', border: '1px solid var(--border-light)', textAlign: 'center', fontWeight: 'bold' }}
                        />
                        <span style={{ fontWeight: 'bold', color: 'var(--text-secondary)' }}>%</span>
                      </div>
                    </div>
                    
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                      <div>
                        <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem' }}>צפייה בדוחות חכמים</h4>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>דוחות מפורטים של ההתחשבנות (PDF/Excel)</p>
                      </div>
                      <Link href={`/space/${space.id}/reports`} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'white', fontWeight: '600', textDecoration: 'none', padding: '0.5rem 1.25rem', background: 'var(--primary)', borderRadius: '8px', fontSize: '0.9rem', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}>
                        <span>📊</span>
                        לדוחות
                      </Link>
                    </div>
                  </>
                )}

                {/* Specific configs for Partners */}
                {featureId === 'partners' && (
                  <PartnersDirectoryWidget space={space} />
                )}

                {/* Generic features message */}
                                {/* Specific configs for Vault */}
                {featureId === 'vault' && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1.25rem', background: 'rgba(0,0,0,0.02)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-light)' }}>
                    <div>
                      <h4 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>ציר זמן ותחנות במחסן</h4>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>הצג לשונית "ציר זמן (הסיפור)" לצד מחסן המסמכים</p>
                    </div>
                    <label style={{ position: 'relative', display: 'inline-block', width: '48px', height: '26px' }}>
                      <input 
                        type="checkbox" 
                        checked={!!space.settings?.showVaultTimeline}
                        onChange={(e) => updateSpaceSettings(id, { showVaultTimeline: e.target.checked })}
                        style={{ opacity: 0, width: 0, height: 0 }}
                      />
                      <span style={{
                        position: 'absolute', cursor: 'pointer', top: 0, left: 0, right: 0, bottom: 0,
                        backgroundColor: space.settings?.showVaultTimeline ? 'var(--primary)' : '#cbd5e1',
                        borderRadius: '34px', transition: '.3s'
                      }}>
                        <span style={{
                          position: 'absolute', height: '20px', width: '20px', left: space.settings?.showVaultTimeline ? '4px' : '24px', bottom: '3px',
                          backgroundColor: 'white', borderRadius: '50%', transition: '.3s'
                        }} />
                      </span>
                    </label>
                  </div>
                )}

                {/* Specific configs for Business Card & Branding Feature */}
                {featureId === 'business_card' && (
                  <BusinessCardSettingsCard space={space} isInsideFeature={true} />
                )}

                {/* Generic features message */}
                {featureId !== 'finance' && featureId !== 'partners' && featureId !== 'vault' && featureId !== 'business_card' && (
                  <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{feature.desc}</p>
                )}

              </div>
              )}
            </section>
            </div>
          );
        })}

      </div>
    </div>
  );
}
