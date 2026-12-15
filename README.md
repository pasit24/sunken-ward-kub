# 🔥 Sunken Ward: KUB Chain Edition

An action dungeon-crawler arcade game integrated with **Bitkub Chain (KUB Testnet)** smart contracts, featuring on-chain score leaderboards, **$SWARD** ERC-20 reward minting, verifiable on-chain chest entropy, and multi-chain partner bonuses (**USDT on KUB** & **Solana Devnet**).

---

## 🌐 Live Links & Deployment
- **Playable Web Game:** [https://sunken-ward-kub.vercel.app](https://sunken-ward-kub.vercel.app)
- **GitHub Repository:** [https://github.com/pasit24/sunken-ward-kub](https://github.com/pasit24/sunken-ward-kub)
- **Smart Contract (KUB Testnet - Chain ID `25925`):** [`0xB6210E4BB411635f9bfE446C623098C1dE3A6FB2`](https://testnet.kubscan.com/address/0xB6210E4BB411635f9bfE446C623098C1dE3A6FB2)
- **USDT Contract (KUB Testnet):** [`0x7d984C24d2499D840eB3b7016077164e15E5faA6`](https://testnet.kubscan.com/address/0x7d984C24d2499D840eB3b7016077164e15E5faA6)

---

## 🎮 Key Features & Web3 Integration
1. **Full Arcade Gameplay (`Sunken-Ward-Arcade.html`):** Real-time combat, multi-floor progression, boss encounters, and custom sound effects.
2. **On-Chain Score & `$SWARD` Token Rewards:** Players record dungeon floors and high scores directly onto `SunkenWardKub.sol` (`recordDungeonRun`) to mint `$SWARD` ERC-20 tokens.
3. **On-Chain Loot Chest (`openDungeonChest`):** Uses block entropy on KUB Chain to roll verifiable weapon drops.
4. **Partner Bonus Integrations:**
   - **USDT on KUB:** Approve & unlock 2x VIP Dragon Relic multiplier.
   - **Solana Cross-Chain Proof:** Mint a cross-chain Slayer Badge transaction signature on Solana Devnet.

---

## 🛠️ How to Run Locally
```bash
cd web-game
npm install
npm run dev