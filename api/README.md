# Cluenique

GitHub Pages serves both modes from `/cluenique/`. Use `?mode=cards` for cards
or `?code=123456` for a room invitation. Only multiplayer connects to the Worker.
The Worker and the card mode share `data/words.json`.

## Deploy

Cloudflare Workers Builds automatically deploys the `cluenique` Worker when a push
to `master` changes at least one of these files:

- `api/main.js`
- `api/worker.config.json`
- `api/deploy.sh`
- `data/words.json`

Frontend-only and documentation-only pushes skip the Worker build. Preview builds
are disabled. Cloudflare stores the branch, file filters and deploy command in the
Worker's **Settings → Builds**. It runs the following command from the repository
root without a separate build step.

```sh
npx --yes --package=cf@1.2.0 -- sh api/deploy.sh
```

The script stages the Worker and the shared word list in a temporary directory
for `cf deploy --prebuilt`. The Worker gets its own copy of the word list at
deploy time. Card mode loads the file from GitHub Pages.

### Release the backend first

GitHub Pages and Cloudflare deploy independently. If a frontend change depends
on new backend behavior, use two separate pushes to `master`.

1. Push the backend commit first. Keep it compatible with the current frontend.
2. Check that the Cloudflare build for that commit succeeded and test the live
   Worker. The local frontend on port 5500 also connects to the live Worker.
3. Push the frontend commit and run the [smoke test](#smoke-test).

### Manual deployment

For a manual deployment, run these commands from the repository root with the
Cloudflare CLI signed in. Verify the account and review the dry run before the
last command, which publishes the local files, including any uncommitted changes.

```sh
cf auth whoami
sh api/deploy.sh --dry-run
sh api/deploy.sh
```

## Game rooms

The client connects to the address in `js/multiplayer.js`.
The Worker accepts the GitHub Pages origin and local development on port 5500.

Each room has a SQLite-backed Durable Object. The code is a public invitation,
never a seat credential. Seat tokens are stored in the browser. The room expires
after six hours without game actions or joins. Closing a tab preserves the seat.
Leaving via the team menu removes it. Removing someone with fewer than three
players remaining returns the group to the lobby during play.

## Smoke test

1. Open the home page in three separate browser profiles. Create a room, join
   by link and by code, then start from the host.
2. Pick a number. Submit “Baum” and “Ast” from one helper and “baum” and “Blatt”
   from the other. Both copies of “Baum” should start crossed out. Restore one
   and cross it out again. Reload the guesser's page, release and verify that
   only “Ast” and “Blatt” appear.
3. Enter the secret word in lowercase. Verify that the result appears immediately
   and the score increases by one. On the next card, enter a typo and check that
   the team can still accept or reject it.
   Check that only the host can release, judge and advance. When the host guesses,
   verify that only the next connected helper has these controls, even after a
   disconnect or reconnect. Try passing and crossing out all clues. Check the
   score and rotation. Three consecutive hits grant one shield.
4. Close the host tab, claim the host role from the team menu and reconnect.
   Finish the game and start another one from the results.
5. In a three-player game, join from a fourth browser while clues are being
   written. Check that the newcomer sees only the waiting screen and that the
   current round still needs four clues. On the next card, all three helpers
   write one clue each. Both original helpers guess before the newcomer.
6. From the home page, select “Nur Spielkarten anzeigen” without entering a name.
   Check help and “Neue Karte”, then tap the logo to return home.
