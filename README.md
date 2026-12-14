# Iron Line

![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)
![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/naufalazhr/iron-line-tactics/rank.svg)
![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/naufalazhr/iron-line-tactics/reward.svg)

Iron Line is a turn-based tactics game played in a desktop browser. An eight by eight battlefield
holds grass, stone, water and cover tiles; a squad of four (Vanguard, Ranger, Medic, Engineer) faces
an enemy squad of four with the same rules. Units act in initiative order, move within their range
around water and occupied tiles, then attack, heal or deploy. Terrain, cover and facing change the
damage, and the enemy AI moves toward the nearest target and strikes the weakest unit in range.

- Play: [make.fun bounty page](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
- Controls: click or arrow keys and Enter to pick a unit, click a highlighted tile to move, click a
  target to attack or heal, Space to wait, R to restart after the battle ends
- No libraries, no build step, no network: plain JavaScript ES modules and canvas 2D

## Run it locally

```sh
node serve.ts --port 8080   # serves game/ on http://localhost:8080
node main.ts                # writes the dossier and screenshots to $MAKEFUN_OUTPUT_DIR (or /output)
```

Requires Node.js 22.18 or later.

## Screenshots

`screenshots/` holds four renders of the game's own code: the title screen, a mid-battle turn with a
unit selected and its move range shown, the defeat screen and the victory screen.

## License

MIT, see `LICENSE`.
