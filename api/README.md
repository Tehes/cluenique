# Cluenique

The multiplayer page is served by GitHub Pages at `/just-one/multiplayer/`.
The original card page does not load it. No frontend build or additional packages are needed.

## Deploy

From the repository root, use a signed-in Cloudflare CLI with the intended account.

```sh
cf auth whoami
sh api/deploy.sh --dry-run
sh api/deploy.sh
```

The script stages the two ES modules unchanged in a temporary directory for
`cf deploy --prebuilt`. Redeploy after editing `api/main.js`, the Worker config
or `js/words.js`. The client connects to the address in `multiplayer/js/app.js`.
The Worker accepts the GitHub Pages origin and local development on port 5500.

Each room has a SQLite-backed Durable Object. The code is a public invitation,
never a seat credential. Seat tokens are stored in the browser. The room expires
after six hours without game actions or joins. Closing a tab preserves the seat.
Leaving via the team menu removes it. Removing someone with fewer than three
players remaining returns the group to the lobby during play.

## Smoke test

1. Open `/multiplayer/` in three separate browser profiles. Create a room, join
   by link and by code, then start from the host.
2. Pick a number. Submit two clues per helper. Cross out a pair, reload the
   guesser's page, release and verify that only the remaining clues appear.
3. Judge a free-form answer, check the score and rotation. Try passing and
   crossing out all clues. Three consecutive hits grant one shield.
4. Close the host tab, claim the host role from the team menu and reconnect.
   Finish the game and start another one from the results.
5. Check the original card page independently, including its help and new card.

## Removal

Remove only `multiplayer/` and `api/` from GitHub Pages. The existing card page,
its word list, manifest, icons and service worker have no dependency on either.
To retire the backend separately, verify the Cloudflare account and review
`cf workers delete cluenique --dry-run` first. Deleting the Worker also deletes
its room data. There are no separate database or domain resources to maintain.
