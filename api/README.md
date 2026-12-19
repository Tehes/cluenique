# Cluenique

GitHub Pages serves both modes from `/cluenique/`. Use `?mode=cards` for cards
or `?code=123456` for a room invitation. Only multiplayer connects to the Worker.
The Worker and the card mode share `data/words.json`.

## Deploy

From the repository root, use a signed-in Cloudflare CLI with the intended account.

```sh
cf auth whoami
sh api/deploy.sh --dry-run
sh api/deploy.sh
```

The script stages the Worker and the JSON word list in a temporary directory for
`cf deploy --prebuilt`. Redeploy after editing `api/main.js`, the Worker config
or `data/words.json`. The client connects to the address in `js/multiplayer.js`.
The Worker accepts the GitHub Pages origin and local development on port 5500.

Each room has a SQLite-backed Durable Object. The code is a public invitation,
never a seat credential. Seat tokens are stored in the browser. The room expires
after six hours without game actions or joins. Closing a tab preserves the seat.
Leaving via the team menu removes it. Removing someone with fewer than three
players remaining returns the group to the lobby during play.

## Smoke test

1. Open the home page in three separate browser profiles. Create a room, join
   by link and by code, then start from the host.
2. Pick a number. Submit two clues per helper. Cross out a pair, reload the
   guesser's page, release and verify that only the remaining clues appear.
3. Judge a free-form answer, check the score and rotation. Try passing and
   crossing out all clues. Three consecutive hits grant one shield.
4. Close the host tab, claim the host role from the team menu and reconnect.
   Finish the game and start another one from the results.
5. From the home page, select “Nur Spielkarten anzeigen” without entering a name.
   Check help and “Neue Karte”, then tap the logo to return home.
