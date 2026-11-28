# MMM-OpeningHours

[![GitHub License](https://img.shields.io/github/license/Menturan/MMM-OpeningHours.svg?style=flat-square)](LICENSE)
[![Say Thanks!](https://img.shields.io/badge/Say%20Thanks-!-1EAEDB.svg?style=flat-square)](https://saythanks.io/to/Menturan)

MagicMirror module that displays places' opening hours. The hours can come from three sources, which you can mix:

- [Google Places API (New)](https://developers.google.com/maps/documentation/places/web-service/op-overview). Needs an API key and billing.
- [OpenStreetMap](#openstreetmap-places). Free, no key.
- [Your own hours](#own-hours), written in the config. No network at all.

## Screenshots
![Screenshot](screenshot.png)

OpenStreetMap places and own hours in one list, without a Google API key:

<img src="screenshots/sources.png" alt="OpenStreetMap places and own hours" width="308">

```js
places: [
    { osm: "node/470495634" },
    { osm: "node/436371925", name: "NK" },
    { osm: "node/444777111" },
    { name: "Bakery", hours: "Mo-Fr 07:00-18:00; Sa 08:00-14:00" },
    { name: "Recycling centre", hours: "Tu,Th 16:00-19:00; Sa 09:00-13:00" },
    { name: "Gas station", hours: "24/7" }
],
styling: { textAlign: "left" }
```

The week view, `styling: { showWeek: true }`:

<img src="screenshots/week.png" alt="Week view" width="332">

## Step by step

1. [Install](#install) the module.
2. Decide where the hours come from. For Google places, [create an API key](#prerequisite-google-api-key) and
   [find the place IDs](#find-places-id). For OpenStreetMap places, [find the element IDs](#openstreetmap-places).
   For anything else, [write the hours yourself](#own-hours).
3. Add the module to `~/MagicMirror/config/config.js`, inside the `modules: [ ... ]` list. Start from the
   [example config](#example-config).
4. Restart MagicMirror.

If the module shows an error or "N/A", set `debug: true` and look at the MagicMirror log (`pm2 logs`, or the terminal
you started it from). The log names the place and the reason.

## Prerequisite: Google API key

Only needed for Google places. You need a Google Cloud API key with **Places API (New)** enabled.

Google has moved the old Places API into legacy status, and **new Google Cloud projects can no longer enable
"Places API" (Legacy)**. If you create a project today you must use Places API (New). This module uses it by default.

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create (or pick) a project.
2. Set up billing for the project. The Places API needs a billing account even if you stay within the free usage.
3. Enable **Places API (New)**: [APIs & Services → Library → "Places API (New)"](https://console.cloud.google.com/apis/library/places.googleapis.com).
   Do not confuse it with "Places API", which is the legacy one.
4. Create an API key under **APIs & Services → Credentials → Create credentials → API key**.
5. Restrict the key: under *API restrictions* pick **Places API (New)** only. The key is used server side
   by MagicMirror's node helper, so leave *Application restrictions* at *None* or use *IP addresses* if your
   mirror has a static public IP. Do not use *HTTP referrers*: the request does not come from a browser.
6. Put the key in `googleApiKey` in your MagicMirror config.

Google's own guide: [Use API keys](https://developers.google.com/maps/documentation/places/web-service/get-api-key).

### Billing

**Opening hours are a billed field. Contributors to this module are not responsible for any charges.**

The module asks for the fields `id`, `displayName`, `utcOffsetMinutes`, `currentOpeningHours` and `regularOpeningHours`.
The opening hours fields put each request in the **Place Details Enterprise** SKU. Each place costs
one request per `scheduleTime` (default once every 24 hours), and the module does not fetch again when the
browser reloads. With the default schedule, 5 places is about 150 requests a month.
Check [Places API usage and billing](https://developers.google.com/maps/documentation/places/web-service/usage-and-billing)
for current prices and free usage caps. Setting a [quota](https://console.cloud.google.com/apis/api/places.googleapis.com/quotas)
on the API is a cheap safety net.

If a fetch fails, the module keeps showing the last known hours and retries after 1, 5 and 30 minutes,
then every 30 minutes until it succeeds. Each retry is billed like a normal request. A failure that never
clears, such as an invalid API key, adds about 48 requests per place per day.

### Existing projects with Places API (Legacy)

If your Cloud project already has the legacy Places API enabled, you can keep using it with
`useLegacyApi: true`. Google has not announced a shutdown date, but it is a legacy product, so moving to
Places API (New) is recommended. If you use both, Google recommends a separate API key for each.

## Install

```bash
cd ~/MagicMirror/modules
git clone https://github.com/Menturan/MMM-OpeningHours.git
```

The module has no runtime dependencies, so there is no `npm install` step. It uses MagicMirror's built-in
`moment` and Node's built-in `fetch`. It requires Node.js 22 or later, which current MagicMirror also requires.

## Find places ID
Search for the place to get its ID. You really need to **search** for a place. Clicking on a place won't cut it.
Place IDs work the same in the legacy and the new API, so existing configs keep working.

[Place ID Finder](https://developers.google.com/maps/documentation/javascript/examples/places-placeid-finder)

## Configuration

| Key          | Value             | Required | Default           | Description                                                                                                                                                                                             |
|--------------|-------------------|----------|-------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| googleApiKey | _string_          | For Google places | N/A               | Your Google API key with Places API (New) enabled. [See above.](#prerequisite-google-api-key)                                                                                                                                                                           |
| places       | [See below.](#places-config)        | Yes      | N/A               | List of places. [See below.](#places-config)                                                                                                                                                            |
| scheduleTime | _milliseconds_    | No       | 86400000 (24h)    | Time between fetching place data.                                                                                                                                                                       |
| timeFormat   | _number_          | No       | config.timeFormat | 24h, 12h. If not specified, uses same as parent config.                                                                                                                                                 |
| language     | _ISO 639-1  code_ | No       | config.language   | Changes the translation. Time and date is still locale. Two letter country code. [ISO 639-1 code](https://en.wikipedia.org/wiki/List_of_ISO_639-1_codes). If not specified, uses same as parent config. |
| hideClosed   | _boolean_         | No       | false             | Hide places that are closed right now. Places that are always open or have no hours are still shown. |
| sortOpenFirst | _boolean_        | No       | false             | Show open places first, then closed ones, then places without hours. The order from `places` is kept within each group. |
| styling      | _object_          | No       | See next table.   | Configure table style.
| useLegacyApi | _boolean_         | No       | false             | Use Places API (Legacy) instead of Places API (New). Only for Cloud projects that already have the legacy API enabled. |
| debug        | _boolean_         | No       | false             | Debug output.                                                                                                                                                                                           |
| mockData     | _boolean_         | No       | false             | Fake API call. Shows the recorded responses in `mock_data/places_new/` (or `mock_data/` with `useLegacyApi`). Used for development.                                                                                                                                                                    |

### Places config
Places are provided as a list `[]`. Example - `["place_id_1", "place_id_2", "place_id_3"]`.

If you would like to use an alias for a place you put the place id and the alias in a list with the **place id first**. Example - `["place_id_1", ["place_id_2", "Place 2"], "place_id_3"]`.

#### OpenStreetMap places

Use `{ osm: "node/123456" }` to read the name and the `opening_hours` tag of an [OpenStreetMap](https://www.openstreetmap.org/)
element. No API key is needed. To find the ID, search for the place on openstreetmap.org, right-click it and pick
*Query features*, then open the element. The ID is the end of the page address, e.g.
`openstreetmap.org/node/123456` gives `node/123456`. Ways and relations work too (`way/...`, `relation/...`).

Add `name` to show your own name instead: `{ osm: "node/123456", name: "Bakery" }`.

The module understands the weekly part of the [opening_hours syntax](https://wiki.openstreetmap.org/wiki/Key:opening_hours),
such as `Mo-Fr 09:00-12:00,13:00-17:00; Sa 10:00-14:00; Su off` and `24/7`. Public and school holiday rules (`PH`, `SH`)
are ignored, so the normal hours are shown on holidays. A place whose hours use anything else (months, dates,
week numbers, sunrise/sunset) is shown as "N/A", and the log says which value was not understood.

OpenStreetMap has no time zone data, so these places use the mirror's time zone unless you set `utcOffsetMinutes`.
Hours are read once per `scheduleTime`. Please keep the default of once a day: the OpenStreetMap API is a free, shared service.

#### Own hours

Write the hours in the config for places that are not on Google or OpenStreetMap, or to avoid the API altogether.
`hours` uses the same opening_hours syntax as above:

```js
places: [
    { name: "Bakery", hours: "Mo-Fr 07:00-18:00; Sa 08:00-14:00" },
    { name: "Recycling centre", hours: "Tu,Th 16:00-19:00; Sa 09:00-13:00" },
    { name: "Gas station", hours: "24/7" }
]
```

You can also give Google-style periods (`day` 0 is Sunday, `time` is `HHmm`):

```js
{ name: "Bakery", opening_hours: { periods: [
    { open: { day: 1, time: "0700" }, close: { day: 1, time: "1800" } }
] } }
```

Set `utcOffsetMinutes` (e.g. `60`) on a place in another time zone to show its hours in its own time.

#### Styling

| Key           | Value     | Required | Default | Description                                                           |
|---------------|-----------|----------|---------|-----------------------------------------------------------------------|
| showTimeUntil | _boolean_ | No       | false   | Show time until close/open instead of time when closed/open.          |
| textAlign     | _string_  | No       | center  | Table text alignment. Possible values: left, right, center.           |
| size          | _string_  | No       | small   | Size of table. Possible values: xsmall, small, medium. large, xlarge. |
| showTodaysHours | _boolean_ | No    | false   | Add a row with all of today's hours, e.g. "Today: 09:00–12:00, 13:00–18:00". |
| showWeek      | _boolean_ | No       | false   | List the hours for today and the next six days, one row per day. It adds seven rows per place, so it suits an instance with a few places. |
| closingSoonMinutes | _number_ | No   | 30      | Show "Open" in orange this many minutes before closing. `0` turns it off. |

Colors and spacing come from `MMM-OpeningHours.css`. Override the classes `MMM-OpeningHours-open`,
`MMM-OpeningHours-closed` and `MMM-OpeningHours-closing-soon` in MagicMirror's `css/custom.css` to change them.

When the next opening is not today, the module names the day: "Opens tomorrow 09:00" or "Opens Fri 09:00".
Places in another time zone show their own local times. The module gets each place's UTC offset from Google.


## Example config

```js
{
    module: "MMM-OpeningHours",
    position: "bottom_right",
    header: "Opening hours",
    config: {
        googleApiKey: "XXXXXXXXXXXXXX",
        places: [
            "xxxxxxxx",                                    // Google place ID
            ["yyyyyyyy", "Alias y"],                       // Google place ID with your own name
            { osm: "node/123456" },                        // OpenStreetMap
            { name: "Bakery", hours: "Mo-Fr 07:00-18:00" } // your own hours
        ],
        styling: {
          size: 'small'
        }
    }
}
```
## Development

```bash
npm install
npm run lint
npm test
```

You can use several instances of the module at once, for example with different places in different positions.

The tests never call Google. They use recorded responses in `mock_data/` (Places API (Legacy)) and
`mock_data/places_new/` (Places API (New)). Add a file there to cover a new case; with `mockData: true` the
module shows every file in the folder on the mirror.

If you find a bug or have a feature request, open an issue or, even better, a pull request.
