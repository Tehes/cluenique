# Cluenique

<p align="center">
    <img src="img/home.png" width="32%" alt="Cluenique home screen with options to create or join a game">
    <img src="img/review.png" width="32%" alt="Multiplayer clue review for Feuer with both copies of Flamme crossed out">
    <img src="img/cards.png" width="32%" alt="Cards-only mode showing five numbered words and the Neue Karte button">
</p>

Cluenique is a cooperative word game with a German interface and word list.
Open [Cluenique](https://tehes.github.io/just-one/) to choose how to play.

## Multiplayer

Enter your name and create a room for 3 to 8 players. Others join on their own devices
using a link, QR code or six-digit code. The app handles turns, clues and scoring.
See [the backend guide](api/README.md) for deployment and testing.

## Cards only

Choose “Nur Spielkarten anzeigen” or open [the cards](https://tehes.github.io/just-one/?mode=cards)
on one shared device. No name or room is required. Tap the Cluenique logo to return home.

- Play with a group (one guesser, at least two hint-givers).
- Use one shared device and pass it to the guesser each round.
- The guessing player taps "Neue Karte" and immediately turns the display towards the other players.
- The guessing player chooses a number from 1 to 5.
- All other players see the word and write down exactly one hint each (no coordination).
- Compare hints and cross out duplicates or very similar words.
- If all hints are crossed out, skip the word and start the next round.
- Show the remaining hints to the guesser.
- The guesser makes exactly one guess.
- Rotate the guesser and repeat with a new card.
- You still need pen/paper (or phones) to write hints; the app only replaces the cards.

## License

Free to use and modify, but not to sell. See `LICENSE.txt` (MIT with Commons Clause).
