# Shrinkwatch design brief

Version 2, October 2026. This replaces the first site, which used the default look: system sans, a soft grey-white canvas, rounded cards with soft shadows, pill chips, and a centered hero next to a three-card feature row. It worked, but it looked like every generated landing page.

## The tells we avoid

From reading critiques of AI-generated and vibecoded sites ([Fountain Institute](https://www.thefountaininstitute.com/blog/signs-vibe-coded-ui), [CodeMySpec](https://codemyspec.com/blog/vibe-coded-websites-look-the-same), [Robots on Payroll](https://robotsonpayroll.substack.com/p/how-to-avoid-that-vibe-coded-look)), the giveaway is rarely one choice. It is the default stack of them, applied to every section the same way. Banned here:

- Indigo, violet, or blue-to-purple gradients. No gradients of any kind, including gradient text, glows, or mesh backgrounds.
- Inter, or the system UI font, as the only typeface.
- Every section wrapped in a rounded-2xl card with a soft drop shadow.
- Centered hero followed by three identical feature cards with centered icons.
- Emoji or generic line icons standing in for meaning.
- Glassmorphism, blurred translucent panels, colored shadows.
- Pill badges sprinkled on everything.
- Hype copy: "revolutionize", "seamless", "unlock", "powerful", "effortless", "AI-powered", "in seconds".
- Empty states as the first thing a visitor sees.
- Em dashes.

## Concept

**An editorial data story printed on a receipt.**

The page reads like a short newspaper data piece about one household's groceries, and the evidence is a till receipt. The receipt is not decoration: it is the ranked list of offenders, with dotted leaders, mono figures, dashed rules, and a total at the bottom, because that is the object people already associate with "what I paid".

Numbers lead. The first thing on screen is a real figure from the sample data, set huge in a mono face, counting up once. Next to it, the biggest offender drawn as two packs: the old one, and the new one with the missing slice marked. Every claim on the page is a number the visitor can check below.

## Type

Three faces, all OFL, all self-hosted from this site. No third-party font requests.

- **Newsreader** (Production Type), variable with optical sizes. Headlines, section titles, the story sentence, pull quotes. Weights 500 to 650. Tracking -0.015em at display sizes. Italic for editor's notes and kickers that speak to the reader.
- **Libre Franklin**, variable. Body copy, buttons, labels. A Franklin Gothic descendant, the classic newspaper sans. 400 body, 600 for emphasis and buttons.
- **IBM Plex Mono**. Every figure: money, sizes, dates, unit prices, percentages, receipt lines, small uppercase labels. Tabular by nature, and it reads as printed till paper.

Scale (px): 12, 13, 14, 16, 17, 20, 24, 30, 40, 56, 80, 128. Body is 17 on desktop, 16 on phones, line height 1.55. The hero figure is fluid, from 88 on a 390px phone up to 168 at 1440px.

## Color

Paper and ink, plus one accent that means money or size lost. Nothing else gets the accent: not links, not buttons, not focus rings.

| Token | Day | Night | Use |
| --- | --- | --- | --- |
| `--paper` | `#F3EEE3` | `#16130F` | page |
| `--slip` | `#FBF8F1` | `#1F1B16` | the receipt, inputs |
| `--ink` | `#1B1813` | `#EEE7D8` | text, primary buttons, pack drawings |
| `--ink-2` | `#5E5646` | `#A69D89` | secondary text (6.3:1 and 6.9:1) |
| `--rule` | `#CFC5B0` | `#3A342A` | hairlines, dotted leaders |
| `--loss` | `#B8321B` | `#FF7357` | dollars lost, size lost (5.2:1 and 6.9:1) |

All text pairs pass WCAG AA; body pairs pass AAA. Night paper follows `prefers-color-scheme`, with a manual switch in the footer.

## Spacing and layout

- 4px base: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- 12-column grid, 1200px max, 24px gutters, 20px side margins on phones.
- Content is left aligned. Asymmetric splits (7 and 5 columns) instead of centered stacks.
- Sections are separated by full-width 1px ink rules with a numbered mono label, like a newspaper section break. No section is a floating card.
- Corners are square. The only radius is 2px on inputs and buttons. No drop shadows anywhere.
- The receipt is a narrow column (max 720px) on a lighter slip, with a printed zigzag edge drawn in SVG.
- Touch targets are at least 44px tall.

## Components

- **Buttons:** rectangles. Primary is ink fill with paper text. Secondary is a 1px ink outline. Text links are underlined with a 1px offset underline.
- **Receipt line:** rank, name, dotted leader, yearly cost. Expands in place to show the pack drawing, the timeline, the facts, a plain sentence on confidence, and "Not the same product".
- **Pack drawing:** two packs on a shared baseline. The new one is shorter by the exact size ratio. The missing part is outlined with a dashed line and hatched in the loss color.
- **Timeline:** price per unit over every purchase, step line, a marker where the size changed. Mono axis labels.
- **Focus:** 2px ink outline with a 3px paper gap, on everything.

## Motion

- The headline figure counts up once on load (1.1s, ease out). Its final value is in the accessible name from the start.
- Opening a receipt line draws the new pack shrinking into place (500ms).
- Nothing loops, nothing moves on scroll, no parallax.
- `prefers-reduced-motion: reduce` turns all of it off and shows final states.

## Copy voice

- Plain, specific, second person. A number beats an adjective.
- Say what happens, then why. "Paste your order page. We read it right here; nothing is uploaded."
- Admit limits in the same tone as the claims.
- Error messages say what went wrong and what to do next, in one or two sentences.
- No hype words, no exclamation marks, no emoji, no em dashes.

## UX path

1. Land on a real result (sample household) with the number counting up. One obvious button: "Check my own orders".
2. Three ways in, side by side and plainly explained: paste order text, install the extension, keep exploring the sample.
3. Paste: example text one click away, a live preview of what was understood (items, sizes, dates), and a plain explanation when something is missing.
4. The receipt: the story of the loss, ranked by yearly cost, each line expandable.
5. Share card with a live preview, tick up to three items, download, copy, or share on a phone.
6. How it works, in plain language, with the known limits.
7. Check the privacy claim yourself: DevTools, Network tab, zero requests.
