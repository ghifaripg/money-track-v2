# Design system

Use the system sans-serif stack for interface text and Georgia for the welcome headline and system type for the month header. Keep a 15–16 px body, 13 px secondary labels, 21 px section titles and 36–44 px balance on standard phones. Use tabular numerals. Let long amounts wrap before they cross a column.

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | #F7F8F4 | #151915 |
| Paper | #FFFFFF | #202620 |
| Ink | #242B26 | #F2F4EF |
| Muted | #606D65 | #A3AEA3 |
| Sage surface | #DCE6D8 | #303D30 |
| Action | #244E40 | #B0CCAC |
| Negative | #AD4141 | #ED9797 |

CSS variables follow the system unless the user selects an appearance. The original valley illustration and icons are generated locally by node assets.mjs. The welcome page uses a single illustration and a curved paper edge, with a two-column composition on larger displays.

Use src/ui.tsx for dialogs, forms, selectors, badges and masked amounts. Inputs use at least 16 px text. Dialogs use native focus handling, Escape and a sticky close button. Keep actions above the home indicator. Aim for 44 px touch targets. Very narrow calendar grids have less room horizontally.

Use a short vertical sheet entrance, a slight page fade and a 670 ms reversible sheet curl. Skip motion when requested. Calendar events combine text symbols and counts. Keep six weeks of space to prevent layout jumps.

## Calendar motion

The supplied five-second reference shows a bottom edge lifting at about 1.4 s and clearing the rings around 2.1 s. The original implementation uses a clipped sheet above the incoming grid, a skewed shaded reverse edge and fixed metallic loops. Reverse navigation plays the same motion backward. Old and new month headers stay on their respective sheets. One temporary sheet is inert and hidden from assistive technology. The total and agenda switch as the turn settles. Reduced motion takes the direct path.

A Monday-first six-week grid keeps the footprint stable. Local Lucide pictograms act as service stickers, with the date inset and additional events counted. Selecting a day separates scheduled events from posted amounts. The month list can be sorted by date, price or name.

The following screenshots use isolated browser-test records. [Light](screenshots/chromiumplans.png) · [During the turn](screenshots/chromiumcurl.png) · [Dark](screenshots/webkitplans.png)
