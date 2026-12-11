export type FeatureId = string;

export interface Feature {
  id: FeatureId;
  name: string;
  desc: string;
  icon: string;
  requires?: FeatureId[];
  recommends?: FeatureId[];
  inDevelopment?: boolean;
}

export const AVAILABLE_FEATURES: Feature[] = [
  {
    id: 'smart_calendar',
    name: 'לוח שנה חכם ותיאומים',
    desc: 'תוסף עצמאי לניהול זמני שהות והורות בגירושים (כולל שימוש אישי שקט), החלפות חד-פעמיות או רצף, פיצול לפי ילדים, חופשות בית ספר, מצבי חירום, חוגים, מזונות ועדכון לילדים בוואטסאפ',
    icon: '📅',
    recommends: ['partners', 'finance', 'vault']
  },
  { 
    id: 'fileshare', 
    name: 'שיתוף קבצים', 
    desc: 'פורטל שיתוף קבצים ותיקיות מאובטח עם קישורים חיצוניים, קוד גישה, הגבלת הורדה ומעקב צפיות', 
    icon: '📤',
    recommends: ['partners', 'scanner', 'business_card']
  },
  { 
    id: 'business_card', 
    name: 'כרטיס ביקור ומיתוג עסקי', 
    desc: 'דף נחיתה עסקי בראש השיתופים: לוגו, סלוגן, טלפון ישיר, וואטסאפ וקישור לתיק עבודות / חומרים חיצוניים', 
    icon: '📇',
    recommends: ['fileshare']
  },
  {
    id: 'chat',
    name: 'צ\'אט מרחב',
    desc: 'מערכת הודעות קבוצתית ואישית בין חברי המרחב',
    icon: '💬',
    requires: ['partners']
  },
  { id: 'finance', name: 'התחשבנות וחשבוניות', desc: 'סריקת חשבוניות וחלוקת הוצאות בין שותפים', icon: '💰', recommends: ['scanner', 'partners', 'cashbox'] },
  { id: 'income', name: 'ניהול הכנסות', desc: 'מנוע עצמאי לניהול הכנסות למשק בית, שותפים ועסקים — מעקב גבייה, קבלות ותזרים (ללא תלות בכלים אחרים)', icon: '💵', recommends: ['finance', 'partners', 'smart_calendar'] },
  { id: 'cashbox', name: 'קופת מזומן', desc: 'העברות כספים וקופה קטנה משותפת', icon: '💸' , inDevelopment: true },
  { id: 'vault', name: 'מסמכים', desc: 'אחסון, ניהול ושיתוף חכם של המסמכים החשובים שלכם (חוזים, רשיונות, ביטוחים ועוד).', icon: '📁', inDevelopment: true, recommends: ['scanner', 'partners', 'chat'] },
  { id: 'scanner', name: 'סורק מסמכים', desc: 'סריקת חשבוניות ומסמכים רשמיים בצורה חכמה', icon: '🖨️', recommends: ['finance', 'vault'] },
  { id: 'gallery', name: 'מצלמה וגלריה', desc: 'צילום שטח ותמונות מהנייד לגלריה משותפת', icon: '📸' },
  { id: 'partners', name: 'שותפים לפרויקט', desc: 'ניהול חברי הפרויקט ואחוזי הבעלות', icon: '🤝', recommends: ['chat'] },
  {
    id: 'booking',
    name: 'מערכת תורים חכמה',
    desc: 'מנוע עצמאי לקביעת תורים ב-3 קליקים, דף נחיתה והטמעה באתר חיצוני, שעות פעילות, עיכובים בלייב והתראות Push',
    icon: '💈',
    recommends: ['clients_crm', 'smart_calendar']
  },
  {
    id: 'clients_crm',
    name: 'ניהול לקוחות (CRM)',
    desc: 'מנוע עצמאי לניהול לקוחות בכל מרחב: פרטי קשר, היסטוריית ביקורים, הערות פרטיות ווואטסאפ בקליק אחד',
    icon: '👥',
    recommends: ['booking', 'chat']
  },
  { id: 'suppliers', name: 'ספקים ובעלי מקצוע', desc: 'ריכוז קבלנים ונותני שירות', icon: '👷‍♂️' },
  { id: 'journal', name: 'יומן מעקב', desc: 'תיעוד זמנים והערות ביומן', icon: '📓' },
  { id: 'location', name: 'מיקום בזמן אמת', desc: 'שיתוף וצפייה במיקום המשתתפים על גבי מפה', icon: '📍' },
  { id: 'tasks', name: 'משימות וצ\'קליסטים', desc: 'מעקב אחר ביצוע משימות שוטפות', icon: '✅' },
  { id: 'guests', name: 'ניהול מוזמנים (RSVP)', desc: 'רשימת אורחים, הזמנות דיגיטליות ואישורי הגעה', icon: '💌' },
  { id: 'guestbook', name: 'ספר אורחים', desc: 'ברכות ואיחולים מהמשתתפים באירוע', icon: '✒️' },
  { id: 'lists', name: 'רשימות קניות', desc: 'רשימות ציוד וקניות משותפות', icon: '🛒' },
];

export const getFeatureById = (id: string) => AVAILABLE_FEATURES.find(f => f.id === id);
