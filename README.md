# Sunken Ward Arcade

A first-person voxel dungeon game with automatic combat. The main site enters the Guild Hall as a Guest and gives local personal scores. The legacy KUB Testnet UI remains available at `/testnet/`.

- [Implementation plan](docs/IMPLEMENTATION_PLAN.md) and [implementation status](docs/IMPLEMENTATION_STATUS.md)
- [Game design](docs/GAME_CONCEPT_DESIGN.md)
- [Existing public deployment](https://sunken-ward-kub.vercel.app/) may still serve an earlier Testnet build. Local changes here require deployment to update that URL.

The legacy demo references the existing [KUB Testnet contract](https://testnet.kubscan.com/address/0xB6210E4BB411635f9bfE446C623098C1dE3A6FB2). Guest scores in the current game cannot mint tokens. The Guild API verifies member runs. The Forge has 11 permanent upgrades across Survival, Weapons and Ward & Travel. Spending Marks and using the market require a configured WardEconomy deployment.

## Play and verify locally

Use Node.js 24. From the repository root:

```powershell
cd web-game
npm.cmd ci
npm.cmd run dev
```

Open the displayed URL. The site root enters the Guest Guild Hall. Walk through the Ward gate to play. Old `/play/?seed=...` links redirect to the same game. The preserved chain demo lives at `/testnet/`. It is a legacy Testnet demonstration, and browser scores cannot mint Ward Marks.

```powershell
# In web-game
npm.cmd run lint
npm.cmd run test:core
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:browser

# In contracts-kub from the repository root
npm.cmd ci
npx.cmd hardhat compile
npm.cmd test
```

Neither the Guest route nor the checks need a funded wallet. The local legacy contract test uses Hardhat's in-memory network. For Playwright against a browser already installed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` before running `test:browser`.

## Run the Guild API and economy

Use Node.js 24. From the repository root:

```powershell
npm.cmd --prefix web-game ci
npm.cmd --prefix web-game run build
npm.cmd --prefix server ci
npm.cmd --prefix server start
```

Open [the local guild](http://127.0.0.1:4181/). Guest play works immediately. Membership supports an injected wallet on the configured chain. The server keeps progress in local PGlite and supports PostgreSQL through DATABASE_URL. Copy [server/.env.example](server/.env.example) for the economy and hosting settings.

For KUB Testnet, configure the deployer's PRIVATE_KEY in contracts-kub and set REWARD_SIGNER_ADDRESS to the public address used to verify run claims. From contracts-kub run `npx.cmd hardhat run scripts/deploy-economy.cjs --network kubTestnet`. Use the resulting contract address, Testnet RPC and the backend signer's key in the server environment. Keep signing keys out of Git. The client submits legacy transactions and waits for receipts.

Run `npm.cmd --prefix server test` for the guild API tests. For the local two-wallet flow, compile contracts-kub, start a Hardhat node on loopback and set TEST_ECONOMY_RPC to its URL before running the same command. Set GUILD_LIVE_URL to a running preview to include the two-browser guild test.
