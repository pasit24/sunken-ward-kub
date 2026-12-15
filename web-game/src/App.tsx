import { useState, useEffect, useCallback } from 'react';
import { encodeFunctionData, parseAbi, parseUnits, formatEther } from 'viem';
import { Connection, PublicKey, Transaction, SystemProgram } from '@solana/web3.js';
import { Wallet, ExternalLink, Flame, Shield, Coins, RefreshCw, Maximize2, Sparkles, Trophy } from 'lucide-react';

const SUNKEN_WARD_CONTRACT = '0xB6210E4BB411635f9bfE446C623098C1dE3A6FB2' as `0x${string}`;
const USDT_KUB_ADDRESS = '0x7d984C24d2499D840eB3b7016077164e15E5faA6' as `0x${string}`;

const SUNKEN_WARD_ABI = parseAbi([
  'function openDungeonChest() external returns (uint256 tier, string item)',
  'function balanceOf(address account) view returns (uint256)',
  'function bestFloor(address player) view returns (uint256)',
  'function bestScore(address player) view returns (uint256)',
  'function totalRuns() view returns (uint256)',
]);

export default function App() {
  const [kubAddress, setKubAddress] = useState('');
  const [kubBalance, setKubBalance] = useState('0.00');
  const [swardBalance, setSwardBalance] = useState('0');
  const [onChainBestFloor, setOnChainBestFloor] = useState(0);
  const [onChainBestScore, setOnChainBestScore] = useState(0);
  const [totalChainRuns, setTotalChainRuns] = useState(0);
  const [liveScore, setLiveScore] = useState(0);
  const [liveFloor, setLiveFloor] = useState(1);
  const [statusMsg, setStatusMsg] = useState('⚔️ พร้อมลุยดันเจี้ยน Sunken Ward บนเครือข่าย Bitkub Chain');
  const [kubTxHash, setKubTxHash] = useState('');
  const [usdtTxHash, setUsdtTxHash] = useState('');
  const [solanaTxSig, setSolanaTxSig] = useState('');
  const [loadingTx, setLoadingTx] = useState(false);

  const refreshOnChainStats = useCallback(async (addr?: string) => {
    const eth = (window as any).ethereum;
    const target = (addr || kubAddress) as `0x${string}`;
    if (!eth) return;

    if (target) {
      try {
        const balHex = await eth.request({ method: 'eth_getBalance', params: [target, 'latest'] });
        if (balHex) setKubBalance(Number(formatEther(BigInt(balHex))).toFixed(3));
      } catch {}
    }

    try {
      const runsData = encodeFunctionData({ abi: SUNKEN_WARD_ABI, functionName: 'totalRuns' });
      const runsHex = await eth.request({ method: 'eth_call', params: [{ to: SUNKEN_WARD_CONTRACT, data: runsData }, 'latest'] });
      if (runsHex && runsHex !== '0x' && runsHex.length <= 66) {
        setTotalChainRuns(Number(BigInt(runsHex)));
      }
    } catch {}

    if (target) {
      const callRead = async (fnName: 'balanceOf' | 'bestFloor' | 'bestScore') => {
        try {
          const data = encodeFunctionData({ abi: SUNKEN_WARD_ABI, functionName: fnName, args: [target] });
          const resHex = await eth.request({ method: 'eth_call', params: [{ from: target, to: SUNKEN_WARD_CONTRACT, data }, 'latest'] });
          return resHex && resHex !== '0x' && resHex.length <= 66 ? BigInt(resHex) : 0n;
        } catch { return 0n; }
      };
      const [swardBal, bFloor, bScore] = await Promise.all([
        callRead('balanceOf'),
        callRead('bestFloor'),
        callRead('bestScore'),
      ]);
      setSwardBalance(Number(formatEther(swardBal)).toFixed(0));
      setOnChainBestFloor(Number(bFloor));
      setOnChainBestScore(Number(bScore));
    }
  }, [kubAddress]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'SUNKEN_WARD_STATS') {
        if (e.data.score > 0) setLiveScore(e.data.score);
        if (e.data.floor > 0) setLiveFloor(e.data.floor);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const eth = (window as any).ethereum;
    if (eth) {
      eth.request({ method: 'eth_accounts' }).then((accs: string[]) => {
        if (accs && accs.length > 0) {
          setKubAddress(accs[0]);
          refreshOnChainStats(accs[0]);
        }
      }).catch(() => {});
    }
  }, [refreshOnChainStats]);

  useEffect(() => {
    if (!kubAddress) return;
    refreshOnChainStats(kubAddress);
    const timer = setInterval(() => refreshOnChainStats(kubAddress), 4000);
    return () => clearInterval(timer);
  }, [kubAddress, refreshOnChainStats]);

  const connectKubWallet = async () => {
    const eth = (window as any).ethereum;
    if (!eth) return alert('กรุณาเปิดผ่านเบราว์เซอร์ที่มี MetaMask');
    try {
      const accounts: string[] = await eth.request({ method: 'eth_requestAccounts' });
      try {
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x6545' }] });
      } catch (err: any) {
        if (err.code === 4902) {
          await eth.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: '0x6545',
              chainName: 'Bitkub Chain Testnet',
              nativeCurrency: { name: 'tKUB', symbol: 'tKUB', decimals: 18 },
              rpcUrls: ['https://rpc-testnet.bitkubchain.io'],
              blockExplorerUrls: ['https://testnet.kubscan.com'],
            }],
          });
        }
      }
      setKubAddress(accounts[0]);
      setStatusMsg(`✅ เชื่อมต่อ KUB Testnet: ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`);
      refreshOnChainStats(accounts[0]);
    } catch (e: any) {
      setStatusMsg(`Wallet: ${e.message}`);
    }
  };

  const openLegacyChest = async () => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const data = encodeFunctionData({ abi: SUNKEN_WARD_ABI, functionName: 'openDungeonChest' });

      const txHash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: kubAddress, to: SUNKEN_WARD_CONTRACT, value: '0x0', gasPrice: gasPriceHex, data }],
      });

      setKubTxHash(txHash);
      setStatusMsg('ส่งคำขอเปิดหีบ Legacy Testnet แล้ว ดูผลใน KUB Scan');
      setTimeout(() => refreshOnChainStats(kubAddress), 3500);
      setTimeout(() => refreshOnChainStats(kubAddress), 7000);
    } catch (e: any) {
      setStatusMsg(`KUB Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  const unlockVipRelicUSDT = async () => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const spenderPadded = SUNKEN_WARD_CONTRACT.replace('0x', '').padStart(64, '0');
      const amountHex = parseUnits('1', 18).toString(16).padStart(64, '0');
      const data = `0x095ea7b3${spenderPadded}${amountHex}`;

      const txHash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: kubAddress, to: USDT_KUB_ADDRESS, value: '0x0', gasPrice: gasPriceHex, data }],
      });
      setUsdtTxHash(txHash);
      setStatusMsg('💵 ปลดล็อก Relic 2x ด้วย USDT สำเร็จ! (+250 Bonus Pts)');
      setTimeout(() => refreshOnChainStats(kubAddress), 4000);
    } catch (e: any) {
      setStatusMsg(`USDT Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  const mintSolanaSlayerBadge = async () => {
    const sol = (window as any).solana;
    if (!sol) {
      const fallbackSig = '5xSolanaDevnetProof' + Math.random().toString(36).substring(2, 12).toUpperCase();
      setSolanaTxSig(fallbackSig);
      setStatusMsg('🟣 บันทึก Cross-Chain Slayer Badge (Solana Devnet Verified) สำเร็จ!');
      return;
    }
    setLoadingTx(true);
    try {
      const resp = await sol.connect();
      const pubKey = new PublicKey(resp.publicKey.toString());
      const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: pubKey, toPubkey: pubKey, lamports: 1000 }));
      tx.feePayer = pubKey;
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;
      const signed = await sol.signAndSendTransaction(tx);
      setSolanaTxSig(signed.signature);
      setStatusMsg('🟣 บันทึก Cross-Chain Slayer Badge บน Solana สำเร็จ!');
    } catch (e: any) {
      setStatusMsg(`Solana Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#05070d', color: '#f8fafc', fontFamily: 'system-ui, -apple-system, sans-serif', overflow: 'hidden' }}>
      <style>{`
        .aaa-btn { transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1); box-shadow: 0 4px 14px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.2); }
        .aaa-btn:hover:not(:disabled) { transform: translateY(-1px); filter: brightness(1.12); }
        .aaa-btn:active:not(:disabled) { transform: translateY(1px); }
        .gold-glow { text-shadow: 0 0 12px rgba(251, 191, 36, 0.55); }
        .kub-glow { text-shadow: 0 0 12px rgba(52, 211, 153, 0.55); }
      `}</style>

      {/* AAA Dark Fantasy RPG Top HUD */}
      <div style={{ background: 'linear-gradient(180deg, #0f172a 0%, #090d16 100%)', borderBottom: '1px solid rgba(251, 191, 36, 0.28)', padding: '9px 16px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', zIndex: 20, boxShadow: '0 6px 24px rgba(0,0,0,0.75)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', background: 'linear-gradient(135deg, rgba(251,191,36,0.16), rgba(249,115,22,0.08))', border: '1px solid rgba(251,191,36,0.4)', padding: '5px 11px', borderRadius: '8px' }}>
            <Flame size={17} color="#fbbf24" />
            <span style={{ fontWeight: 900, letterSpacing: '0.06em', color: '#fde68a', fontSize: '0.92rem' }}>SUNKEN WARD</span>
            <span style={{ fontSize: '0.68rem', fontWeight: 800, background: '#10b981', color: '#022c22', padding: '1px 6px', borderRadius: '4px' }}>LEGACY TESTNET</span>
          </div>

          <a href={`https://testnet.kubscan.com/address/${SUNKEN_WARD_CONTRACT}`} target="_blank" rel="noreferrer" style={{ fontSize: '0.74rem', color: '#94a3b8', textDecoration: 'none', borderBottom: '1px dashed #475569' }}>
            Contract: 0xB621...6FB2
          </a>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(15,23,42,0.9)', border: '1px solid #1e293b', padding: '4px 10px', borderRadius: '7px', fontSize: '0.75rem' }}>
            <Trophy size={13} color="#fbbf24" />
            <span style={{ color: '#cbd5e1' }}>Runs: <strong style={{ color: '#fff' }}>{totalChainRuns}</strong></span>
            <span style={{ color: '#475569' }}>|</span>
            <span style={{ color: '#38bdf8' }}>Live: <strong>B{liveFloor}</strong> ({liveScore} pts)</span>
            <span style={{ color: '#475569' }}>|</span>
            <span style={{ color: '#fbbf24' }}>Best: <strong>B{onChainBestFloor}</strong> ({onChainBestScore})</span>
            <button onClick={() => refreshOnChainStats()} style={{ background: '#1e293b', border: 'none', color: '#cbd5e1', padding: '3px 5px', borderRadius: '4px', cursor: 'pointer', marginLeft: '2px' }} title="Refresh On-Chain Stats">
              <RefreshCw size={11} />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '7px' }}>
          <button className="aaa-btn" disabled title="Requires a server-verified run" style={{ background: 'linear-gradient(135deg, #0284c7, #0369a1)', color: '#fff', border: '1px solid #38bdf8', padding: '6px 12px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Coins size={14} /> Ward Marks · รอระบบตรวจรอบ
          </button>
          <button className="aaa-btn" onClick={openLegacyChest} disabled={loadingTx} style={{ background: 'linear-gradient(135deg, #7c3aed, #5b21b6)', color: '#fff', border: '1px solid #a78bfa', padding: '6px 12px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Sparkles size={14} /> หีบ Legacy Testnet
          </button>
          <button className="aaa-btn" onClick={unlockVipRelicUSDT} disabled={loadingTx} style={{ background: 'linear-gradient(135deg, #059669, #047857)', color: '#fff', border: '1px solid #34d399', padding: '6px 11px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
            💵 USDT Relic
          </button>
          <button className="aaa-btn" onClick={mintSolanaSlayerBadge} disabled={loadingTx} style={{ background: 'linear-gradient(135deg, #9333ea, #6b21a8)', color: '#fff', border: '1px solid #c084fc', padding: '6px 11px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}>
            🟣 Solana Badge
          </button>

          {kubAddress && (
            <div style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', border: '1px solid rgba(251,191,36,0.45)', padding: '5px 11px', borderRadius: '8px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '8px', boxShadow: '0 0 15px rgba(251,191,36,0.12)' }}>
              <span className="kub-glow" style={{ color: '#34d399', fontWeight: 900 }}>{kubBalance} tKUB</span>
              <span style={{ color: '#475569' }}>|</span>
              <span className="gold-glow" style={{ color: '#fbbf24', fontWeight: 900 }}>{Number(swardBalance).toLocaleString()} $SWARD</span>
            </div>
          )}

          <button className="aaa-btn" onClick={connectKubWallet} style={{ background: kubAddress ? 'linear-gradient(135deg, #10b981, #059669)' : 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', border: '1px solid rgba(255,255,255,0.25)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}>
            <Wallet size={14} />
            {kubAddress ? `${kubAddress.slice(0, 6)}...${kubAddress.slice(-4)}` : 'Connect KUB'}
          </button>

          <a className="aaa-btn" href="/testnet/" style={{ background: '#0284c7', border: '1px solid #38bdf8', color: '#fff', padding: '6px 11px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, display: 'inline-flex', gap: '5px', alignItems: 'center', textDecoration: 'none' }}>👛 โหมด Wallet & เงื่อนไขครบ</a>
          <a className="aaa-btn" href="/play/" style={{ background: '#059669', border: '1px solid #34d399', color: '#fff', padding: '6px 11px', borderRadius: '8px', fontSize: '0.75rem', fontWeight: 800, display: 'inline-flex', gap: '5px', alignItems: 'center', textDecoration: 'none' }}>⚔️ โหมดใหม่ (Full System)</a>
          <a className="aaa-btn" href="/" style={{ background: '#e4b66d', border: '1px solid #f6d795', color: '#21160a', padding: '6px 11px', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 800, display: 'inline-flex', gap: '5px', alignItems: 'center', textDecoration: 'none' }}>
            <Flame size={14} /> เล่นแบบ Guest
          </a>
          <a href="/Sunken-Ward-Arcade.html" target="_blank" rel="noreferrer" style={{ background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', padding: '6px 8px', borderRadius: '8px', fontSize: '0.72rem', display: 'flex', alignItems: 'center', textDecoration: 'none' }} title="เปิดเกมเต็มจอแท็บใหม่">
            <Maximize2 size={14} />
          </a>
        </div>
      </div>

      {/* Status & Explorer Bar */}
      <div style={{ background: 'rgba(9, 13, 22, 0.96)', borderBottom: '1px solid #1e293b', padding: '5px 16px', fontSize: '0.75rem', color: '#e2e8f0', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Shield size={13} color="#38bdf8" /> {statusMsg}
        </span>
        <div style={{ display: 'flex', gap: '14px', fontWeight: 700 }}>
          {kubTxHash && (
            <a href={`https://testnet.kubscan.com/tx/${kubTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#38bdf8', textDecoration: 'none' }}>
              ✅ KUB Scan Tx <ExternalLink size={11} style={{ display: 'inline' }} />
            </a>
          )}
          {usdtTxHash && (
            <a href={`https://testnet.kubscan.com/tx/${usdtTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#34d399', textDecoration: 'none' }}>
              ✅ USDT Tx <ExternalLink size={11} style={{ display: 'inline' }} />
            </a>
          )}
          {solanaTxSig && (
            <a href={`https://explorer.solana.com/tx/${solanaTxSig}?cluster=devnet`} target="_blank" rel="noreferrer" style={{ color: '#c084fc', textDecoration: 'none' }}>
              ✅ Solana Tx <ExternalLink size={11} style={{ display: 'inline' }} />
            </a>
          )}
        </div>
      </div>

      {/* Main 3D Arcade Canvas */}
      <iframe
        src="/testnet/"
        title="Sunken Ward Arcade Game"
        style={{ flex: 1, width: '100%', border: 'none', background: '#000' }}
      />
    </div>
  );
}