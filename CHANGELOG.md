# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A link names the place, not only its timezone. `Portland, Maine` used to reopen
  as New York; now a shared or reloaded link shows the same places, on the card,
  in the search box and in the preview
- When a name could well mean several cities, or a country keeps several times,
  the card offers the others. Choosing one changes that name in the search and
  keeps the rest as typed. A city less than a tenth the size of the largest is
  not offered, but its name with the state or country finds it: `paris texas`

- 172,000 cities, towns and villages from GeoNames, up from 7,300, under their
  local and translated names too: `München`, `Londres`, `Zermatt`. Small places
  load only when a search names one, so the first visit downloads about as much
  as before
- A country's menu offers a place for every time it keeps, such as Lord Howe
  Island and Fernando de Noronha
- The time between the hour buttons can be typed over: `17:30`, `5pm`, `noon`. It
  keeps the day and both places

### Changed

- Third-party data is pinned to a commit or an exact version, with its license
  and attribution recorded in `vendor/manifest.json`. CI fails if a vendored
  file changes without the record changing, or if a generated artifact no
  longer regenerates from the input it names, and a weekly job reports when a
  pin has fallen behind upstream
- A country answers with the time in its capital, under its own name: `Japan`
  reads Japan, not Tokyo. Where the country keeps several times the card names
  the capital: "Brasília, Brazil"
- The times a country keeps come from the IANA time zone database instead of a
  list kept by hand. China now also offers Urumqi's time, and Ukraine that of Crimea
- Every city and airport takes its timezone from a map of timezone boundaries,
  which corrects dozens of cities, among them Lhasa and Ciudad Juárez. CI
  fails on a new disagreement, and a weekly job reports which places a new
  timezone release would change
- Places are written one way everywhere, with the country always last. A city
  that shares its name adds its state or province: "Portland, Oregon, USA".
  Airports follow suit, and each country has one spelling

- On a touch screen every control can be hit within 44 px, up from 28 for the time
  buttons and 24 for the choices in the menus. With a mouse nothing changes
- The map draws everything by one size rule. Dots, the arc and its offset used to
  grow with the window while city names and cards stayed small. A name now stands
  clear of its own dot, moves to another side where it would touch something, and
  its dot is drawn stronger
- The map moves instead of jumping. The zoom buttons, a double-click and the reset
  glide, cards and the timezone layer fade, and a new search draws its arc from
  the first place to the second: longer for a longer way, in one stroke across the
  date line, with the offset and the second card arriving as the line gets there.
  With reduced motion set, nothing moves
- Clicking a city on the map changes only the second place of the search. It used to
  replace the whole search, and with it the first place and the time
- On the map, the card of the first and second place grows into the detailed one when
  pointed at, instead of being covered by it. With a card open, the next one follows
  sooner
- When the time changes, the digits that changed roll in: from below for later, from
  above for earlier

### Removed

- The redirect from `/map`; the map opens at `/?view=map`
- The preview image's `src` and `fmt` options, which nothing used

### Fixed

- About 2,300 places are found under their own name, such as `Can Tho`, `Caxias do Sul`
  and `Sector 3` in Bucharest. A word like `can`, `do` or `the` was dropped, or the
  number taken for an hour, before anyone looked the name up
- `Belfast ME`, `Warsaw IN` and `Newcastle OK` are the towns in Maine, Indiana and
  Oklahoma, and `Salem IL` is no longer Jerusalem
- `tokyo when it is 3pm in zurich` gives the 3pm to Zurich
- On December 31 a place where it is already January 1 reads "tomorrow", not
  "+2 days", and the other way round "yesterday"
- Clicking a dot on the map works with its card open. The card lay over the dot
  and swallowed the click
- A click answers for the very city clicked. It used to search for the name, which
  could lead to a namesake elsewhere or to nothing
- Every city of 100,000 people can appear on the map. 130 were missing because
  another city has the same name, such as Tripoli in Libya and Suzhou in Jiangsu
- Two places side by side were read as one name and found nothing. `London NYC`,
  `3pm berlin new york` and `est pst` now convert from the first to the second
- `Romania` answered with a city in Brazil, `Algeria` with one in Spain and
  `Yemen` with one in China. About 150 more countries, `Ukraine`, `Iceland` and
  `United Kingdom` among them, found nothing
- A US state after a city means that state, not its timezone: `athens michigan`
  no longer answers with Athens, Georgia
- A name is found however it is written: `Rostov on Don` or `Rostov-on-Don`,
  `Ft Myers`, `St Moritz`, `Tromso`
- The map put `portland maine` in Oregon. It now picks the place in the zone the
  card shows
- More misspelled cities are understood: `Sydeny`, `Mumabi`, `Mosocw`. When the app
  picks the closest name to what was typed, the card now says so
- A misspelled name beside another place is understood too: `London Zrich`
- "Did you mean Chicago?" can be clicked, and corrects only that name in the
  search. It is right about twice as often, and works beside a state or country:
  `cambridge massachusets`. The "View supported formats" link, which only
  emptied the search, is gone
- Menu highlights cut into the text at their edges. Keyboard focus shows one ring
  in the site's own color, and a recent search opens from anywhere on its row
- Changing the time could switch the place or lose it, when the app could not read
  back the name it had written. The places now stay, and stepping through the
  hours no longer fills the recent searches
- Choosing a place from the card's menu could change the other place as well, and
  did nothing for the home city when the search left it out
- On a page left open, the date, the offset and the time buttons stayed at the
  moment of the search while the clocks moved on. All of it now keeps up
- "1 hour later" got stuck when the clocks go back, at the hour that comes twice
- `in 5 hours` read "in 4 hours" on the card
- The notice about a coming clock change could name the day after it
- Swapping keeps the names as typed: `nyc to london` becomes `london to nyc`
- On a phone the map showed a city's card over the wrong part of the world while
  the city was off screen: Beijing over the Black Sea. The map now opens on the
  two places, and one still out of view gets a marker at the edge that points to
  it and, when tapped, goes there. Cards no longer cover each other or city names
- A city's card on the map could stay open after zooming, wherever the pointer went
- The About page credited city icons the site no longer ships
- Swapping showed both times in the browser's own timezone. From Zurich, the
  swap of `3pm nyc to tokyo` read 21:00 on both sides
- The date on the card and the weekday in copied text were the browser's, a day
  off when the other place had already passed midnight
- A swapped conversion keeps its date, in the search box and in the link, and
  names the day it is in the new starting place
- The preview image of a link with a calendar date ignored the date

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
