import type { DateTime } from 'luxon'
import { COUNTRY_ZONES } from './country-zones.generated'
import { normalize } from './normalize'

/**
 * A country answers with the time in its capital. There is no official main
 * zone per country to use instead: CLDR names one for only eleven of them.
 *
 * Names, capitals and codes are hand-kept; the zones are not, see
 * `scripts/lib/country-zones.ts`. Capitals are spelled the way the city table
 * spells them, so the map finds the dot. A country that shares its name with its
 * capital or only city (Singapore, Luxembourg, Monaco) is left to the city
 * layers, unless a larger town elsewhere has the name, as with San Marino.
 * Georgia is left to the US states.
 */
export interface Country {
  name: string
  capital: string
  /** The capital's zone. */
  iana: string
  /** Every zone the country has, the capital's first. */
  zones: readonly string[]
}

/** `code` is ISO 3166-1, null for a place that has none. */
type CountryRow = readonly [name: string, capital: string, code: string | null, aliases?: readonly string[]]

export const COUNTRY_ROWS: readonly CountryRow[] = [
  // --- North America and the Caribbean ---
  ['United States', 'Washington, D.C.', 'US', ['usa', 'us', 'america', 'united states of america']],
  ['Canada', 'Ottawa', 'CA'],
  ['Mexico', 'Mexico City', 'MX'],
  ['Greenland', 'Nuuk', 'GL'],
  ['Bermuda', 'Hamilton', 'BM'],
  ['Belize', 'Belmopan', 'BZ'],
  ['Costa Rica', 'San José', 'CR'],
  ['El Salvador', 'San Salvador', 'SV'],
  ['Guatemala', 'Guatemala', 'GT'],
  ['Honduras', 'Tegucigalpa', 'HN'],
  ['Nicaragua', 'Managua', 'NI'],
  ['Panama', 'Panama City', 'PA'],
  ['Anguilla', 'The Valley', 'AI'],
  ['Antigua and Barbuda', 'Saint John’s', 'AG'],
  ['Aruba', 'Oranjestad', 'AW'],
  ['Bahamas', 'Nassau', 'BS', ['the bahamas']],
  ['Barbados', 'Bridgetown', 'BB'],
  ['Bonaire', 'Kralendijk', 'BQ', ['bonaire, saint eustatius and saba']],
  ['British Virgin Islands', 'Road Town', 'VG'],
  ['Cayman Islands', 'George Town', 'KY'],
  ['Cuba', 'Havana', 'CU'],
  ['Curaçao', 'Willemstad', 'CW'],
  ['Dominica', 'Roseau', 'DM'],
  ['Dominican Republic', 'Santo Domingo', 'DO'],
  ['Grenada', 'St. George’s', 'GD'],
  ['Guadeloupe', 'Basse-Terre', 'GP'],
  ['Haiti', 'Port-au-Prince', 'HT'],
  ['Jamaica', 'Kingston', 'JM'],
  ['Martinique', 'Fort-de-France', 'MQ'],
  ['Montserrat', 'Brades', 'MS'],
  ['Puerto Rico', 'San Juan', 'PR'],
  ['Saint Barthélemy', 'Gustavia', 'BL', ['st barts', 'st barths']],
  ['Saint Kitts and Nevis', 'Basseterre', 'KN', ['st kitts and nevis']],
  ['Saint Lucia', 'Castries', 'LC', ['st lucia']],
  ['Saint Martin', 'Marigot', 'MF', ['st martin']],
  ['Saint Pierre and Miquelon', 'Saint-Pierre', 'PM', ['st pierre and miquelon']],
  ['Saint Vincent and the Grenadines', 'Kingstown', 'VC', ['st vincent and the grenadines']],
  ['Sint Maarten', 'Philipsburg', 'SX', ['st maarten']],
  ['Trinidad and Tobago', 'Port-of-Spain', 'TT'],
  ['Turks and Caicos Islands', 'Cockburn Town', 'TC', ['turks and caicos']],
  ['US Virgin Islands', 'Charlotte Amalie', 'VI', ['united states virgin islands']],

  // --- South America ---
  ['Argentina', 'Buenos Aires', 'AR'],
  ['Bolivia', 'Sucre', 'BO'],
  ['Brazil', 'Brasília', 'BR', ['brasil']],
  ['Chile', 'Santiago', 'CL'],
  ['Colombia', 'Bogotá', 'CO'],
  ['Ecuador', 'Quito', 'EC'],
  ['Falkland Islands', 'Stanley', 'FK'],
  ['French Guiana', 'Cayenne', 'GF'],
  ['Guyana', 'Georgetown', 'GY'],
  ['Paraguay', 'Asunción', 'PY'],
  ['Peru', 'Lima', 'PE'],
  ['Suriname', 'Paramaribo', 'SR'],
  ['Uruguay', 'Montevideo', 'UY'],
  ['Venezuela', 'Caracas', 'VE'],

  // --- Europe ---
  ['Åland', 'Mariehamn', 'AX', ['aland islands']],
  ['Albania', 'Tirana', 'AL'],
  ['Andorra', 'Andorra la Vella', 'AD'],
  ['Austria', 'Vienna', 'AT'],
  ['Belarus', 'Minsk', 'BY'],
  ['Belgium', 'Brussels', 'BE'],
  ['Bosnia and Herzegovina', 'Sarajevo', 'BA', ['bosnia']],
  ['Bulgaria', 'Sofia', 'BG'],
  ['Croatia', 'Zagreb', 'HR'],
  ['Cyprus', 'Nicosia', 'CY'],
  ['Czech Republic', 'Prague', 'CZ', ['czechia']],
  ['Denmark', 'Copenhagen', 'DK'],
  ['Estonia', 'Tallinn', 'EE'],
  ['Faroe Islands', 'Tórshavn', 'FO'],
  ['Finland', 'Helsinki', 'FI'],
  ['France', 'Paris', 'FR'],
  ['Germany', 'Berlin', 'DE'],
  ['Greece', 'Athens', 'GR'],
  ['Guernsey', 'St Peter Port', 'GG'],
  ['Hungary', 'Budapest', 'HU'],
  ['Iceland', 'Reykjavík', 'IS'],
  ['Ireland', 'Dublin', 'IE'],
  ['Isle of Man', 'Douglas', 'IM'],
  ['Italy', 'Rome', 'IT'],
  ['Jersey', 'Saint Helier', 'JE'],
  ['Kosovo', 'Pristina', 'XK'],
  ['Latvia', 'Riga', 'LV'],
  ['Liechtenstein', 'Vaduz', 'LI'],
  ['Lithuania', 'Vilnius', 'LT'],
  ['Malta', 'Valletta', 'MT'],
  ['Moldova', 'Chișinău', 'MD'],
  ['Montenegro', 'Podgorica', 'ME'],
  ['Netherlands', 'Amsterdam', 'NL', ['holland', 'the netherlands']],
  ['North Macedonia', 'Skopje', 'MK', ['macedonia']],
  ['Norway', 'Oslo', 'NO'],
  ['Poland', 'Warsaw', 'PL'],
  ['Portugal', 'Lisbon', 'PT'],
  ['Romania', 'Bucharest', 'RO'],
  ['Russia', 'Moscow', 'RU'],
  ['San Marino', 'San Marino', 'SM'],
  ['Serbia', 'Belgrade', 'RS'],
  ['Slovakia', 'Bratislava', 'SK'],
  ['Slovenia', 'Ljubljana', 'SI'],
  ['Spain', 'Madrid', 'ES'],
  ['Svalbard', 'Longyearbyen', 'SJ', ['svalbard and jan mayen']],
  ['Sweden', 'Stockholm', 'SE'],
  ['Switzerland', 'Bern', 'CH'],
  ['Turkey', 'Ankara', 'TR', ['türkiye']],
  ['Ukraine', 'Kyiv', 'UA'],
  ['United Kingdom', 'London', 'GB', ['uk', 'great britain', 'britain', 'england']],
  ['Vatican City', 'Vatican City', 'VA', ['vatican']],

  // --- Africa ---
  ['Algeria', 'Algiers', 'DZ'],
  ['Angola', 'Luanda', 'AO'],
  ['Benin', 'Porto-Novo', 'BJ'],
  ['Botswana', 'Gaborone', 'BW'],
  ['Burkina Faso', 'Ouagadougou', 'BF'],
  ['Burundi', 'Gitega', 'BI'],
  ['Cameroon', 'Yaoundé', 'CM'],
  ['Cape Verde', 'Praia', 'CV', ['cabo verde']],
  ['Central African Republic', 'Bangui', 'CF'],
  ['Chad', 'N’Djamena', 'TD'],
  ['Comoros', 'Moroni', 'KM'],
  ['DR Congo', 'Kinshasa', 'CD', ['drc', 'congo', 'democratic republic of the congo', 'congo kinshasa']],
  ['Republic of the Congo', 'Brazzaville', 'CG', ['congo brazzaville']],
  ['Egypt', 'Cairo', 'EG'],
  ['Equatorial Guinea', 'Ciudad de la Paz', 'GQ'],
  ['Eritrea', 'Asmara', 'ER'],
  ['Eswatini', 'Mbabane', 'SZ', ['swaziland']],
  ['Ethiopia', 'Addis Ababa', 'ET'],
  ['Gabon', 'Libreville', 'GA'],
  ['Gambia', 'Banjul', 'GM', ['the gambia']],
  ['Ghana', 'Accra', 'GH'],
  ['Guinea', 'Conakry', 'GN'],
  ['Guinea-Bissau', 'Bissau', 'GW', ['guinea bissau']],
  ['Ivory Coast', 'Yamoussoukro', 'CI', ['cote divoire', 'côte d’ivoire']],
  ['Kenya', 'Nairobi', 'KE'],
  ['Lesotho', 'Maseru', 'LS'],
  ['Liberia', 'Monrovia', 'LR'],
  ['Libya', 'Tripoli', 'LY'],
  ['Madagascar', 'Antananarivo', 'MG'],
  ['Malawi', 'Lilongwe', 'MW'],
  ['Mali', 'Bamako', 'ML'],
  ['Mauritania', 'Nouakchott', 'MR'],
  ['Mauritius', 'Port Louis', 'MU'],
  ['Mayotte', 'Mamoudzou', 'YT'],
  ['Morocco', 'Rabat', 'MA'],
  ['Mozambique', 'Maputo', 'MZ'],
  ['Namibia', 'Windhoek', 'NA'],
  ['Niger', 'Niamey', 'NE'],
  ['Nigeria', 'Abuja', 'NG'],
  ['Réunion', 'Saint-Denis', 'RE'],
  ['Rwanda', 'Kigali', 'RW'],
  ['Saint Helena', 'Jamestown', 'SH', ['st helena']],
  ['São Tomé and Príncipe', 'São Tomé', 'ST', ['sao tome and principe']],
  ['Senegal', 'Dakar', 'SN'],
  ['Seychelles', 'Victoria', 'SC'],
  ['Sierra Leone', 'Freetown', 'SL'],
  ['Somalia', 'Mogadishu', 'SO'],
  ['Somaliland', 'Hargeysa', null],
  ['South Africa', 'Pretoria', 'ZA'],
  ['South Sudan', 'Juba', 'SS'],
  ['Sudan', 'Khartoum', 'SD'],
  ['Tanzania', 'Dodoma', 'TZ'],
  ['Togo', 'Lomé', 'TG'],
  ['Tunisia', 'Tunis', 'TN'],
  ['Uganda', 'Kampala', 'UG'],
  ['Western Sahara', 'Laayoune', 'EH'],
  ['Zambia', 'Lusaka', 'ZM'],
  ['Zimbabwe', 'Harare', 'ZW'],

  // --- Asia ---
  ['Afghanistan', 'Kabul', 'AF'],
  ['Armenia', 'Yerevan', 'AM'],
  ['Azerbaijan', 'Baku', 'AZ'],
  ['Bahrain', 'Manama', 'BH'],
  ['Bangladesh', 'Dhaka', 'BD'],
  ['Bhutan', 'Thimphu', 'BT'],
  ['Brunei', 'Bandar Seri Begawan', 'BN'],
  ['Cambodia', 'Phnom Penh', 'KH'],
  ['China', 'Beijing', 'CN'],
  ['East Timor', 'Dili', 'TL', ['timor leste', 'timor-leste']],
  ['India', 'New Delhi', 'IN'],
  ['Indonesia', 'Jakarta', 'ID'],
  ['Iran', 'Tehran', 'IR'],
  ['Iraq', 'Baghdad', 'IQ'],
  ['Israel', 'Jerusalem', 'IL'],
  ['Japan', 'Tokyo', 'JP'],
  ['Jordan', 'Amman', 'JO'],
  ['Kazakhstan', 'Astana', 'KZ'],
  ['Kuwait', 'Kuwait City', 'KW'],
  ['Kyrgyzstan', 'Bishkek', 'KG'],
  ['Laos', 'Vientiane', 'LA'],
  ['Lebanon', 'Beirut', 'LB'],
  ['Macau', 'Macau', 'MO', ['macao']],
  ['Malaysia', 'Kuala Lumpur', 'MY'],
  ['Maldives', 'Malé', 'MV'],
  ['Mongolia', 'Ulaanbaatar', 'MN'],
  ['Myanmar', 'Naypyidaw', 'MM', ['burma']],
  ['Nepal', 'Kathmandu', 'NP'],
  ['North Korea', 'Pyongyang', 'KP'],
  ['Northern Cyprus', 'Nicosia', null],
  ['Oman', 'Muscat', 'OM'],
  ['Pakistan', 'Islamabad', 'PK'],
  ['Palestine', 'Ramallah', 'PS', ['palestinian territory']],
  ['Philippines', 'Manila', 'PH', ['the philippines']],
  ['Qatar', 'Doha', 'QA'],
  ['Saudi Arabia', 'Riyadh', 'SA'],
  ['South Korea', 'Seoul', 'KR', ['korea']],
  ['Sri Lanka', 'Colombo', 'LK'],
  ['Syria', 'Damascus', 'SY'],
  ['Taiwan', 'Taipei', 'TW'],
  ['Tajikistan', 'Dushanbe', 'TJ'],
  ['Thailand', 'Bangkok', 'TH'],
  ['Turkmenistan', 'Ashgabat', 'TM'],
  ['United Arab Emirates', 'Abu Dhabi', 'AE', ['uae']],
  ['Uzbekistan', 'Tashkent', 'UZ'],
  ['Vietnam', 'Hanoi', 'VN'],
  ['Yemen', 'Sana’a', 'YE'],

  // --- Oceania ---
  ['American Samoa', 'Pago Pago', 'AS'],
  ['Australia', 'Canberra', 'AU'],
  ['Christmas Island', 'Flying Fish Cove', 'CX'],
  ['Cocos Islands', 'West Island', 'CC', ['cocos keeling islands']],
  ['Cook Islands', 'Avarua', 'CK'],
  ['Fiji', 'Suva', 'FJ'],
  ['French Polynesia', 'Papeete', 'PF'],
  ['Guam', 'Agana', 'GU'],
  ['Kiribati', 'Tarawa', 'KI'],
  ['Marshall Islands', 'Majuro', 'MH'],
  ['Micronesia', 'Palikir', 'FM', ['federated states of micronesia']],
  ['Nauru', 'Yaren', 'NR'],
  ['New Caledonia', 'Nouméa', 'NC'],
  ['New Zealand', 'Wellington', 'NZ', ['nz']],
  ['Niue', 'Alofi', 'NU'],
  ['Norfolk Island', 'Kingston', 'NF'],
  ['Northern Mariana Islands', 'Saipan', 'MP'],
  ['Palau', 'Ngerulmud', 'PW'],
  ['Papua New Guinea', 'Port Moresby', 'PG'],
  ['Pitcairn', 'Adamstown', 'PN', ['pitcairn islands']],
  ['Samoa', 'Apia', 'WS'],
  ['Solomon Islands', 'Honiara', 'SB'],
  ['Tokelau', 'Atafu', 'TK'],
  ['Tonga', 'Nukuʻalofa', 'TO'],
  ['Tuvalu', 'Funafuti', 'TV'],
  ['Vanuatu', 'Port Vila', 'VU'],
  ['Wallis and Futuna', 'Mata-Utu', 'WF'],
]

const byName = new Map<string, Country>()
for (const [name, capital, , aliases = []] of COUNTRY_ROWS) {
  // A new row has none until `countries:generate`, which has to load this file, has run.
  const zones = COUNTRY_ZONES[name] ?? []
  const country: Country = { name, capital, iana: zones[0], zones }
  for (const key of [name, ...aliases]) byName.set(normalize(key), country)
}

export function lookupCountry(input: string): Country | null {
  return byName.get(normalize(input)) ?? null
}

/** Every name of every country, normalized. */
export const COUNTRY_KEYS: readonly string[] = [...byName.keys()]

/** Every spelling the parser has to keep in one piece: `Trinidad and Tobago`. */
export const COUNTRY_PHRASES: readonly string[] = COUNTRY_ROWS.flatMap(([name, , , aliases = []]) => [name, ...aliases])
  .map((phrase) => phrase.toLowerCase())
  .filter((phrase) => phrase.includes(' '))

/** The spellings the datasets use that `lookupCountry` does not settle. */
const LABELS: Record<string, string> = {
  'United States': 'USA',
  'United States of America': 'USA',
  'USA': 'USA',
  // The airport data's name for Brazzaville's; people mean Kinshasa's.
  'Congo': 'Republic of the Congo',
  'Hong Kong S.A.R.': 'Hong Kong',
  'Macau S.A.R': 'Macau',
  'Vatican (Holy Sea)': 'Vatican City',
}

/** One spelling per country, whichever dataset the name came from. */
export function countryLabel(name: string): string {
  return LABELS[name] ?? lookupCountry(name)?.name ?? name
}

/** On the day itself, since zones part and meet with daylight saving. */
export function keepsSeveralTimes(country: Country, at: DateTime): boolean {
  return new Set(country.zones.map((zone) => at.setZone(zone).offset)).size > 1
}
