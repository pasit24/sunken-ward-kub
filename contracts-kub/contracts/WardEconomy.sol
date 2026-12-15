// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

contract WardEconomy is ERC20, Ownable2Step, EIP712 {
    struct Claim {
        address player;
        bytes32 runId;
        uint8 mode;
        uint8 rules;
        uint8 rooms;
        uint16 kills;
        uint32 questDay;
        uint64 deadline;
        bool victory;
    }
    struct Item { address holder; uint128 price; }
    struct Sale { uint256 itemId; address seller; address buyer; uint128 price; }

    bytes32 public constant CLAIM_TYPE = keccak256(
        "Claim(address player,bytes32 runId,uint8 mode,uint8 rules,uint8 rooms,uint16 kills,uint32 questDay,uint64 deadline,bool victory)"
    );
    address public rewardSigner;
    bool public claimsPaused;
    mapping(bytes32 => bool) public claimed;
    mapping(address => mapping(uint32 => bool)) public dailyReward;
    mapping(address => uint16) public upgrades;
    mapping(address => uint256) public equipped;
    mapping(uint256 => Item) public items;
    uint256 public itemCount;
    mapping(address => bool) public earnedSigil;
    Sale[] public sales;

    event RunClaimed(bytes32 indexed runId,address indexed player,uint256 reward,uint32 questDay);
    event UpgradeBought(address indexed player,uint8 indexed itemId,uint256 price);
    event SigilEarned(uint256 indexed itemId,address indexed player);
    event SigilEquipped(address indexed player,uint256 indexed itemId);
    event ItemListed(uint256 indexed itemId,address indexed seller,uint128 price);
    event ListingCancelled(uint256 indexed itemId,address indexed seller);
    event ItemBought(uint256 indexed itemId,address indexed seller,address indexed buyer,uint128 price);
    event SignerSet(address indexed signer);
    event ClaimsPaused(bool paused);

    constructor(address signer) ERC20("Ward Marks","WARD") Ownable(msg.sender) EIP712("Sunken Ward","1") {
        require(signer != address(0),"No signer");
        rewardSigner = signer;
    }
    function setSigner(address signer) external onlyOwner {
        require(signer != address(0),"No signer");
        rewardSigner = signer;
        emit SignerSet(signer);
    }
    function pauseClaims(bool value) external onlyOwner {
        claimsPaused = value;
        emit ClaimsPaused(value);
    }
    function claimRun(Claim calldata c,bytes calldata signature) external {
        require(!claimsPaused && c.player == msg.sender && c.rules == 1 && c.mode <= 1,"Invalid claim");
        require(c.runId != bytes32(0) && !claimed[c.runId] && c.deadline >= block.timestamp,"Spent or expired");
        require(c.rooms <= 3 && c.kills <= 15 && (!c.victory || c.rooms == 3),"Invalid result");
        require(c.questDay == 0 || (c.mode == 1 && c.rooms >= 2),"Invalid quest");
        bytes32 hash = keccak256(abi.encode(CLAIM_TYPE,c.player,c.runId,c.mode,c.rules,c.rooms,c.kills,c.questDay,c.deadline,c.victory));
        require(ECDSA.recover(_hashTypedDataV4(hash),signature) == rewardSigner,"Unverified run");
        claimed[c.runId] = true;
        uint256 amount = uint256(c.rooms)*100 + (c.kills > 10 ? 10 : uint256(c.kills))*5;
        if (c.questDay != 0 && !dailyReward[msg.sender][c.questDay]) {
            dailyReward[msg.sender][c.questDay] = true;
            amount += 40;
        }
        if (amount > 0) _mint(msg.sender,amount * 1 ether);
        if (c.victory && !earnedSigil[msg.sender]) {
            earnedSigil[msg.sender] = true;
            uint256 id = ++itemCount;
            items[id].holder = msg.sender;
            emit SigilEarned(id,msg.sender);
        }
        emit RunClaimed(c.runId,msg.sender,amount * 1 ether,c.questDay);
    }
    function upgradePrice(uint8 item) public pure returns (uint256) {
        if (item == 0) return 200 ether;
        if (item == 1) return 175 ether;
        if (item == 2) return 150 ether;
        if (item == 3) return 100 ether;
        if (item == 4) return 180 ether;
        if (item == 5) return 120 ether;
        if (item == 6) return 150 ether;
        if (item == 7) return 175 ether;
        if (item == 8) return 140 ether;
        if (item == 9) return 180 ether;
        if (item == 10) return 165 ether;
        revert("Unknown upgrade");
    }
    function buyUpgrade(uint8 item) external {
        uint256 price = upgradePrice(item);
        uint16 mask = uint16(1 << item);
        require(upgrades[msg.sender] & mask == 0,"Already owned");
        _burn(msg.sender,price);
        upgrades[msg.sender] |= mask;
        emit UpgradeBought(msg.sender,item,price);
    }
    function equipSigil(uint256 id) external {
        require(id == 0 || (items[id].holder == msg.sender && items[id].price == 0),"Item unavailable");
        equipped[msg.sender] = id;
        emit SigilEquipped(msg.sender,id);
    }
    function listItem(uint256 id,uint128 price) external {
        Item storage item = items[id];
        require(item.holder == msg.sender && item.price == 0 && price > 0,"Cannot list");
        item.price = price;
        if (equipped[msg.sender] == id) {
            equipped[msg.sender] = 0;
            emit SigilEquipped(msg.sender,0);
        }
        emit ItemListed(id,msg.sender,price);
    }
    function cancelListing(uint256 id) external {
        Item storage item = items[id];
        require(item.holder == msg.sender && item.price != 0,"Not listed by you");
        item.price = 0;
        emit ListingCancelled(id,msg.sender);
    }
    function buyItem(uint256 id,address expectedSeller,uint128 expectedPrice) external {
        Item storage item = items[id];
        address seller = item.holder;
        uint128 price = item.price;
        require(seller == expectedSeller && price == expectedPrice && price > 0 && seller != msg.sender,"Listing changed");
        item.holder = msg.sender;
        item.price = 0;
        _transfer(msg.sender,seller,price);
        sales.push(Sale(id,seller,msg.sender,price));
        emit ItemBought(id,seller,msg.sender,price);
    }
    function saleCount() external view returns (uint256) { return sales.length; }
}
