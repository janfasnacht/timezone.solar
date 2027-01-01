# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- 65,000 smaller places, down to 500 people: `Giverny`, `Big Sur`, `Lake Louise`. One
  that shares its name with a larger place or an English word, or is a slip away from
  a big city, needs its state or country: `Quarter, Scotland`
- More ways to name a day: `day after tomorrow`, `in 3 days`, `friday next week`,
  `coming friday`, `sun 3pm`, `14th of march`, `14. march`, `14-03-2027`, and `14.3.`
  or `14.03 3pm`
- `in two weeks`, `in 2 months`, `in 2 hours 30 minutes`, `in 2 days and 3 hours` and `3 hours ago`

### Changed

- `6pm in Tokyo` is 6pm in Tokyo, shown in your time. It used to be your 6pm.
  `6pm my time in Tokyo`, `6pm to Tokyo` and `what time is it in Tokyo at 6pm` still
  start from yours
- `friday`, asked on a Friday, is today unless the time has passed, and `this monday`
  is never a day that is over
- "Usage" in the settings is now "About", and the page has new examples

### Fixed

- `next week`, `this weekend`, `monday to friday`, `3-4pm` and `9-5` are answered for
  their start, and the card says so. They used to be dropped, or misread: `3 - 4pm`
  meant 3am
- No other day or number is dropped unsaid either. The card tells what it left out of
  `tomorrow 14 march`, that `31 april` is shown as the 30th, and that 14 March is no
  Friday. A search with nothing else to go on, such as `25:00`, is an error
- After a reload, the search bar keeps the day of a search without a time:
  `in two weeks Oslo to Delhi`
- On the day the clocks go forward, `2:30am tomorrow` stays 2:30
- `29 february` waits for the next leap year, `tomorrow evening 8` is 8pm, and
  `15:30 march 14` is the 14th, not the 30th
- On phones, the cursor no longer lands on the search bar's arrow. A search too long
  for the bar fades out instead of being cut through a letter
- A long place name on the card breaks after a comma and keeps its menu arrow, clear
  of the time
- Tapping "Your city" on an iPhone no longer zooms the page
- Every example on the About page gets an answer. `in 2 hours` named no place
- Cards on the map no longer cover each other. A place that leaves the screen closes
  its open card and keeps only the marker at the edge, and two markers on one edge
  stand in the order their places lie on the map
- A country behind a city can go by any of its names: `Brno, Czechia`, `Amsterdam,
  The Netherlands`, `Kinshasa, Democratic Republic of the Congo`. So can a province
  with a long name, such as `Lamanon, Provence-Alpes-Côte d'Azur`
- Everyday questions get an answer: `what's the time in London`, `how late is it in
  Tokyo`, `London local time`, `it's 3pm in London, what time is it in Tokyo`.
  `what's` and `late` were taken for places. `give me the time in Paris`,
  `what timezone is Los Angeles in` and `eastern standard time` work too
- `London-Tokyo` and `London/Tokyo` are two places
- Spoken times are read: `half past 3`, `quarter to 4`, `2 hours from now`, and `8 in
  the evening`, which used to mean 8 in the morning
- Cities carry their accents: Bogotá, Málaga and Gdańsk, as São Paulo already did.
  Typing them without still works
- Under "Your city" in the settings, `port` offers Port Harcourt and Porto Alegre
  before villages, namesakes show their state, and a misspelled `zrich` finds Zürich
- The map names Memphis, not its suburb New South Memphis
- About 2,300 places are found under their own name, such as `Can Tho`, `Caxias do Sul`
  and `Sector 3` in Bucharest. A word like `can`, `do` or `the` was dropped, or the
  number taken for an hour, before anyone looked the name up. `Buôn Ma Thuột` lost
  its last word to Thursday
- `Belfast ME`, `Warsaw IN` and `Newcastle OK` are the towns in Maine, Indiana and
  Oklahoma, and `Salem IL` is no longer Jerusalem
- `Monroe, North Carolina` and `Camden, South Carolina` are found. The last word
  alone was taken for the state
- `tokyo when it is 3pm in zurich` gives the 3pm to Zurich

## [1.8.0] - 2026-12-30

### Added

- 172,000 cities, towns and villages, up from 7,300, under their local and
  translated names too: `München`, `Londres`, `Zermatt`. Small places load only
  when a search names one, so the first visit downloads about as much as before
- When a name could well mean several cities, or a country keeps several times,
  the card offers the others. A much smaller namesake is found by its state or
  country: `paris texas`
- A link names the place, not only its timezone. `Portland, Maine` used to reopen
  as New York
- The time between the hour buttons can be typed over: `17:30`, `5pm`, `noon`

### Changed

- A country answers with the time in its capital, under its own name: `Japan`
  reads Japan, not Tokyo
- Timezones come from a map of timezone boundaries and the IANA time zone
  database instead of lists kept by hand, which corrects dozens of cities, among
  them Lhasa and Ciudad Juárez
- Places are written one way everywhere, with the country last. A city that shares
  its name adds its state or province: "Portland, Oregon, USA"
- The map moves instead of jumping: zooming glides, cards fade, and a new search
  draws its arc from the first place to the second. With reduced motion set,
  nothing moves
- Dots, names and cards on the map follow one size rule, and a name stands clear
  of its own dot
- Clicking a city on the map changes only the second place, and keeps the first
  place and the time
- On the map, the card of the first or second place grows into the detailed one
  when pointed at, instead of being covered by it
- When the time changes, the digits that changed roll in
- On a touch screen every control can be hit within 44 px

### Removed

- The redirect from `/map`; the map opens at `/?view=map`
- The preview image's `src` and `fmt` options, which nothing used

### Fixed

- About 150 countries, `Ukraine` and `United Kingdom` among them, found nothing,
  and `Romania` answered with a city in Brazil
- Two places side by side were read as one name. `London NYC` and `est pst` now
  convert from the first to the second
- A US state after a city means that state, not its timezone: `athens michigan`
  no longer answers with Athens, Georgia
- A name is found however it is written: `Rostov on Don`, `Ft Myers`, `Tromso`
- More misspelled cities are understood, and the card says when it guessed. "Did
  you mean Chicago?" can be clicked and corrects only that name
- Swapping showed both times in the browser's own timezone, and lost the date and
  the names as typed
- Changing the time or choosing another place could switch or lose the other one,
  and stepping through the hours filled the recent searches
- The day was wrong in several places: across New Year, on the card and in copied
  text past midnight, in the notice about a clock change, and in the preview image
  of a link with a date
- On a page left open, the date, the offset and the time buttons stayed behind
  while the clocks moved on
- "1 hour later" got stuck when the clocks go back, and `in 5 hours` read "in 4
  hours"
- A click on the map answers for the very city clicked, also with its card open,
  not for a namesake
- 130 large cities were missing from the map because another city has the same
  name, such as Tripoli in Libya
- On a phone the map showed a city's card over the wrong part of the world while
  the city was off screen. It now opens on both places, and a marker at the edge
  leads to one out of view
- A city's card on the map could stay open after zooming
- Menu highlights cut into the text at their edges

## [1.7.0] - 2026-09-06

### Added

- A city can be written with its state or country: `portland maine`,
  `Delhi India`, `Athens Georgia`, `Toledo Spain`, `vancouver wa`,
  `newcastle nsw`. Where the qualifier rules every candidate out, the search
  says so rather than answering with another city

### Fixed

- `portland maine` answered Portland, Oregon, and `springfield illinois`
  answered New York
- Antarctic research stations no longer resolve to a timezone of nothing

### Changed

- Parser accuracy is checked on every push and pull request, against a committed
  baseline that fails the build when a number drops

## [1.6.0] - 2026-09-04

### Added

- `utc-2`, `UTC+5:30` and `gmt+3` resolve to the zone itself. On the map the
  timezone layer comes on and that band lights up with its time
- Coastlines and borders sharpen when you zoom in. The map opens on the coarse
  outline as before and fetches the finer one in the background

### Changed

- Zooming and panning the map holds a frame. With every layer switched on, a
  five-tick wheel zoom blocked the main thread for 8.2s; it is now under 0.2s
- Switching cities or airports to All no longer stalls, and the All scale stops
  at twenty thousand places in view

### Fixed

- Words that ask rather than name a place no longer come back as a failed
  search for a city: `whats the time`, `timezone converter`, `help`, `hello`.
  `Eastern Time` keeps its second word, and filler between two cities no longer
  glues them into one
- A misspelling still finds its city, but a coincidence no longer answers as
  one: `Meroe` returned Kemerovo's time, `Iceland` returned Auckland's
- Cities are found under their own name as well as their transliteration —
  Bensonville answered with New York, Bodø with Dushanbe. Twenty-five more
  places resolve, `Panama` among them
- The README claimed 86,000+ cities; the package ships 7,329. The page's own
  description and share previews still said 86K, and now quote no figure at all

## [1.5.0] - 2026-09-03

### Added

- Zoom and pan the map with a mouse: wheel and trackpad pinch anchored on the
  pointer, drag to pan, double-click to zoom in, and a zoom control that reads
  the current level
- City and airport names on the map, thinned by zoom and by how crowded the view
  is, and spread across regions rather than clustered where the population is

### Changed

- The source, target and hover cards on the map are one card in two sizes,
  sized to their content and hanging from the dot rather than moving when they
  resize. The country sits with the place name — "Rio de Janeiro, Brazil"
- Share is a button beside the view switcher rather than a third view. Old
  `?view=share` links open the conversion on the card. It copies the whole
  conversion — "3:00 PM New York → 8:00 PM London" — rather than the target
  time alone
- City vibe words describe character rather than weather. `tropical`, `sunny`
  and `humid` are gone, and every city carries at least one word used nowhere
  else — 207 edits across 325 cities
- Cities, airports and labels each get their own None / Few / Auto / All scale in
  the layers menu. Airports no longer ride along with the city density, and each
  scale responds to zoom: the resting view names only well-known places, and at
  full zoom Auto shows everything in view
- Every mark on the map holds one size on screen as you zoom — dots, the arc and
  its offset, coastlines, borders, and the timezone tooltip
- Hovering the source or target no longer enlarges its dot; the card it opens
  already says which one it is
- Tooltips only name controls that are not already named. The view switcher, the
  zoom stepper and the zoom read-out at rest have lost theirs
- The settings and map layers menus now share one set of controls: the same rows,
  the same segmented choices and the same switches, sized and worded alike. The
  home-city field is a shade lighter and no longer reads as a hole in the panel

### Fixed

- A card on the map could not be reached with the mouse: leaving the dot closed
  it before the cursor had crossed the gap
- Nudging the time backwards past the current moment wrote a bare time, which
  was then read as tomorrow
- `Asia/Kostanay` is not a zone; `Asia/Qostanay` is. Kostanay's card read
  "Invalid DateTime" and "-NaNh from New York"
- Escape closed a popover and cleared the query with it. A menu that closes on
  Escape now spends the key press
- Hover states in dark mode did nothing: the muted color was identical to the
  surface it sat on, so the city suggestions, the view switcher and the recent
  searches all highlighted invisibly
- Hover cards were positioned against the wrong viewBox, so they drifted further
  from their dot the more you zoomed and flickered on far-northern cities. They
  now track their dot while you pan and zoom, and flip below it early enough to
  stay clear of the search bar
- The map could not be panned on touch, and did not fill the screen
- Tooltips no longer appear on touch devices, where they had no way to dismiss
- The search box sat too high on the landing screen on phones

## [1.4.0] - 2026-09-01

### Added

- Absolute dates in queries — `14 march`, `march 14`, ISO, and `14/03` read in
  the browser's own date-part order
- Share as a third view alongside Card and Map, with calendar export
- Landing examples now teach the query language: nine shapes including dates,
  relative times, abbreviations and bare `A to B`, drawn mostly from a curated
  list of recognizable cities and airports

### Changed

- Chrome rebuilt on one vocabulary: a single popover surface, a single tooltip,
  and one view switcher at the bottom center on every screen size
- Settings moved from the desktop sidebar into a quiet top-right cluster that
  states where you are and what time it is there
- Landing is its own screen rather than the card view rendered empty
- The time control edits the query rather than holding separate state, so the
  search bar and URL always describe what is shown
- About rebuilt to a single screen and linked as Usage

### Fixed

- `5 pm` (with a space) parsed as 5 AM
- Cities whose names carry diacritics lost their map pin, label and arc — the
  resolver answers `Zürich` where the curated entity is `Zurich`
- Asking about the city you are already in blanked the map entirely
- The compact logo reserved invisible width in the header row

### Removed

- Desktop sidebar, mobile tab bar, and the flippable result card

## [1.3.0] - 2026-03-10

### Added

- Interactive world map with timezone overlays, city dots, and layers panel
- Sidebar navigation with settings (theme, time format, home city)
- Mobile-responsive layout with bottom tab bar and touch gestures
- Map pan/zoom on mobile with density controls
- Canonical URLs for shareable timezone conversions
- SEO foundations with dynamic page titles
### Changed

- Replaced settings dog-ear with sidebar + /about route
- Redesigned card back with compact conversion summary

### Fixed

- Mobile touch targets and spacing
- Share URL canonicalization for "now" queries

## [1.2.0] - 2026-02-15

_Never tagged; recorded here for continuity._

### Added

- v2 parser with confidence scoring, noise tolerance, and day-of-week resolution
- Sharing features — OG images, download, copy, mobile share
- Flippable result card with city icons and vibes
- Live-as-you-type conversion with debounce
- Orange dot favicon

### Changed

- Replaced modals with page-level dog-ear flip pattern
- Removed v1 parser, flattened v2 to top-level

## [1.1.0] - 2026-02-12

### Added

- CityEntity data model with 81 curated city entries for enhanced display
- Project infrastructure: LICENSE, README, CONTRIBUTING, conventional commits
- Git conventions and branching strategy documented in CLAUDE.md

### Changed

- Renamed repo from `timezone` to `timezone.solar`
- Moved internal dev notes to gitignored `dev/` directory
- Updated package.json with proper metadata (author, license, repository)

## [1.0.0] - 2026-02-12

### Added

- Natural language timezone conversion with 13 query patterns
- 5-layer location resolver (aliases, US states, TZ abbreviations, city DB, fuzzy search)
- DST-aware time conversion with temporal anchoring
- Live clock display (minute-aligned updates)
- Dark/light theme with system preference detection
- Keyboard shortcuts (Cmd+/, Escape, arrow history)
- URL state sync for sharing and browser navigation
- Recent query history
- City disambiguation for ambiguous names (Portland OR/ME)
- Relative time expressions ("in 2 hours", "in 30 minutes")
- Date modifiers (tomorrow, yesterday)
