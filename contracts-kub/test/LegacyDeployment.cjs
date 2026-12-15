const {expect}=require('chai');
const {ethers}=require('hardhat');

describe('legacy Testnet artifact on the Hardhat network',()=>{
  it('sets the ERC-20 and payment token addresses on deployment',async()=>{
    const [owner,other] = await ethers.getSigners();
    const token=await ethers.deployContract('SunkenWardKub',[other.address]);
    await token.waitForDeployment();
    expect(await token.symbol()).to.equal('SWARD');
    expect(await token.usdtToken()).to.equal(other.address);
    expect(await token.balanceOf(owner.address)).to.equal(ethers.parseEther('1000000'));
    expect(await token.balanceOf(other.address)).to.equal(0n);
  });
});
