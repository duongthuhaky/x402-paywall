// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title PaymentVerifier
 * @notice On-chain contract that verifies x402 payment proofs.
 *
 * An x402 payment proof is an EIP-712 signed message from a paywall server
 * attesting that a payment has been made. This contract stores trusted
 * paywall signer addresses and validates proofs against them.
 *
 * This is a simplified reference implementation for integrating x402
 * nanopayments into on-chain workflows.
 */
contract PaymentVerifier {
    // ── Events ────────────────────────────────────────────────────

    /// @notice Emitted when a trusted signer is added or removed.
    event SignerUpdated(address indexed signer, bool trusted);

    /// @notice Emitted when a payment proof is verified on-chain.
    event PaymentVerified(
        address indexed payer,
        address indexed payee,
        uint256 amount,
        string endpoint
    );

    // ── State ─────────────────────────────────────────────────────

    /// @notice Mapping of trusted paywall signers.
    mapping(address => bool) public trustedSigners;

    /// @notice Nonce tracking to prevent replay attacks.
    mapping(bytes32 => bool) public usedNonces;

    /// @notice Contract owner (for managing signers).
    address public owner;

    // ── Errors ────────────────────────────────────────────────────

    error Unauthorized();
    error InvalidSigner();
    error ProofExpired();
    error NonceAlreadyUsed();
    error InvalidSignature();

    // ── Constructor ───────────────────────────────────────────────

    constructor() {
        owner = msg.sender;
        trustedSigners[msg.sender] = true;
    }

    // ── Modifiers ─────────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    // ── Signer Management ─────────────────────────────────────────

    /**
     * @notice Add a trusted signer (only owner).
     * @param _signer Address to trust.
     */
    function addSigner(address _signer) external onlyOwner {
        trustedSigners[_signer] = true;
        emit SignerUpdated(_signer, true);
    }

    /**
     * @notice Remove a trusted signer (only owner).
     * @param _signer Address to remove.
     */
    function removeSigner(address _signer) external onlyOwner {
        trustedSigners[_signer] = false;
        emit SignerUpdated(_signer, false);
    }

    /**
     * @notice Transfer ownership.
     * @param _newOwner New owner address.
     */
    function transferOwnership(address _newOwner) external onlyOwner {
        owner = _newOwner;
    }

    // ── Proof Verification ────────────────────────────────────────

    /**
     * @notice Verify an x402 payment proof signed by a trusted paywall.
     *
     * @dev The proof is an EIP-712 typed data signature. The signer must
     *      be in the trustedSigners mapping. Nonces prevent replay.
     *
     * @param payer      Address that made the payment.
     * @param payee      Address that received the payment.
     * @param amount     Payment amount (in smallest token unit).
     * @param endpoint   API endpoint being paid for (e.g., "/api/data").
     * @param nonce      Unique nonce for replay protection.
     * @param deadline   Timestamp after which the proof expires.
     * @param v          ECDSA signature component v.
     * @param r          ECDSA signature component r.
     * @param s          ECDSA signature component s.
     */
    function verifyPayment(
        address payer,
        address payee,
        uint256 amount,
        string calldata endpoint,
        bytes32 nonce,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        // Check deadline
        if (block.timestamp > deadline) revert ProofExpired();

        // Check nonce
        if (usedNonces[nonce]) revert NonceAlreadyUsed();

        // Reconstruct the signed message hash
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "PaymentProof(address payer,address payee,uint256 amount,string endpoint,bytes32 nonce,uint256 deadline)"
                ),
                payer,
                payee,
                amount,
                keccak256(bytes(endpoint)),
                nonce,
                deadline
            )
        );

        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256(bytes("x402-Paywall")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );

        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", domainSeparator, structHash)
        );

        // Recover signer from signature
        address signer = ecrecover(digest, v, r, s);
        if (signer == address(0)) revert InvalidSignature();
        if (!trustedSigners[signer]) revert InvalidSigner();

        // Mark nonce as used
        usedNonces[nonce] = true;

        // Emit verification event
        emit PaymentVerified(payer, payee, amount, endpoint);
    }

    // ── Utility ───────────────────────────────────────────────────

    /**
     * @notice Compute the EIP-712 message hash that a signer would sign.
     */
    function getMessageHash(
        address payer,
        address payee,
        uint256 amount,
        string calldata endpoint,
        bytes32 nonce,
        uint256 deadline
    ) external view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "PaymentProof(address payer,address payee,uint256 amount,string endpoint,bytes32 nonce,uint256 deadline)"
                ),
                payer,
                payee,
                amount,
                keccak256(bytes(endpoint)),
                nonce,
                deadline
            )
        );

        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256(bytes("x402-Paywall")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );

        return keccak256(
            abi.encodePacked("\x19\x01", domainSeparator, structHash)
        );
    }
}
