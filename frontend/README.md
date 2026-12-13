# Luma frontend

Luma is a photography-sharing demo built with React, strict TypeScript, Vite, and Tailwind CSS 4. The gallery starts with eight sample photographs across seven categories.

## Run locally

From the repository root in PowerShell, using Node.js 22.14 and npm 10.9:

```powershell
Set-Location .\frontend
npm.cmd ci
$env:VITE_LUMA_MODE = 'demo'
npm.cmd run dev
```

Open `http://localhost:5173`. Choose **Open local demo**, then **Enter local demo** to like, publish, and delete photographs. The local demo never opens Microsoft sign-in.

Vite development requires explicit demo opt-in. Both omitted mode and explicit `production` select production. Invalid or missing configuration shows an unavailable page. A configured production build uses the real API and requires a delegated Microsoft access token for protected actions. It cannot enable the demo. [.env.example](.env.example) lists public settings only.

| Route | Page |
| --- | --- |
| `/` | Landing page and featured collection |
| `/explore` | Searchable, filterable, sortable gallery |
| `/photos/:photoId` | Photograph, credits, and likes |
| `/upload` | Local upload form with preview and processing progress |
| `/profile` | Local profile, uploads, totals, and confirmed deletion |
| `/liked` | The local profile’s liked photographs |
| Other paths | Branded page with a link to Explore |

## Local demo

- Guests can browse the gallery. The demo sign-in opens a single browser-local profile and does not contact Microsoft.
- IndexedDB stores the demo session, display images, thumbnails, and likes for the current browser origin. Sign-out leaves local photographs and likes on that origin. Open **Profile → Clear local photos and likes** and confirm to remove uploads and activity, including any legacy originals. Clearing browser site data also removes the local profile session.
- Likes begin at zero and reflect actual interactions in this browser. Uploaded photos and liked photos appear in the local profile. Sample publication dates are illustrative gallery dates.
- The upload flow checks JPEG, PNG, and WebP signatures, header dimensions, and decodability. Limits are **5 MiB** (inclusive), **8,192 pixels per edge**, **24 million decoded pixels**, and **20 local photographs**. Byte and pixel ceilings bound compressed input and decoded memory. One bounded decode prepares a still display derivative up to 2,048 pixels and a thumbnail up to 900 pixels per edge, each capped at 5 MiB. Both are re-encoded from pixels to omit original file metadata. New uploads do not store originals. Older uploads display their existing re-encoded thumbnails, while old originals remain in local storage until deleted or cleared. Production requires equivalent or stronger server-side validation, private originals, and sanitized gallery images.
- Cloud requests, production thumbnail processing, and GA4 transmission are inactive.

## Architecture and integration points

| Module | Role |
| --- | --- |
| `src/pages` and `src/layouts` | Route views, site navigation, gallery state, and account entry |
| `src/components` and `src/hooks` | Cards, gallery layouts, dialogs, upload controls, and image URL lifecycles |
| `src/types` and `src/data` | Shared photo and user models, category labels, and bundled sample data |
| `src/services/contracts.ts` and `src/services/index.ts` | Typed photo, user, likes, authentication, and upload authorization interfaces, with one entry point for adapters |
| `src/services/demo` and `src/auth` | IndexedDB demo, local session, idempotent likes, and upload and deletion checks |
| `src/analytics` | Typed event names and a no-op demo adapter |

The production adapters use tenant-specific MSAL authorization code flow with PKCE and renew delegated access tokens through MSAL. Azure Functions validates tokens and handles gallery, profile, likes, and upload authorization. The browser sends the original file directly to the configured regional S3 origin through a short-lived POST form and polls Azure Functions for processing status. Only sanitized derivatives appear in the gallery. Static Web Apps serves `/redirect.html` as a separate MSAL v5 bridge page and uses the SPA fallback for navigation. [API contract](../docs/openapi.json) · [Production rollout](../docs/entra-user-deployment.md)

## Checks

```powershell
npm.cmd run lint
npm.cmd run build
npm.cmd exec -- playwright install chromium
npm.cmd test
npm.cmd audit
```

Playwright starts the demo on port 4177, an unconfigured production build on port 4178, and a configured production-mode test server on port 4179. The production suite verifies PKCE request construction with mocked Microsoft responses, signed-out behavior, direct S3 transport, and token and file destination checks. To run with an existing Google Chrome installation and refresh the screenshot evidence:

```powershell
$env:LUMA_BROWSER_CHANNEL = 'chrome'
$env:LUMA_CAPTURE = '1'
npm.cmd test
Remove-Item Env:LUMA_CAPTURE, Env:LUMA_BROWSER_CHANNEL
```

Screenshots of Landing and Explore at 375, 768, and 1440 pixels, desktop Photo Detail, and mobile Upload are in [`docs/evidence/frontend`](../docs/evidence/frontend/). The responsive tests visit all seven pages at each width.

Additional dependencies are `@playwright/test` for browser tests and `@fontsource/instrument-serif` and `@fontsource-variable/dm-sans` for self-hosted fonts. Both fonts use the SIL Open Font License. The app serves the bundled fonts and photographs locally.

## Demo photo credits

The bundled JPEG copies were resized or optimized for Luma. The original file pages, credited photographer, and license are listed below and shown on each sample’s detail page.

| Local file | Photographer | Original photograph | License |
| --- | --- | --- | --- |
| `braies.jpg` | David Stewart | [Lago di Braies in the Dolomites](https://commons.wikimedia.org/wiki/File:Lago_di_Braies_in_the_Dolomites.jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| `namib.jpg` | Winfried Bruenken (Amrum) | [Sossusvlei sand dunes](https://commons.wikimedia.org/wiki/File:Sossusvlei_sand_dunes.jpg) | [CC BY-SA 2.5](https://creativecommons.org/licenses/by-sa/2.5/) |
| `kyoto.jpg` | Tomomarusan | [Yasakanoto Hokanji-temple Kyoto](https://commons.wikimedia.org/wiki/File:Yasakanoto_Hokanji-temple_Kyoto.jpg) | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) |
| `tomar.jpg` | Alvesgaspar | [Convento Cristo December 2008-2a](https://commons.wikimedia.org/wiki/File:Convento_Cristo_December_2008-2a.jpg) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| `fox.jpg` | Pexels | [Fox-g2ad692262 1920](https://commons.wikimedia.org/wiki/File:Fox-g2ad692262_1920.jpg) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `portrait.jpg` | Wendelin Jacober | [Black & White Portrait](https://commons.wikimedia.org/wiki/File:Black_%26_White_Portrait.jpg) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `skogafoss.jpg` | Nataliar77 | [Iceland Skógafoss](https://commons.wikimedia.org/wiki/File:Iceland_Sk%C3%B3gafoss.jpg) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `espresso.jpg` | Demion | [Espresso still life](https://commons.wikimedia.org/wiki/File:Espresso_still_life.jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) |

## Analytics

Production builds read the public `VITE_LUMA_GA_MEASUREMENT_ID`. Analytics are off in the demo, off without the ID, and off until the visitor accepts; Google's tag runs only in an isolated `/analytics.html` frame. See [analytics](../docs/analytics.md).
