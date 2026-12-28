import { NextRequest, NextResponse } from 'next/server';

const CITIES_RESOURCE_ID = '5c78e9fa-c2e2-4771-93ff-7f400a12f7ba';
const SCHOOLS_RESOURCE_ID = '2055063b-93e8-4d6a-b2c5-c253d18c0cf6';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let cachedCities: { fetchedAt: number; list: string[] } | null = null;
const cachedSchoolsByCity = new Map<
  string,
  {
    fetchedAt: number;
    schools: Array<{ semel: string; name: string; city: string; stage: string }>;
  }
>();

async function loadAllIsraeliCities(): Promise<string[]> {
  if (cachedCities && Date.now() - cachedCities.fetchedAt < CACHE_TTL_MS && cachedCities.list.length > 0) {
    return cachedCities.list;
  }
  const url = `https://data.gov.il/api/3/action/datastore_search?resource_id=${CITIES_RESOURCE_ID}&limit=2000`;
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`data.gov.il cities HTTP ${res.status}`);
  const json = await res.json();
  const records = Array.isArray(json?.result?.records) ? json.result.records : [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const r of records) {
    const raw = String(r?.['שם_ישוב'] || '').trim();
    if (!raw || raw === 'לא רשום' || seen.has(raw)) continue;
    seen.add(raw);
    list.push(raw);
  }
  list.sort((a, b) => a.localeCompare(b, 'he'));
  cachedCities = { fetchedAt: Date.now(), list };
  return list;
}

async function loadOfficialSchoolsForCity(
  city: string
): Promise<Array<{ semel: string; name: string; city: string; stage: string }>> {
  const cleanCity = city.trim();
  if (!cleanCity) return [];
  const cached = cachedSchoolsByCity.get(cleanCity);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.schools;
  }

  const filters = encodeURIComponent(
    JSON.stringify({
      ISV_SHEM_ISHUV: cleanCity,
      TEUR_STATUS: 'פעיל',
    })
  );
  const url = `https://data.gov.il/api/3/action/datastore_search?resource_id=${SCHOOLS_RESOURCE_ID}&filters=${filters}&limit=2000`;
  const res = await fetch(url, { next: { revalidate: 86400 } });
  if (!res.ok) throw new Error(`data.gov.il schools HTTP ${res.status}`);
  const json = await res.json();
  const records = Array.isArray(json?.result?.records) ? json.result.records : [];

  const seen = new Set<string>();
  const schools: Array<{ semel: string; name: string; city: string; stage: string }> = [];
  for (const r of records) {
    const stage = String(r?.TEUR_SHLAV_HINUH || '').trim();
    // Filter out kindergartens & non-school administrative entities
    if (!stage || /גן ילדים|לא רלוונטי/.test(stage)) continue;
    const name = String(r?.SHEM_MOSAD || '').trim();
    const semel = String(r?.SEMEL_MOSAD || '').trim();
    if (!name || seen.has(`${semel}_${name}`)) continue;
    seen.add(`${semel}_${name}`);
    schools.push({
      semel,
      name,
      city: String(r?.ISV_SHEM_ISHUV || cleanCity).trim(),
      stage,
    });
  }
  schools.sort((a, b) => a.name.localeCompare(b.name, 'he'));
  cachedSchoolsByCity.set(cleanCity, { fetchedAt: Date.now(), schools });
  return schools;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = (searchParams.get('mode') || 'cities').trim();
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const city = (searchParams.get('city') || '').trim();

  try {
    if (mode === 'cities') {
      const all = await loadAllIsraeliCities();
      const filtered = q
        ? [
            ...all.filter((c) => c.toLowerCase().startsWith(q)),
            ...all.filter((c) => !c.toLowerCase().startsWith(q) && c.toLowerCase().includes(q)),
          ].slice(0, 40)
        : all.slice(0, 60);

      return NextResponse.json(
        { ok: true, total: all.length, cities: filtered },
        { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
      );
    }

    if (mode === 'schools') {
      if (!city) {
        return NextResponse.json({ ok: true, schools: [] });
      }
      const allInCity = await loadOfficialSchoolsForCity(city);
      const filtered = q
        ? allInCity.filter(
            (s) =>
              s.name.toLowerCase().includes(q) ||
              s.stage.toLowerCase().includes(q) ||
              s.semel.includes(q)
          )
        : allInCity;

      return NextResponse.json(
        { ok: true, total: allInCity.length, schools: filtered.slice(0, 120) },
        { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
      );
    }

    return NextResponse.json({ ok: false, error: 'Unsupported mode' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Failed to query data.gov.il' },
      { status: 502 }
    );
  }
}
