# Fonts

Self-hosted so the build needs no network. `next/font/google` fetches font CSS
from Google at build time, and that fetch failing is what broke the first
Vercel deploy — it works locally only because the result is cached.

Both are variable fonts covering every weight the site uses, latin subset only,
which is all the content needs.

| File | Family | Axes |
| --- | --- | --- |
| `cinzel-latin-var.woff2` | Cinzel | weight 400–700 |
| `eb-garamond-latin-var.woff2` | EB Garamond | weight 400–600 |
| `eb-garamond-latin-italic-var.woff2` | EB Garamond italic | weight 400–600 |

Taken from Google Fonts (Cinzel v26, EB Garamond v33). Both are licensed under
the SIL Open Font License 1.1 — see `OFL-Cinzel.txt` and `OFL-EBGaramond.txt`.

To update one, request the CSS from `fonts.googleapis.com` with a modern
browser user agent, take the `latin` subset URL, and replace the file.
