# CrashCall design system

Direction C, "bright training app", chosen 16 Dec 2026. The tokens live in `theme.css`, which loads after `style.css` in the app and on its own in `about.html`. New pages should link `theme.css` and use these variables rather than hard-coded colours.

## Type
- **Plus Jakarta Sans** (Google Fonts), weights 400–800. Falls back to the system UI font.
- Headings are 800 weight with tight tracking (−0.02 to −0.035em). The hero h1 uses `clamp(2.4rem, 5.6vw, 4.1rem)` and section h2s use `clamp(1.75rem, 3.4vw, 2.5rem)`.
- Body text is 17px with a line height of 1.6. Secondary text uses `--muted`.
- Eyebrows are 13px, 800 weight, uppercase and tracked +0.06em. They're yellow on navy and accent blue on light backgrounds.

## Colour (light / dark)
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | #f3f6fb | #0d1220 | Page |
| `--surface` | #ffffff | #161e33 | Cards |
| `--surface2` | #eef2f9 | #1d2742 | Quiet panels |
| `--text` | #121a2e | #eef2fb | Ink |
| `--muted` | #4b5673 | #a6b0cc | Secondary text |
| `--border` | #dfe5ef | #2a3554 | Hairlines |
| `--accent` | #2047d4 | #8ca6ff | Links, selected states, primary buttons |
| `--accent-2` | #e6ecff | #1c2a55 | Accent tint |
| `--ink` / `--ink2` | #121a2e / #1c2742 | #070b16 / #141d36 | Dark hero and CTA blocks |
| `--cta` | #ffcf3f | same | The single main call to action (yellow pill) |

Field colours (bg / fg pairs) are EM red `--em-*`, ICU purple `--icu-*`, Anaesthesia teal `--an-*`, Paeds yellow `--pd-*` and Tutorial blue `--tut-*`. Use them only to mean that field.

Dark mode follows `prefers-color-scheme` unless the user has picked a theme. The choice is stored as `localStorage['resussim.theme']` and applied as `html[data-theme]`, and the app and the about page share it.

## Shape and depth
- `--radius` 18px for cards, 22–28px for big tiles and hero blocks, and 999px for pills and buttons.
- `--shadow` is used sparingly. Prefer a 1px `--border` on light surfaces.

## Components
- **Primary CTA:** `.cta`, a yellow pill with navy text, 48px tall. Use one per view.
- **Secondary CTA:** `.cta-ghost`, an outline pill on navy.
- **Nav:** `.pill`, text links 44px tall. The final nav item is a dark solid pill.
- **Field tiles:** `.field-tile.em|icu|an|pd`, a pastel block with an icon or count at the top and the title and description at the bottom.
- **Hero:** a navy rounded block with a two-column top (headline, then copy and CTAs) and a framed screenshot bleeding off the bottom edge.

## Rules
- Use real screenshots of the simulator for imagery, not stock photos or invented UI.
- No emoji in navigation or marketing copy.
- Touch targets are at least 44px. Focus rings are a 3px `--accent` outline (yellow on navy).
- Never show invented numbers, testimonials, logos or prices. Counts come from the scenario files.
