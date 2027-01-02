# Look of the admin and the studio

The pieces are in `src/components/workspace-ui.tsx`, their styles in `src/components/workspace.css`. `tests/design.test.mjs` keeps pages on them.

- **Heading.** `PageHeading` has the title, its state beside it and buttons on the right. No icon next to a title.
- **Buttons.** `Action` has one `main` (blue) per card, for the most likely step. Everything else is outlined. `danger` has red text, for steps that remove or stop something. The main button is on the far right. Buttons with words have no icon.
- **Links.** Underlined text only takes you to another page. It never does anything.
- **State.** `Status` is quiet text. Use the filled `info`, `warn` and `danger` tones only when somebody has to act. `busy` (pink) marks work under way in production.
- **Cards.** `Card` is white. The tone says what it is for: `task` to do, `waste` for losses, `note` for remarks, `danger` for a problem, `quiet` for background information.
- **Numbers.** Say what is counted and for which period.
