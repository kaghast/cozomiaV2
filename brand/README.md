# Brand assets

Place the official Cozomia identity files here:

- `logo/` — logo variants (SVG preferred; horizontal, stacked, mark only; light and dark versions)
- `colors.md` — primary / secondary / accent colors (HEX, and CMYK/Pantone if available)
- `fonts/` — typefaces and their licences (or the font names if they are Google/Adobe fonts)
- any brand guide PDF

Until these arrive, the design system uses **provisional** neutral tokens defined in
`packages/ui/src/styles/tokens.css`. Replacing the brand only requires editing that file and
dropping the logo into `apps/web/public/brand/` — components reference tokens, not raw values.
The interface currently shows the wordmark "Cozomia" in text; no logo has been invented.
