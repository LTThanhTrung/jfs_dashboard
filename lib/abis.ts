import { parseAbi } from 'viem';

const NFT_ITEM = 'struct NFTItem { address collection; uint8 standard; uint64 erc1155Quantity; uint256 tokenId; }';

/** Fortune Spin machine (MysteryPack) — functions used by the dashboard + every custom error for readable reverts. */
export const machineAbi = parseAbi([
  NFT_ITEM,
  'struct MysteryPack { address paymentToken; uint96 unitPrice; uint40 activationTime; uint32 buybackExpiration; uint32 decayInterval; uint32 decayDuration; uint16 buybackStartRatio; uint16 buybackEndRatio; bool buybackEnabled; address buybackToken; }',
  'struct RewardTier { uint96 price; uint16 ratio; }',
  'function getMysteryPack() view returns (MysteryPack)',
  'function getRewardTiers() view returns (RewardTier[])',
  'function getAvailableAssetsInTier(uint256 tierId) view returns (NFTItem[] items)',
  'function getNFTPriceOverride(address collection, uint256 tokenId) view returns (uint96 price)',
  'function getWithdrawableBalance(address account, address token) view returns (uint256)',
  'function hasRole(bytes32 role, address account) view returns (bool)',
  'function paused() view returns (bool result)',
  'function trustedForwarder() view returns (address)',
  'function depositAssetsToPack(uint256 tierId, NFTItem[] items)',
  'function withdrawAssetsFromPack(uint256 tierId, NFTItem[] items)',
  'function overrideBuybackBasePriceByNFT(address collection, uint256 tokenId, uint96 price)',
  'function depositFunds(address account, address token, uint256 amount) payable',
  'function withdrawFunds(address account, address recipient, address token, uint256 amount)',
  'error AccessControlBadConfirmation()',
  'error AccessControlUnauthorizedAccount(address account, bytes32 neededRole)',
  'error AssetAlreadyExists()', 'error AssetNotEnoughToRemove()', 'error BuybackExpired()', 'error BuybackNotEnabled()',
  'error EnforcedPause()', 'error ExpectedPause()', 'error InactivePack()',
  'error InsufficientFunds(uint256 available, uint256 required)',
  'error InvalidBuybackPrice()', 'error InvalidDecayConfig()', 'error InvalidDecayRatioRange()', 'error InvalidExpectedPrice()',
  'error InvalidInitSelector()', 'error InvalidInitialization()', 'error InvalidMysteryPackManager()', 'error InvalidPaymentToken()',
  'error InvalidPlatformFees()', 'error InvalidPrice()', 'error InvalidQuantity()', 'error InvalidRatio()', 'error InvalidRecipient()',
  'error InvalidRelayer()', 'error InvalidTierConfiguration()', 'error InvalidTimeRange()', 'error InvalidTokenStandard()',
  'error InvalidTotalTierRatios()', 'error InvalidWithdrawalAccount()', 'error NoTiers()', 'error NonExistentAsset()',
  'error NonExistentRequest()', 'error NotContract()', 'error NotInitializing()', 'error OnlyCoordinatorCanFulfill()',
  'error OnlyFactory()', 'error OutOfStock()', 'error ReentrancyGuardReentrantCall()', 'error RequestAlreadyFulfilled()',
  'error SafeERC20FailedOperation(address token)', 'error ThirdPartyCannotClaimNFTsNotExpired()', 'error TooManyPacks()',
  'error TransferFailed()', 'error ZeroAmount()', 'error ZeroLength()',
]);

/**
 * Trusted-forwarder helper used by the sample "batch set price" tx (selector 0x603e5978).
 * It forwards each call with msg.sender appended (ERC-2771), so the caller still needs OPERATOR_ROLE on the machine.
 * When allowFailure=false it reverts with 0xd6591e45(address target, bytes callData, bytes returnData).
 */
export const forwarderAbi = parseAbi([
  'function batchOverrideBuybackBasePriceByNFT(address[] packs, address[] collections, uint256[] tokenIds, uint96[] prices, bool allowFailure)',
]);
export const FORWARDER_CALL_FAILED = '0xd6591e45';

export const nftAbi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function supportsInterface(bytes4 interfaceId) view returns (bool)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function balanceOf(address account, uint256 id) view returns (uint256)',
  'function isApprovedForAll(address owner, address operator) view returns (bool)',
  'function setApprovalForAll(address operator, bool approved)',
  'function tokenURI(uint256 tokenId) view returns (string)',
  'function uri(uint256 id) view returns (string)',
]);

export const erc20Abi = parseAbi([
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);

/** Common token/NFT errors (OpenZeppelin + Solady) so reverts coming from collections are readable. */
export const tokenErrorsAbi = parseAbi([
  'error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner)',
  'error ERC721InsufficientApproval(address operator, uint256 tokenId)',
  'error ERC721NonexistentToken(uint256 tokenId)',
  'error ERC1155InsufficientBalance(address sender, uint256 balance, uint256 needed, uint256 tokenId)',
  'error ERC1155MissingApprovalForAll(address operator, address owner)',
  'error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed)',
  'error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed)',
  'error TransferFromIncorrectOwner()',
  'error NotOwnerNorApproved()',
  'error TokenDoesNotExist()',
]);
