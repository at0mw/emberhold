# Emberhold

One fire. A long winter. Keep your people warm.

A browser base-builder / tower-defence RTS: Age of Mythology's building in a Frostpunk blizzard. See [docs/PLAN.md](docs/PLAN.md) for the design and [docs/HANDOVER.md](docs/HANDOVER.md) for where the work stands.

Needs Node 22 or newer and npm 11.10 or newer (`npm install -g npm@11`).

```bash
npm ci
npm run dev      # play at the printed address
npm test         # simulation tests and full bot playthroughs
npm run build    # static site in dist/, playable from any host
```

Add `?seed=123` to the address to replay a particular map. Controls are listed in the pause menu (Esc).
