# Terran

A free, open-source hex island game for **2 to 8 players** that runs in any browser, on phones and computers. Settle the island, collect resources from dice rolls, trade with friends, and race to 10 points.

No accounts, no paywalls: one person creates a room and shares the link or the 5-letter code.

## Features

- 2 to 8 players. Every map takes 2 or more; the most is set by its size, from 4 on **Small Isle** to 8 on **Great Archipelago**. Random and Best fit choose maps sized for your group
- Automatic, fair board setup (6s and 8s never touch), harbors, snake-order opening placement
- Dice, automatic resource payouts, the Raider, discarding on a 7, stealing
- Fortune cards: Guard, Victory Point, Road Builder, Windfall, Monopoly
- Trading with other players (with counter-offers) and with the bank (4:1, 3:1 and 2:1 harbors)
- Grand Route (longest road) and Most Robbers awards
- Host settings: map, max players, points to win (3–20), discard limit (5–20), turn timer, private game, special build phase for 5+ players (raise a flag to build after another player's turn), hide bank cards, Friendly Raider, balanced dice
- The dice roll by themselves if you haven't rolled 5 seconds into your turn
- Rejoin after a reload or dropped connection; offline players are auto-played after 30 seconds so the game never stalls
- Computer players: add bots from the lobby, or tap **Practice against 3 bots** on the home screen

## Play on your home wifi

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run play
```

The server prints two addresses. Open the **"On your wifi"** one (for example `http://192.168.1.20:3000`) on every phone and laptop connected to the same wifi. On Windows, allow Node.js through the firewall when asked.

## Host it online for free

The repo includes a `render.yaml`, so on [Render](https://render.com) you can choose **New → Blueprint**, pick this repository, and it deploys. A `Dockerfile` is included for any other host (Fly.io, Railway, a VPS). The server listens on `PORT` (default 3000).

## Develop

```bash
npm install
npm run dev        # server on :3000 + Vite dev server on :5173 with hot reload
npm test           # rules engine tests
npm run typecheck
npm run bot ABCDE  # add a simple bot to room ABCDE (handy for testing)
```

### Layout

| Path | What it is |
| --- | --- |
| `src/shared/engine.ts` | The rules engine: pure functions over the game state |
| `src/shared/board.ts` | Hex geometry and random board generation |
| `src/shared/maps.ts` | Map definitions (add a new map here) |
| `src/server/` | Express + socket.io server, rooms and turn timers |
| `src/client/` | React web app; the board is drawn as SVG |
| `src/server/bot.ts` | Built-in bot players (added from the lobby) |
| `scripts/bot.ts` | A stand-alone bot that joins a room over the network |

The server owns the game state and sends each player only what they're allowed to see (other hands are hidden).

## License

MIT. Terran is an independent project with its own name and artwork and is not affiliated with any commercial board game.
