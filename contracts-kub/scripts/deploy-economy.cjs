const {ethers,network}=require('hardhat');

async function main(){
  if (!['kubTestnet','hardhat','localhost'].includes(network.name)) throw new Error('Choose Local or KUB Testnet');
  const [deployer]=await ethers.getSigners();
  const signer=process.env.REWARD_SIGNER_ADDRESS;
  if (!deployer || !signer || !ethers.isAddress(signer) || signer===ethers.ZeroAddress)
    throw new Error('Set REWARD_SIGNER_ADDRESS and configure a deployer for the selected network');
  const fees=await ethers.provider.getFeeData();
  const contract=await ethers.deployContract('WardEconomy',[signer],{type:0,gasPrice:fees.gasPrice});
  const receipt=await contract.deploymentTransaction().wait(network.name==='kubTestnet'?2:1);
  if (receipt.status!==1) throw new Error('Deployment reverted');
  console.log(JSON.stringify({chainId:Number((await ethers.provider.getNetwork()).chainId),
    contract:await contract.getAddress(),rewardSigner:await contract.rewardSigner(),transaction:receipt.hash},null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
