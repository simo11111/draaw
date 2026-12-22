/**
 * ISO 3166-1 alpha-2 country codes.
 *
 * The database stores exactly two uppercase letters (`^[A-Z]{2}$`), so every
 * country that leaves the browser has to be normalised and checked here
 * first. Names are read from the browser's own locale data (`Intl.DisplayNames`)
 * instead of shipping a translation table.
 */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ ' +
  'BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ ' +
  'EC EE EG EH ER ES ET ' +
  'FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY ' +
  'HK HM HN HR HT HU ' +
  'ID IE IL IM IN IO IQ IR IS IT ' +
  'JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ ' +
  'LA LB LC LI LK LR LS LT LU LV LY ' +
  'MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NF NG NI NL NO NP NR NU NZ ' +
  'OM ' +
  'PA PE PF PG PH PK PL PM PN PR PS PT PW PY ' +
  'QA ' +
  'RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
  'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ ' +
  'VA VC VE VG VI VN VU ' +
  'WF WS ' +
  'YE YT ' +
  'ZA ZM ZW'
)
  .trim()
  .split(/\s+/);

const CODE_SET = new Set(COUNTRY_CODES);

/** Returns the uppercase ISO code, or null for anything the database would reject. */
export function normalizeCountryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return CODE_SET.has(code) ? code : null;
}

/** A human country name for a code, falling back to the code itself. */
export function countryName(code: string, locale = 'en'): string {
  const normalized = normalizeCountryCode(code);
  if (!normalized) return '';
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(normalized) ?? normalized;
  } catch {
    return normalized;
  }
}

/** Every country, sorted by its localized name - ready for a picker. */
export function countryOptions(locale = 'en'): { code: string; name: string }[] {
  return COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) || code })).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}
