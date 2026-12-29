import type { DateTime } from 'luxon'
import { normalize } from './normalize'

/**
 * A country answers with the time in its capital. There is no official main
 * zone per country to use instead: CLDR names one for only eleven of them.
 *
 * Hand-kept. Capitals are spelled the way the city table spells them, so the map
 * finds the dot. A country that shares its name with its capital or only city
 * (Singapore, Luxembourg, Monaco) is left to the city layers, and Georgia to
 * the US states.
 */
export interface Country {
  name: string
  capital: string
  iana: string
  /** Enough zones to cover every clock the country keeps, where it keeps more than one. */
  zones?: readonly string[]
}

type CountryRow = readonly [name: string, capital: string, iana: string, aliases?: readonly string[]]

const ROWS: readonly CountryRow[] = [
  // --- North America and the Caribbean ---
  ['United States', 'Washington, D.C.', 'America/New_York', ['usa', 'us', 'america', 'united states of america']],
  ['Canada', 'Ottawa', 'America/Toronto'],
  ['Mexico', 'Mexico City', 'America/Mexico_City'],
  ['Greenland', 'Nuuk', 'America/Nuuk'],
  ['Bermuda', 'Hamilton', 'Atlantic/Bermuda'],
  ['Belize', 'Belmopan', 'America/Belize'],
  ['Costa Rica', 'San José', 'America/Costa_Rica'],
  ['El Salvador', 'San Salvador', 'America/El_Salvador'],
  ['Guatemala', 'Guatemala', 'America/Guatemala'],
  ['Honduras', 'Tegucigalpa', 'America/Tegucigalpa'],
  ['Nicaragua', 'Managua', 'America/Managua'],
  ['Panama', 'Panama City', 'America/Panama'],
  ['Antigua and Barbuda', 'Saint John’s', 'America/Antigua'],
  ['Aruba', 'Oranjestad', 'America/Aruba'],
  ['Bahamas', 'Nassau', 'America/Nassau', ['the bahamas']],
  ['Barbados', 'Bridgetown', 'America/Barbados'],
  ['British Virgin Islands', 'Road Town', 'America/Tortola'],
  ['Cayman Islands', 'George Town', 'America/Cayman'],
  ['Cuba', 'Havana', 'America/Havana'],
  ['Curaçao', 'Willemstad', 'America/Curacao'],
  ['Dominica', 'Roseau', 'America/Dominica'],
  ['Dominican Republic', 'Santo Domingo', 'America/Santo_Domingo'],
  ['Grenada', 'St. George’s', 'America/Grenada'],
  ['Guadeloupe', 'Basse-Terre', 'America/Guadeloupe'],
  ['Haiti', 'Port-au-Prince', 'America/Port-au-Prince'],
  ['Jamaica', 'Kingston', 'America/Jamaica'],
  ['Martinique', 'Fort-de-France', 'America/Martinique'],
  ['Puerto Rico', 'San Juan', 'America/Puerto_Rico'],
  ['Saint Kitts and Nevis', 'Basseterre', 'America/St_Kitts', ['st kitts and nevis']],
  ['Saint Lucia', 'Castries', 'America/St_Lucia', ['st lucia']],
  ['Saint Vincent and the Grenadines', 'Kingstown', 'America/St_Vincent', ['st vincent and the grenadines']],
  ['Trinidad and Tobago', 'Port-of-Spain', 'America/Port_of_Spain'],
  ['Turks and Caicos Islands', 'Cockburn Town', 'America/Grand_Turk', ['turks and caicos']],
  ['US Virgin Islands', 'Charlotte Amalie', 'America/St_Thomas', ['united states virgin islands']],

  // --- South America ---
  ['Argentina', 'Buenos Aires', 'America/Argentina/Buenos_Aires'],
  ['Bolivia', 'Sucre', 'America/La_Paz'],
  ['Brazil', 'Brasília', 'America/Sao_Paulo', ['brasil']],
  ['Chile', 'Santiago', 'America/Santiago'],
  ['Colombia', 'Bogotá', 'America/Bogota'],
  ['Ecuador', 'Quito', 'America/Guayaquil'],
  ['Falkland Islands', 'Stanley', 'Atlantic/Stanley'],
  ['French Guiana', 'Cayenne', 'America/Cayenne'],
  ['Guyana', 'Georgetown', 'America/Guyana'],
  ['Paraguay', 'Asunción', 'America/Asuncion'],
  ['Peru', 'Lima', 'America/Lima'],
  ['Suriname', 'Paramaribo', 'America/Paramaribo'],
  ['Uruguay', 'Montevideo', 'America/Montevideo'],
  ['Venezuela', 'Caracas', 'America/Caracas'],

  // --- Europe ---
  ['Åland', 'Mariehamn', 'Europe/Mariehamn', ['aland islands']],
  ['Albania', 'Tirana', 'Europe/Tirane'],
  ['Andorra', 'Andorra la Vella', 'Europe/Andorra'],
  ['Austria', 'Vienna', 'Europe/Vienna'],
  ['Belarus', 'Minsk', 'Europe/Minsk'],
  ['Belgium', 'Brussels', 'Europe/Brussels'],
  ['Bosnia and Herzegovina', 'Sarajevo', 'Europe/Sarajevo', ['bosnia']],
  ['Bulgaria', 'Sofia', 'Europe/Sofia'],
  ['Croatia', 'Zagreb', 'Europe/Zagreb'],
  ['Cyprus', 'Nicosia', 'Asia/Nicosia'],
  ['Czech Republic', 'Prague', 'Europe/Prague', ['czechia']],
  ['Denmark', 'Copenhagen', 'Europe/Copenhagen'],
  ['Estonia', 'Tallinn', 'Europe/Tallinn'],
  ['Faroe Islands', 'Tórshavn', 'Atlantic/Faroe'],
  ['Finland', 'Helsinki', 'Europe/Helsinki'],
  ['France', 'Paris', 'Europe/Paris'],
  ['Germany', 'Berlin', 'Europe/Berlin'],
  ['Greece', 'Athens', 'Europe/Athens'],
  ['Guernsey', 'St Peter Port', 'Europe/Guernsey'],
  ['Hungary', 'Budapest', 'Europe/Budapest'],
  ['Iceland', 'Reykjavík', 'Atlantic/Reykjavik'],
  ['Ireland', 'Dublin', 'Europe/Dublin'],
  ['Isle of Man', 'Douglas', 'Europe/Isle_of_Man'],
  ['Italy', 'Rome', 'Europe/Rome'],
  ['Jersey', 'Saint Helier', 'Europe/Jersey'],
  ['Kosovo', 'Pristina', 'Europe/Belgrade'],
  ['Latvia', 'Riga', 'Europe/Riga'],
  ['Liechtenstein', 'Vaduz', 'Europe/Vaduz'],
  ['Lithuania', 'Vilnius', 'Europe/Vilnius'],
  ['Malta', 'Valletta', 'Europe/Malta'],
  ['Moldova', 'Chișinău', 'Europe/Chisinau'],
  ['Montenegro', 'Podgorica', 'Europe/Podgorica'],
  ['Netherlands', 'Amsterdam', 'Europe/Amsterdam', ['holland', 'the netherlands']],
  ['North Macedonia', 'Skopje', 'Europe/Skopje', ['macedonia']],
  ['Norway', 'Oslo', 'Europe/Oslo'],
  ['Poland', 'Warsaw', 'Europe/Warsaw'],
  ['Portugal', 'Lisbon', 'Europe/Lisbon'],
  ['Romania', 'Bucharest', 'Europe/Bucharest'],
  ['Russia', 'Moscow', 'Europe/Moscow'],
  ['Serbia', 'Belgrade', 'Europe/Belgrade'],
  ['Slovakia', 'Bratislava', 'Europe/Bratislava'],
  ['Slovenia', 'Ljubljana', 'Europe/Ljubljana'],
  ['Spain', 'Madrid', 'Europe/Madrid'],
  ['Svalbard', 'Longyearbyen', 'Arctic/Longyearbyen'],
  ['Sweden', 'Stockholm', 'Europe/Stockholm'],
  ['Switzerland', 'Bern', 'Europe/Zurich'],
  ['Turkey', 'Ankara', 'Europe/Istanbul', ['türkiye']],
  ['Ukraine', 'Kyiv', 'Europe/Kyiv'],
  ['United Kingdom', 'London', 'Europe/London', ['uk', 'great britain', 'britain']],
  ['Vatican City', 'Vatican City', 'Europe/Vatican', ['vatican']],

  // --- Africa ---
  ['Algeria', 'Algiers', 'Africa/Algiers'],
  ['Angola', 'Luanda', 'Africa/Luanda'],
  ['Benin', 'Porto-Novo', 'Africa/Porto-Novo'],
  ['Botswana', 'Gaborone', 'Africa/Gaborone'],
  ['Burkina Faso', 'Ouagadougou', 'Africa/Ouagadougou'],
  ['Burundi', 'Gitega', 'Africa/Bujumbura'],
  ['Cameroon', 'Yaoundé', 'Africa/Douala'],
  ['Cape Verde', 'Praia', 'Atlantic/Cape_Verde', ['cabo verde']],
  ['Central African Republic', 'Bangui', 'Africa/Bangui'],
  ['Chad', 'N’Djamena', 'Africa/Ndjamena'],
  ['Comoros', 'Moroni', 'Indian/Comoro'],
  ['DR Congo', 'Kinshasa', 'Africa/Kinshasa', ['drc', 'congo', 'democratic republic of the congo', 'congo kinshasa']],
  ['Republic of the Congo', 'Brazzaville', 'Africa/Brazzaville', ['congo brazzaville']],
  ['Egypt', 'Cairo', 'Africa/Cairo'],
  ['Equatorial Guinea', 'Ciudad de la Paz', 'Africa/Malabo'],
  ['Eritrea', 'Asmara', 'Africa/Asmara'],
  ['Eswatini', 'Mbabane', 'Africa/Mbabane', ['swaziland']],
  ['Ethiopia', 'Addis Ababa', 'Africa/Addis_Ababa'],
  ['Gabon', 'Libreville', 'Africa/Libreville'],
  ['Gambia', 'Banjul', 'Africa/Banjul', ['the gambia']],
  ['Ghana', 'Accra', 'Africa/Accra'],
  ['Guinea', 'Conakry', 'Africa/Conakry'],
  ['Guinea-Bissau', 'Bissau', 'Africa/Bissau', ['guinea bissau']],
  ['Ivory Coast', 'Yamoussoukro', 'Africa/Abidjan', ['cote divoire', 'côte d’ivoire']],
  ['Kenya', 'Nairobi', 'Africa/Nairobi'],
  ['Lesotho', 'Maseru', 'Africa/Maseru'],
  ['Liberia', 'Monrovia', 'Africa/Monrovia'],
  ['Libya', 'Tripoli', 'Africa/Tripoli'],
  ['Madagascar', 'Antananarivo', 'Indian/Antananarivo'],
  ['Malawi', 'Lilongwe', 'Africa/Blantyre'],
  ['Mali', 'Bamako', 'Africa/Bamako'],
  ['Mauritania', 'Nouakchott', 'Africa/Nouakchott'],
  ['Mauritius', 'Port Louis', 'Indian/Mauritius'],
  ['Mayotte', 'Mamoudzou', 'Indian/Mayotte'],
  ['Morocco', 'Rabat', 'Africa/Casablanca'],
  ['Mozambique', 'Maputo', 'Africa/Maputo'],
  ['Namibia', 'Windhoek', 'Africa/Windhoek'],
  ['Niger', 'Niamey', 'Africa/Niamey'],
  ['Nigeria', 'Abuja', 'Africa/Lagos'],
  ['Réunion', 'Saint-Denis', 'Indian/Reunion'],
  ['Rwanda', 'Kigali', 'Africa/Kigali'],
  ['São Tomé and Príncipe', 'São Tomé', 'Africa/Sao_Tome', ['sao tome and principe']],
  ['Senegal', 'Dakar', 'Africa/Dakar'],
  ['Seychelles', 'Victoria', 'Indian/Mahe'],
  ['Sierra Leone', 'Freetown', 'Africa/Freetown'],
  ['Somalia', 'Mogadishu', 'Africa/Mogadishu'],
  ['Somaliland', 'Hargeysa', 'Africa/Mogadishu'],
  ['South Africa', 'Pretoria', 'Africa/Johannesburg'],
  ['South Sudan', 'Juba', 'Africa/Juba'],
  ['Sudan', 'Khartoum', 'Africa/Khartoum'],
  ['Tanzania', 'Dodoma', 'Africa/Dar_es_Salaam'],
  ['Togo', 'Lomé', 'Africa/Lome'],
  ['Tunisia', 'Tunis', 'Africa/Tunis'],
  ['Uganda', 'Kampala', 'Africa/Kampala'],
  ['Western Sahara', 'Laayoune', 'Africa/El_Aaiun'],
  ['Zambia', 'Lusaka', 'Africa/Lusaka'],
  ['Zimbabwe', 'Harare', 'Africa/Harare'],

  // --- Asia ---
  ['Afghanistan', 'Kabul', 'Asia/Kabul'],
  ['Armenia', 'Yerevan', 'Asia/Yerevan'],
  ['Azerbaijan', 'Baku', 'Asia/Baku'],
  ['Bahrain', 'Manama', 'Asia/Bahrain'],
  ['Bangladesh', 'Dhaka', 'Asia/Dhaka'],
  ['Bhutan', 'Thimphu', 'Asia/Thimphu'],
  ['Brunei', 'Bandar Seri Begawan', 'Asia/Brunei'],
  ['Cambodia', 'Phnom Penh', 'Asia/Phnom_Penh'],
  ['China', 'Beijing', 'Asia/Shanghai'],
  ['East Timor', 'Dili', 'Asia/Dili', ['timor leste', 'timor-leste']],
  ['India', 'New Delhi', 'Asia/Kolkata'],
  ['Indonesia', 'Jakarta', 'Asia/Jakarta'],
  ['Iran', 'Tehran', 'Asia/Tehran'],
  ['Iraq', 'Baghdad', 'Asia/Baghdad'],
  ['Israel', 'Jerusalem', 'Asia/Jerusalem'],
  ['Japan', 'Tokyo', 'Asia/Tokyo'],
  ['Jordan', 'Amman', 'Asia/Amman'],
  ['Kazakhstan', 'Astana', 'Asia/Almaty'],
  ['Kuwait', 'Kuwait City', 'Asia/Kuwait'],
  ['Kyrgyzstan', 'Bishkek', 'Asia/Bishkek'],
  ['Laos', 'Vientiane', 'Asia/Vientiane'],
  ['Lebanon', 'Beirut', 'Asia/Beirut'],
  ['Macau', 'Macau', 'Asia/Macau', ['macao']],
  ['Malaysia', 'Kuala Lumpur', 'Asia/Kuala_Lumpur'],
  ['Maldives', 'Malé', 'Indian/Maldives'],
  ['Mongolia', 'Ulaanbaatar', 'Asia/Ulaanbaatar'],
  ['Myanmar', 'Naypyidaw', 'Asia/Yangon', ['burma']],
  ['Nepal', 'Kathmandu', 'Asia/Kathmandu'],
  ['North Korea', 'Pyongyang', 'Asia/Pyongyang'],
  ['Northern Cyprus', 'Nicosia', 'Asia/Famagusta'],
  ['Oman', 'Muscat', 'Asia/Muscat'],
  ['Pakistan', 'Islamabad', 'Asia/Karachi'],
  ['Palestine', 'Ramallah', 'Asia/Hebron'],
  ['Philippines', 'Manila', 'Asia/Manila', ['the philippines']],
  ['Qatar', 'Doha', 'Asia/Qatar'],
  ['Saudi Arabia', 'Riyadh', 'Asia/Riyadh'],
  ['South Korea', 'Seoul', 'Asia/Seoul', ['korea']],
  ['Sri Lanka', 'Colombo', 'Asia/Colombo'],
  ['Syria', 'Damascus', 'Asia/Damascus'],
  ['Taiwan', 'Taipei', 'Asia/Taipei'],
  ['Tajikistan', 'Dushanbe', 'Asia/Dushanbe'],
  ['Thailand', 'Bangkok', 'Asia/Bangkok'],
  ['Turkmenistan', 'Ashgabat', 'Asia/Ashgabat'],
  ['United Arab Emirates', 'Abu Dhabi', 'Asia/Dubai', ['uae']],
  ['Uzbekistan', 'Tashkent', 'Asia/Tashkent'],
  ['Vietnam', 'Hanoi', 'Asia/Ho_Chi_Minh'],
  ['Yemen', 'Sana’a', 'Asia/Aden'],

  // --- Oceania ---
  ['American Samoa', 'Pago Pago', 'Pacific/Pago_Pago'],
  ['Australia', 'Canberra', 'Australia/Sydney'],
  ['Cook Islands', 'Avarua', 'Pacific/Rarotonga'],
  ['Fiji', 'Suva', 'Pacific/Fiji'],
  ['French Polynesia', 'Papeete', 'Pacific/Tahiti'],
  ['Guam', 'Agana', 'Pacific/Guam'],
  ['Kiribati', 'Tarawa', 'Pacific/Tarawa'],
  ['Marshall Islands', 'Majuro', 'Pacific/Majuro'],
  ['Micronesia', 'Palikir', 'Pacific/Pohnpei', ['federated states of micronesia']],
  ['Nauru', 'Yaren', 'Pacific/Nauru'],
  ['New Caledonia', 'Nouméa', 'Pacific/Noumea'],
  ['New Zealand', 'Wellington', 'Pacific/Auckland', ['nz']],
  ['Northern Mariana Islands', 'Capitol Hill', 'Pacific/Saipan'],
  ['Palau', 'Melekeok', 'Pacific/Palau'],
  ['Papua New Guinea', 'Port Moresby', 'Pacific/Port_Moresby'],
  ['Samoa', 'Apia', 'Pacific/Apia'],
  ['Solomon Islands', 'Honiara', 'Pacific/Guadalcanal'],
  ['Tonga', 'Nukuʻalofa', 'Pacific/Tongatapu'],
  ['Tuvalu', 'Funafuti', 'Pacific/Funafuti'],
  ['Vanuatu', 'Port Vila', 'Pacific/Efate'],
]

/** Keyed by name. China and Ukraine are absent: officially each keeps one time. */
const ZONES: Record<string, readonly string[]> = {
  'Australia': ['Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Eucla', 'Australia/Lord_Howe'],
  'Brazil': ['America/Sao_Paulo', 'America/Noronha', 'America/Manaus', 'America/Rio_Branco'],
  'Canada': ['America/Toronto', 'America/St_Johns', 'America/Halifax', 'America/Winnipeg', 'America/Regina', 'America/Edmonton', 'America/Vancouver', 'America/Whitehorse', 'America/Atikokan', 'America/Blanc-Sablon', 'America/Rankin_Inlet', 'America/Cambridge_Bay'],
  'Chile': ['America/Santiago', 'America/Punta_Arenas', 'Pacific/Easter'],
  'DR Congo': ['Africa/Kinshasa', 'Africa/Lubumbashi'],
  'Ecuador': ['America/Guayaquil', 'Pacific/Galapagos'],
  'French Polynesia': ['Pacific/Tahiti', 'Pacific/Marquesas', 'Pacific/Gambier'],
  'Greenland': ['America/Nuuk', 'America/Danmarkshavn', 'America/Thule'],
  'Indonesia': ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'],
  'Kiribati': ['Pacific/Tarawa', 'Pacific/Kanton', 'Pacific/Kiritimati'],
  'Mexico': ['America/Mexico_City', 'America/Cancun', 'America/Hermosillo', 'America/Mazatlan', 'America/Matamoros', 'America/Ciudad_Juarez', 'America/Tijuana'],
  'Micronesia': ['Pacific/Pohnpei', 'Pacific/Chuuk'],
  'Mongolia': ['Asia/Ulaanbaatar', 'Asia/Hovd'],
  'New Zealand': ['Pacific/Auckland', 'Pacific/Chatham'],
  'Papua New Guinea': ['Pacific/Port_Moresby', 'Pacific/Bougainville'],
  'Portugal': ['Europe/Lisbon', 'Atlantic/Azores'],
  'Russia': ['Europe/Moscow', 'Europe/Kaliningrad', 'Europe/Samara', 'Asia/Yekaterinburg', 'Asia/Omsk', 'Asia/Krasnoyarsk', 'Asia/Irkutsk', 'Asia/Yakutsk', 'Asia/Vladivostok', 'Asia/Magadan', 'Asia/Kamchatka'],
  'Spain': ['Europe/Madrid', 'Atlantic/Canary'],
  'United States': ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'America/Adak', 'Pacific/Honolulu'],
}

const byName = new Map<string, Country>()
for (const [name, capital, iana, aliases = []] of ROWS) {
  const country: Country = { name, capital, iana, zones: ZONES[name] }
  for (const key of [name, ...aliases]) byName.set(normalize(key), country)
}

export function lookupCountry(input: string): Country | null {
  return byName.get(normalize(input)) ?? null
}

/** Every spelling the parser has to keep in one piece: `Trinidad and Tobago`. */
export const COUNTRY_PHRASES: readonly string[] = ROWS.flatMap(([name, , , aliases = []]) => [name, ...aliases])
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
  return new Set(country.zones?.map((zone) => at.setZone(zone).offset)).size > 1
}
