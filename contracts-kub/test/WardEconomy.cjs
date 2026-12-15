const {expect}=require('chai');
const {ethers}=require('hardhat');

const types={Claim:[
  ['player','address'],['runId','bytes32'],['mode','uint8'],['rules','uint8'],['rooms','uint8'],
  ['kills','uint16'],['questDay','uint32'],['deadline','uint64'],['victory','bool'],
].map(([name,type])=>({name,type}))};

describe('WardEconomy',function(){
  it('claims once, burns Marks for upgrades, and settles a two-wallet Sigil sale atomically',async function(){
    const [owner,signer,seller,buyer]=await ethers.getSigners();
    const ward=await ethers.deployContract('WardEconomy',[signer.address]);
    await ward.waitForDeployment();
    const domain={name:'Sunken Ward',version:'1',chainId:31337,verifyingContract:await ward.getAddress()};
    const expiry=(await ethers.provider.getBlock('latest')).timestamp+600;
    const makeClaim=(label,player,rest={})=>({player,runId:ethers.id(label),mode:1,rules:1,
      rooms:3,kills:10,questDay:20261215,deadline:expiry,victory:true,...rest});
    const signature=claim=>signer.signTypedData(domain,types,claim);
    const win=makeClaim('seller win',seller.address);
    const signed=await signature(win);
    await expect(ward.connect(buyer).claimRun(win,signed)).to.be.revertedWith('Invalid claim');
    await expect(ward.connect(seller).claimRun({...win,kills:8},signed)).to.be.revertedWith('Unverified run');
    const expired={...win,deadline:expiry-601};
    await expect(ward.connect(seller).claimRun(expired,await signature(expired))).to.be.revertedWith('Spent or expired');
    await expect(ward.connect(seller).claimRun(win,signed)).to.emit(ward,'RunClaimed');
    await expect(ward.connect(seller).claimRun(win,signed)).to.be.revertedWith('Spent or expired');
    expect(await ward.balanceOf(seller.address)).to.equal(ethers.parseEther('390'));
    const retryDay=makeClaim('another run',seller.address,{rooms:2,kills:7,victory:false});
    await ward.connect(seller).claimRun(retryDay,await signature(retryDay));
    expect(await ward.balanceOf(seller.address)).to.equal(ethers.parseEther('625'));
    await ward.connect(seller).buyUpgrade(0);
    await ward.connect(seller).buyUpgrade(1);
    await ward.connect(seller).buyUpgrade(2);
    await ward.connect(seller).buyUpgrade(3);
    expect(await ward.upgrades(seller.address)).to.equal(15);
    expect(await ward.balanceOf(seller.address)).to.equal(0);
    await expect(ward.connect(seller).buyUpgrade(0)).to.be.revertedWith('Already owned');
    await ward.connect(seller).equipSigil(1);
    const formerPrice=ethers.parseEther('30'),price=ethers.parseEther('40');
    await ward.connect(seller).listItem(1,formerPrice);
    expect(await ward.equipped(seller.address)).to.equal(0);
    await ward.connect(seller).cancelListing(1);
    await ward.connect(seller).listItem(1,price);
    await expect(ward.connect(buyer).buyItem(1,seller.address,formerPrice)).to.be.revertedWith('Listing changed');
    await expect(ward.connect(buyer).buyItem(1,seller.address,price)).to.be.revertedWithCustomError(ward,'ERC20InsufficientBalance');
    expect(await ward.items(1)).to.deep.equal([seller.address,price]);
    const award=makeClaim('buyer fell',buyer.address,{rooms:1,kills:3,questDay:0,victory:false});
    await ward.connect(buyer).claimRun(award,await signature(award));
    await expect(ward.connect(buyer).buyItem(1,seller.address,price)).to.emit(ward,'ItemBought');
    expect(await ward.items(1)).to.deep.equal([buyer.address,0n]);
    expect(await ward.balanceOf(buyer.address)).to.equal(ethers.parseEther('75'));
    expect(await ward.balanceOf(seller.address)).to.equal(price);
    expect(await ward.sales(0)).to.deep.equal([1n,seller.address,buyer.address,price]);
    await expect(ward.connect(seller).equipSigil(1)).to.be.revertedWith('Item unavailable');
    await ward.connect(buyer).equipSigil(1);
    expect(await ward.equipped(buyer.address)).to.equal(1);
    await ward.connect(owner).pauseClaims(true);
    await expect(ward.connect(seller).claimRun(win,signed)).to.be.revertedWith('Invalid claim');
  });
});
