// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/PaymentVerifier.sol";

contract PaymentVerifierTest is Test {
    PaymentVerifier public verifier;

    // Test addresses
    address owner = address(0x1);
    address payer = address(0x3);
    address payee = address(0x4);
    address stranger = address(0x5);

    // Test signing key — signer address derived from this key
    uint256 signerKey = 0x1234;
    address signer;

    function setUp() public {
        signer = vm.addr(signerKey);
        vm.prank(owner);
        verifier = new PaymentVerifier();
    }

    // ── Deployment ─────────────────────────────────────────────

    function test_constructor_setsOwnerAsSigner() public view {
        assertTrue(verifier.trustedSigners(owner));
        assertEq(verifier.owner(), owner);
    }

    // ── Signer Management ──────────────────────────────────────

    function test_addSigner_byOwner() public {
        vm.prank(owner);
        verifier.addSigner(signer);
        assertTrue(verifier.trustedSigners(signer));
    }

    function test_addSigner_reverts_ifNotOwner() public {
        vm.prank(stranger);
        vm.expectRevert(PaymentVerifier.Unauthorized.selector);
        verifier.addSigner(signer);
    }

    function test_removeSigner_byOwner() public {
        vm.prank(owner);
        verifier.addSigner(signer);
        assertTrue(verifier.trustedSigners(signer));

        vm.prank(owner);
        verifier.removeSigner(signer);
        assertFalse(verifier.trustedSigners(signer));
    }

    function test_removeSigner_reverts_ifNotOwner() public {
        vm.prank(stranger);
        vm.expectRevert(PaymentVerifier.Unauthorized.selector);
        verifier.removeSigner(signer);
    }

    function test_transferOwnership() public {
        vm.prank(owner);
        verifier.transferOwnership(stranger);
        assertEq(verifier.owner(), stranger);
    }

    function test_transferOwnership_revertsIfNotOwner() public {
        vm.prank(stranger);
        vm.expectRevert(PaymentVerifier.Unauthorized.selector);
        verifier.transferOwnership(address(0x6));
    }

    // ── Payment Verification ──────────────────────────────────

    function test_verifyPayment_withValidProof() public {
        vm.prank(owner);
        verifier.addSigner(signer);

        bytes32 nonce = bytes32(uint256(1));
        uint256 deadline = block.timestamp + 1 days;

        bytes32 digest = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);

        verifier.verifyPayment(
            payer, payee, 100, "/api/data", nonce, deadline, v, r, s
        );

        assertTrue(verifier.usedNonces(nonce));
    }

    function test_verifyPayment_reverts_expiredDeadline() public {
        vm.prank(owner);
        verifier.addSigner(signer);

        bytes32 nonce = bytes32(uint256(2));
        uint256 deadline = block.timestamp - 1;

        bytes32 digest = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);

        vm.expectRevert(PaymentVerifier.ProofExpired.selector);
        verifier.verifyPayment(
            payer, payee, 100, "/api/data", nonce, deadline, v, r, s
        );
    }

    function test_verifyPayment_reverts_reusedNonce() public {
        vm.prank(owner);
        verifier.addSigner(signer);

        bytes32 nonce = bytes32(uint256(3));
        uint256 deadline = block.timestamp + 1 days;

        bytes32 digest = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );

        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, digest);

        verifier.verifyPayment(
            payer, payee, 100, "/api/data", nonce, deadline, v, r, s
        );

        vm.expectRevert(PaymentVerifier.NonceAlreadyUsed.selector);
        verifier.verifyPayment(
            payer, payee, 100, "/api/data", nonce, deadline, v, r, s
        );
    }

    function test_verifyPayment_reverts_unsignedSigner() public {
        bytes32 nonce = bytes32(uint256(4));
        uint256 deadline = block.timestamp + 1 days;

        bytes32 digest = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );

        uint256 untrustedKey = 0xdead;
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(untrustedKey, digest);

        vm.expectRevert(PaymentVerifier.InvalidSigner.selector);
        verifier.verifyPayment(
            payer, payee, 100, "/api/data", nonce, deadline, v, r, s
        );
    }

    function test_getMessageHash_isDeterministic() public view {
        bytes32 nonce = bytes32(uint256(5));
        uint256 deadline = block.timestamp + 1 days;

        bytes32 hash1 = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );
        bytes32 hash2 = verifier.getMessageHash(
            payer, payee, 100, "/api/data", nonce, deadline
        );

        assertEq(hash1, hash2);
    }

    function test_getMessageHash_differsForDifferentParams() public view {
        uint256 deadline = block.timestamp + 1 days;

        bytes32 h1 = verifier.getMessageHash(
            payer, payee, 100, "/api/data", bytes32(uint256(6)), deadline
        );
        bytes32 h2 = verifier.getMessageHash(
            payer, payee, 200, "/api/data", bytes32(uint256(6)), deadline
        );

        assertFalse(h1 == h2);
    }
}
